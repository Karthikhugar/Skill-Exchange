import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [{ data: video }, { data: access }, { data: profile }] =
    await Promise.all([
      supabase
        .from("videos")
        .select("id, uploader_id, storage_path, status")
        .eq("id", id)
        .maybeSingle(),
      supabase
        .from("video_access")
        .select("id, via")
        .eq("user_id", user.id)
        .eq("video_id", id)
        .maybeSingle(),
      supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    ]);

  if (!video) {
    return NextResponse.json({ error: "Video not found" }, { status: 404 });
  }

  const isAllowed =
    Boolean(access) ||
    video.uploader_id === user.id ||
    profile?.role === "admin";

  if (!isAllowed) {
    return NextResponse.json(
      { error: "Access required to play this video" },
      { status: 403 }
    );
  }

  // Seeded demo videos use public sample MP4 URLs
  if (
    video.storage_path.startsWith("http://") ||
    video.storage_path.startsWith("https://")
  ) {
    return NextResponse.json({ url: video.storage_path });
  }

  // Private Supabase Storage bucket signed URL (1 hour)
  const { data: signed, error } = await supabase.storage
    .from("videos")
    .createSignedUrl(video.storage_path, 3600);

  if (error || !signed?.signedUrl) {
    return NextResponse.json(
      { error: error?.message || "Could not sign video URL" },
      { status: 500 }
    );
  }

  return NextResponse.json({ url: signed.signedUrl });
}
