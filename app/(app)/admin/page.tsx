import { createClient } from "@/lib/supabase/server";
import {
  AdminOverviewView,
  type AdminOverviewData,
} from "@/components/admin/admin-overview";

export const metadata = { title: "Admin Overview" };

export default async function AdminPage() {
  const supabase = await createClient();

  const [
    { data: profiles },
    { data: videos },
    { data: attempts },
    { data: txs },
    { data: lastMaintRow },
  ] = await Promise.all([
    supabase.from("profiles").select("id, created_at").order("created_at"),
    supabase.from("videos").select("id, status, kind"),
    supabase.from("attempts").select("id, status, passed"),
    supabase.from("credit_transactions").select("amount, type, status"),
    supabase
      .from("maintenance_runs")
      .select("ran_at")
      .order("ran_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const allProfiles = profiles ?? [];
  const lessonVideos = (videos ?? []).filter((v) => v.kind === "lesson");
  const allAttempts = attempts ?? [];
  const allTxs = txs ?? [];

  // Group signups by Month-Day (cumulative or daily)
  const signupMap = new Map<string, number>();
  allProfiles.forEach((p) => {
    const label = new Date(p.created_at).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
    signupMap.set(label, (signupMap.get(label) ?? 0) + 1);
  });
  let running = 0;
  const signupsByDate = Array.from(signupMap.entries()).map(([date, count]) => {
    running += count;
    return { date, signups: running };
  });

  const videosByStatus = [
    {
      name: "Approved",
      count: lessonVideos.filter((v) => v.status === "approved").length,
    },
    {
      name: "Pending",
      count: lessonVideos.filter((v) => v.status === "pending").length,
    },
    {
      name: "Rejected",
      count: lessonVideos.filter((v) => v.status === "rejected").length,
    },
  ];

  const txGroups: Record<string, { issued: number; spent: number }> = {
    "Test Reward": { issued: 0, spent: 0 },
    "Upload Reward": { issued: 0, spent: 0 },
    Purchases: { issued: 0, spent: 0 },
    Unlocks: { issued: 0, spent: 0 },
    Royalties: { issued: 0, spent: 0 },
  };

  let creditsIssued = 0;
  let creditsSpent = 0;
  allTxs.forEach((t) => {
    const amt = Number(t.amount);
    if (amt > 0) creditsIssued += amt;
    if (amt < 0) creditsSpent += Math.abs(amt);

    if (t.type === "test_reward") txGroups["Test Reward"].issued += amt;
    else if (t.type === "upload_reward") txGroups["Upload Reward"].issued += amt;
    else if (t.type === "purchase") txGroups["Purchases"].issued += amt;
    else if (t.type === "unlock_spend")
      txGroups["Unlocks"].spent += Math.abs(amt);
    else if (t.type === "uploader_earning")
      txGroups["Royalties"].issued += amt;
  });

  const creditsByType = Object.entries(txGroups).map(([name, vals]) => ({
    name,
    ...vals,
  }));

  const passedCount = allAttempts.filter(
    (a) => a.status === "passed" || a.passed
  ).length;
  const failedCount = allAttempts.filter((a) => a.status === "failed").length;
  const pendingExpCount = allAttempts.filter(
    (a) => a.status === "pending_review"
  ).length;
  const gradedTotal = passedCount + failedCount;
  const passRatePct =
    gradedTotal > 0 ? Math.round((passedCount / gradedTotal) * 100) : 0;

  const data: AdminOverviewData = {
    totalUsers: allProfiles.length,
    totalLessons: lessonVideos.length,
    pendingReviews:
      lessonVideos.filter((v) => v.status === "pending").length +
      pendingExpCount,
    creditsIssued,
    creditsSpent,
    signupsByDate:
      signupsByDate.length > 0
        ? signupsByDate
        : [{ date: "Today", signups: allProfiles.length }],
    videosByStatus,
    creditsByType,
    testOutcomes: [
      { name: "Passed", value: passedCount },
      { name: "Failed", value: failedCount },
      { name: "Pending", value: pendingExpCount },
    ],
    passRatePct,
    lastMaintenanceAt: lastMaintRow?.ran_at ?? null,
  };

  return <AdminOverviewView data={data} />;
}
