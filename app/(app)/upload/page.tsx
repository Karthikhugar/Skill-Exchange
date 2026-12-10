import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Category, Profile, VideoRecord } from "@/lib/types";
import { UploadView } from "@/components/upload/upload-view";

export const metadata = { title: "Upload Lesson" };

export default async function UploadPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const [{ data: profile }, { data: categories }, { data: myVideos }] =
    await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).single(),
      supabase.from("categories").select("id, parent_id, name, type, slug"),
      supabase
        .from("videos")
        .select("*")
        .eq("uploader_id", user.id)
        .eq("kind", "lesson")
        .order("created_at", { ascending: false }),
    ]);

  if (!profile) redirect("/onboarding");

  return (
    <UploadView
      profile={profile as Profile}
      categories={(categories ?? []) as Category[]}
      initialMyVideos={(myVideos ?? []) as VideoRecord[]}
    />
  );
}
