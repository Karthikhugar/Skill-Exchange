import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { BadgeProgress, UserStats, XpEvent } from "@/lib/types";
import { AchievementsView } from "@/components/gamification/achievements-view";

export const metadata = { title: "Achievements" };

export default async function AchievementsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: stats }, { data: badges }, { data: events }] =
    await Promise.all([
      supabase
        .from("user_stats")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase.rpc("get_my_badge_progress"),
      supabase
        .from("xp_events")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(100),
    ]);

  const fallbackStats: UserStats = (stats as UserStats) ?? {
    user_id: user.id,
    xp: 0,
    level: 1,
    current_streak: 0,
    longest_streak: 0,
    last_active_date: null,
  };

  return (
    <AchievementsView
      stats={fallbackStats}
      badges={(badges ?? []) as BadgeProgress[]}
      events={(events ?? []) as XpEvent[]}
    />
  );
}
