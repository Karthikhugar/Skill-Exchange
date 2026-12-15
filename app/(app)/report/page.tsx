import { redirect } from "next/navigation";
import { headers } from "next/headers";
import {
  getCachedServerClient,
  getCachedUser,
} from "@/lib/supabase/request-cache";
import { getSiteUrl } from "@/lib/site-url";
import {
  ProgressReportView,
  type ProgressReportData,
  type ShareTokenRow,
} from "@/components/report/progress-report-view";

export const metadata = { title: "Progress Report" };

export default async function ProgressReportPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const sp = await searchParams;
  const period = (["30d", "90d", "all"].includes(sp.period || "")
    ? sp.period
    : "30d") as "30d" | "90d" | "all";

  const [supabase, user] = await Promise.all([
    getCachedServerClient(),
    getCachedUser(),
  ]);
  if (!user) redirect("/login");

  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") || hdrs.get("host");
  const proto = hdrs.get("x-forwarded-proto") || "https";
  const siteUrl = getSiteUrl(host ? `${proto}://${host}` : undefined);

  const [{ data: report }, { data: tokens }] = await Promise.all([
    supabase.rpc("get_my_progress_report", { p_period: period }),
    supabase
      .from("report_share_tokens")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(15),
  ]);

  return (
    <ProgressReportView
      report={report as ProgressReportData}
      siteUrl={siteUrl}
      initialShareTokens={(tokens ?? []) as ShareTokenRow[]}
    />
  );
}
