import { redirect } from "next/navigation";
import {
  getCachedServerClient,
  getCachedUser,
} from "@/lib/supabase/request-cache";
import type { XpLeaderboardRow } from "@/lib/types";
import { LeaderboardView } from "@/components/gamification/leaderboard-view";

export const metadata = { title: "Leaderboard" };

export default async function LeaderboardPage() {
  const [supabase, user] = await Promise.all([
    getCachedServerClient(),
    getCachedUser(),
  ]);
  if (!user) redirect("/login");

  const [
    { data: weeklyTop },
    { data: allTimeTop },
    { data: myWeekly },
    { data: myAllTime },
  ] = await Promise.all([
    supabase.from("leaderboard_weekly").select("*").limit(20),
    supabase.from("leaderboard_alltime").select("*").limit(20),
    supabase
      .from("leaderboard_weekly")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("leaderboard_alltime")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  return (
    <LeaderboardView
      currentUserId={user.id}
      weeklyRows={(weeklyTop ?? []) as XpLeaderboardRow[]}
      allTimeRows={(allTimeTop ?? []) as XpLeaderboardRow[]}
      myWeekly={(myWeekly as XpLeaderboardRow | null) ?? null}
      myAllTime={(myAllTime as XpLeaderboardRow | null) ?? null}
    />
  );
}
