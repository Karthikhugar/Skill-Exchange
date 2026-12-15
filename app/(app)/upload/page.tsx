import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCachedRootCategories } from "@/lib/cache/reference-data";
import type { Profile, VideoRecord } from "@/lib/types";
import { UploadView } from "@/components/upload/upload-view";

export const metadata = { title: "Upload Lesson" };

export default async function UploadPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const [{ data: profile }, rootCategories, { data: myVideos }] =
    await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).single(),
      getCachedRootCategories(),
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
      rootCategories={rootCategories}
      initialMyVideos={(myVideos ?? []) as VideoRecord[]}
    />
  );
}
