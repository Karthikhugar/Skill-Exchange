import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fetchCategoriesWithAncestors } from "@/lib/cache/reference-data";
import { enrichVideos } from "@/lib/categories";
import type {
  Category,
  Playlist,
  PlaylistWithCount,
  UploaderProfile,
  VideoAccessVia,
  VideoRecord,
  VideoStats,
} from "@/lib/types";
import { PlaylistsView } from "@/components/playlists/playlists-view";

export const metadata = { title: "Playlists" };

export default async function PlaylistsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const [
    { data: playlists },
    { data: playlistItems },
    { data: videos },
    { data: stats },
    { data: uploaders },
    { data: accessRows },
    { data: topicRows },
  ] = await Promise.all([
    supabase
      .from("playlists")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabase.from("playlist_items").select("playlist_id, video_id"),
    supabase
      .from("videos")
      .select("*")
      .eq("status", "approved")
      .eq("kind", "lesson")
      .order("created_at", { ascending: false }),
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

  const categories = await fetchCategoriesWithAncestors(supabase, [
    ...(videos ?? []).map((v) => v.category_id),
    ...(topicRows ?? []).map((t) => t.category_id),
  ]);

  const itemsByPlaylist = new Map<string, string[]>();
  (playlistItems ?? []).forEach((it) => {
    const arr = itemsByPlaylist.get(it.playlist_id) ?? [];
    arr.push(it.video_id);
    itemsByPlaylist.set(it.playlist_id, arr);
  });

  const initialPlaylists: PlaylistWithCount[] = ((playlists ?? []) as Playlist[]).map(
    (p) => ({
      ...p,
      video_ids: itemsByPlaylist.get(p.id) ?? [],
    })
  );

  const enrichedVideos = enrichVideos({
    videos: (videos ?? []) as VideoRecord[],
    categories: (categories ?? []) as Category[],
    stats: (stats ?? []) as VideoStats[],
    uploaders: (uploaders ?? []) as UploaderProfile[],
    accessRows: (accessRows ?? []) as {
      video_id: string;
      via: VideoAccessVia;
    }[],
    userTopicIds: (topicRows ?? []).map((t) => t.category_id),
    currentUserId: user.id,
  });

  return (
    <PlaylistsView
      userId={user.id}
      initialPlaylists={initialPlaylists}
      allVideos={enrichedVideos}
    />
  );
}
