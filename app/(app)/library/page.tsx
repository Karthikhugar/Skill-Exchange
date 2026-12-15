import * as React from "react";
import { redirect } from "next/navigation";
import {
  getCachedServerClient,
  getCachedUser,
} from "@/lib/supabase/request-cache";
import {
  fetchCategoriesWithAncestors,
  getCachedRootCategories,
} from "@/lib/cache/reference-data";
import { enrichVideos } from "@/lib/categories";
import type {
  UploaderProfile,
  VideoAccessVia,
  VideoRecord,
  VideoStats,
} from "@/lib/types";
import { LibraryView } from "@/components/library/library-view";
import { VideoGridSkeleton } from "@/components/shared/data-states";

export const metadata = { title: "Skill Library" };

export default async function LibraryPage() {
  const [supabase, user] = await Promise.all([
    getCachedServerClient(),
    getCachedUser(),
  ]);

  if (!user) redirect("/login");

  const [
    { data: videos },
    rootCategories,
    { data: stats },
    { data: uploaders },
    { data: accessRows },
    { data: topicRows },
  ] = await Promise.all([
    supabase
      .from("videos")
      .select("*")
      .eq("status", "approved")
      .eq("kind", "lesson")
      .order("created_at", { ascending: false }),
    getCachedRootCategories(),
    supabase.from("video_stats").select("*"),
    supabase.from("uploader_profiles").select("*"),
    supabase
      .from("video_access")
      .select("video_id, via")
      .eq("user_id", user.id),
    supabase
      .from("user_topics")
      .select("category_id")
      .eq("user_id", user.id),
  ]);

  const typedVideos = (videos ?? []) as VideoRecord[];
  const userTopicIds = (topicRows ?? []).map((t) => t.category_id);

  // Fetch ONLY categories referenced by approved videos + user's topics (+ their ancestor chains)
  const categories = await fetchCategoriesWithAncestors(supabase, [
    ...typedVideos.map((v) => v.category_id),
    ...userTopicIds,
  ]);

  const enriched = enrichVideos({
    videos: typedVideos,
    categories,
    stats: (stats ?? []) as VideoStats[],
    uploaders: (uploaders ?? []) as UploaderProfile[],
    accessRows: (accessRows ?? []) as {
      video_id: string;
      via: VideoAccessVia;
    }[],
    userTopicIds,
    currentUserId: user.id,
  });

  return (
    <React.Suspense fallback={<VideoGridSkeleton count={6} />}>
      <LibraryView
        initialVideos={enriched}
        rootCategories={rootCategories}
        categories={categories}
        userTopicIds={userTopicIds}
      />
    </React.Suspense>
  );
}
