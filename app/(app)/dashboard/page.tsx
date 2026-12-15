import { redirect } from "next/navigation";
import {
  getCachedProfile,
  getCachedServerClient,
  getCachedUser,
  getCachedUserStats,
} from "@/lib/supabase/request-cache";
import { getCachedCategories } from "@/lib/cache/reference-data";
import {
  enrichVideos,
  getCategoryAncestry,
  indexCategories,
} from "@/lib/categories";
import type {
  AttemptRecord,
  BadgeProgress,
  Category,
  CreditSummary,
  CreditTransaction,
  LeaderboardEntry,
  Profile,
  RecommendedVideo,
  UploaderProfile,
  UserStats,
  VideoAccessVia,
  VideoRecord,
  VideoStats,
} from "@/lib/types";
import { DashboardView } from "@/components/dashboard/dashboard-view";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const [supabase, user] = await Promise.all([
    getCachedServerClient(),
    getCachedUser(),
  ]);

  if (!user) redirect("/login");

  const [
    profile,
    userStats,
    cachedCategories,
    { data: creditSummary },
    { data: userTopicRows },
    { data: accessRows },
    { data: videos },
    { data: stats },
    { data: uploaders },
    { data: attempts },
    { data: leaderboard },
    { data: myUploads },
    { data: myUploadRewards },
    { data: recommendedVideos },
    { data: badgeProgress },
  ] = await Promise.all([
    getCachedProfile(user.id),
    getCachedUserStats(user.id),
    getCachedCategories(),
    supabase
      .from("user_credit_summary")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase.from("user_topics").select("category_id").eq("user_id", user.id),
    supabase
      .from("video_access")
      .select("video_id, via")
      .eq("user_id", user.id),
    supabase
      .from("videos")
      .select("*")
      .eq("status", "approved")
      .eq("kind", "lesson")
      .order("created_at", { ascending: false }),
    supabase.from("video_stats").select("*"),
    supabase.from("uploader_profiles").select("*"),
    supabase
      .from("attempts")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabase.from("leaderboard").select("*").limit(5),
    supabase
      .from("videos")
      .select("*")
      .eq("uploader_id", user.id)
      .eq("kind", "lesson")
      .order("created_at", { ascending: false })
      .limit(6),
    supabase
      .from("credit_transactions")
      .select("*")
      .eq("user_id", user.id)
      .eq("type", "upload_reward"),
    supabase.rpc("recommend_videos", { p_user_id: user.id, p_n: 6 }),
    supabase.rpc("get_my_badge_progress"),
  ]);

  if (!profile) redirect("/onboarding");

  const categories =
    cachedCategories.length > 0
      ? cachedCategories
      : ((
          await supabase
            .from("categories")
            .select("id, parent_id, name, type, slug")
        ).data ?? []);

  const allCategories = (categories ?? []) as Category[];
  const catMap = indexCategories(allCategories);
  const topicIds = (userTopicRows ?? []).map((r) => r.category_id);

  const userTopics = topicIds
    .map((id) => getCategoryAncestry(id, catMap))
    .filter(
      (
        x
      ): x is {
        topic: Category;
        subject: Category | null;
        root: Category | null;
      } => Boolean(x.topic)
    );

  const typedAccess = (accessRows ?? []) as {
    video_id: string;
    via: VideoAccessVia;
  }[];
  const trialUsed = typedAccess.filter((a) => a.via === "trial").length;

  const enriched = enrichVideos({
    videos: (videos ?? []) as VideoRecord[],
    categories: allCategories,
    stats: (stats ?? []) as VideoStats[],
    uploaders: (uploaders ?? []) as UploaderProfile[],
    accessRows: typedAccess,
    userTopicIds: topicIds,
    currentUserId: user.id,
  });

  const continueVideos = [...enriched]
    .sort((a, b) => {
      const rank = (s: string) =>
        s === "unlocked" ? 0 : s === "trial_eligible" ? 1 : 2;
      if (rank(a.access_state) !== rank(b.access_state)) {
        return rank(a.access_state) - rank(b.access_state);
      }
      return b.stats.credibility_score - a.stats.credibility_score;
    })
    .slice(0, 6);

  const summary: CreditSummary = (creditSummary as CreditSummary) ?? {
    user_id: user.id,
    balance: 0,
    held: 0,
    total_earned: 0,
    total_spent: 0,
  };

  const fallbackStats: UserStats = (userStats as UserStats) ?? {
    user_id: user.id,
    xp: 0,
    level: 1,
    current_streak: 0,
    longest_streak: 0,
    last_active_date: null,
  };

  return (
    <DashboardView
      profile={profile as Profile}
      creditSummary={summary}
      trialUsed={trialUsed}
      userTopics={userTopics}
      continueVideos={continueVideos}
      attempts={(attempts ?? []) as AttemptRecord[]}
      leaderboard={(leaderboard ?? []) as LeaderboardEntry[]}
      myUploads={(myUploads ?? []) as VideoRecord[]}
      myUploadRewards={(myUploadRewards ?? []) as CreditTransaction[]}
      recommendedVideos={(Array.isArray(recommendedVideos) ? recommendedVideos : []) as RecommendedVideo[]}
      userStats={fallbackStats}
      badgeProgress={(Array.isArray(badgeProgress) ? badgeProgress : []) as BadgeProgress[]}
    />
  );
}
