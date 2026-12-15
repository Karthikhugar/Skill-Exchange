import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fetchCategoriesWithAncestors } from "@/lib/cache/reference-data";
import { enrichVideos } from "@/lib/categories";
import type {
  Category,
  CreditRule,
  CreditTransaction,
  Playlist,
  PlaylistWithCount,
  UploaderProfile,
  VideoAccessVia,
  VideoRecord,
  VideoStats,
} from "@/lib/types";
import { VideoDetailView } from "@/components/video/video-detail-view";

export const metadata = { title: "Watch Lesson" };

export default async function VideoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const [
    { data: videoRow },
    { data: allVideos },
    { data: stats },
    { data: uploaders },
    { data: accessRows },
    { data: topicRows },
    { data: myRating },
    { data: playlists },
    { data: playlistItems },
    { data: wallet },
    { data: rules },
    { data: rewardTx },
  ] = await Promise.all([
    supabase.from("videos").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("videos")
      .select("*")
      .eq("status", "approved")
      .eq("kind", "lesson")
      .neq("id", id)
      .limit(24),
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
    supabase
      .from("video_ratings")
      .select("rating")
      .eq("user_id", user.id)
      .eq("video_id", id)
      .maybeSingle(),
    supabase
      .from("playlists")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabase.from("playlist_items").select("playlist_id, video_id"),
    supabase
      .from("credit_wallets")
      .select("balance")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase.from("credit_rules").select("*"),
    supabase
      .from("credit_transactions")
      .select("*")
      .eq("user_id", user.id)
      .eq("type", "upload_reward")
      .eq("ref_id", id)
      .maybeSingle(),
  ]);

  if (!videoRow) {
    notFound();
  }

  const categories = await fetchCategoriesWithAncestors(supabase, [
    videoRow.category_id,
    ...(allVideos ?? []).map((v) => v.category_id),
    ...(topicRows ?? []).map((t) => t.category_id),
  ]);

  const userTopicIds = (topicRows ?? []).map((t) => t.category_id);
  const typedAccess = (accessRows ?? []) as {
    video_id: string;
    via: VideoAccessVia;
  }[];
  const trialUsedCount = typedAccess.filter((a) => a.via === "trial").length;

  const [enrichedMain] = enrichVideos({
    videos: [videoRow as VideoRecord],
    categories: (categories ?? []) as Category[],
    stats: (stats ?? []) as VideoStats[],
    uploaders: (uploaders ?? []) as UploaderProfile[],
    accessRows: typedAccess,
    userTopicIds,
    currentUserId: user.id,
  });

  const enrichedOthers = enrichVideos({
    videos: (allVideos ?? []) as VideoRecord[],
    categories: (categories ?? []) as Category[],
    stats: (stats ?? []) as VideoStats[],
    uploaders: (uploaders ?? []) as UploaderProfile[],
    accessRows: typedAccess,
    userTopicIds,
    currentUserId: user.id,
  });

  const relatedVideos = [...enrichedOthers]
    .sort((a, b) => {
      const score = (v: typeof enrichedMain) =>
        (v.category_id === enrichedMain.category_id ? 8 : 0) +
        (v.subject?.id && v.subject.id === enrichedMain.subject?.id ? 4 : 0) +
        (v.root?.id && v.root.id === enrichedMain.root?.id ? 2 : 0) +
        (v.language === enrichedMain.language ? 1 : 0);
      return score(b) - score(a);
    })
    .slice(0, 3);

  const itemsByPlaylist = new Map<string, string[]>();
  (playlistItems ?? []).forEach((it) => {
    const arr = itemsByPlaylist.get(it.playlist_id) ?? [];
    arr.push(it.video_id);
    itemsByPlaylist.set(it.playlist_id, arr);
  });

  const initialPlaylists: PlaylistWithCount[] = (
    (playlists ?? []) as Playlist[]
  ).map((p) => ({
    ...p,
    video_ids: itemsByPlaylist.get(p.id) ?? [],
  }));

  const ruleMap = new Map<string, number>();
  ((rules ?? []) as CreditRule[]).forEach((r) =>
    ruleMap.set(r.key, Number(r.value))
  );

  return (
    <VideoDetailView
      video={enrichedMain}
      userId={user.id}
      initialUserRating={myRating?.rating ?? null}
      initialPlaylists={initialPlaylists}
      relatedVideos={relatedVideos}
      trialUsedCount={trialUsedCount}
      isInUserTopics={userTopicIds.includes(enrichedMain.category_id)}
      userBalance={wallet?.balance ?? 0}
      unlockCost={ruleMap.get("unlock_cost") ?? 10}
      releaseMinAvg={ruleMap.get("release_min_avg") ?? 3.5}
      releaseMinCount={ruleMap.get("release_min_count") ?? 5}
      ownerUploadReward={(rewardTx as CreditTransaction | null) ?? null}
    />
  );
}
