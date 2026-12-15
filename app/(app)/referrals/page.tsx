import { redirect } from "next/navigation";
import { headers } from "next/headers";
import {
  getCachedServerClient,
  getCachedUser,
} from "@/lib/supabase/request-cache";
import { getRequestCreditRules } from "@/lib/cache/reference-data";
import { getSiteUrl } from "@/lib/site-url";
import { ReferralsView } from "@/components/referrals/referrals-view";

export const metadata = { title: "Referrals" };

export default async function ReferralsPage() {
  const [supabase, user] = await Promise.all([
    getCachedServerClient(),
    getCachedUser(),
  ]);
  if (!user) redirect("/login");

  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") || hdrs.get("host");
  const proto = hdrs.get("x-forwarded-proto") || "https";
  const siteUrl = getSiteUrl(host ? `${proto}://${host}` : undefined);

  const [
    { data: myCode },
    rules,
    { data: myReferrals },
    { data: profiles },
  ] = await Promise.all([
    supabase.rpc("ensure_my_referral_code"),
    getRequestCreditRules(),
    supabase
      .from("referrals")
      .select("*")
      .eq("referrer_id", user.id)
      .order("created_at", { ascending: false }),
    supabase.rpc("get_public_profiles", { p_ids: null }),
  ]);

  const ruleMap = new Map(rules.map((r) => [r.key, Number(r.value)]));
  const profMap = new Map(
    ((profiles ?? []) as { id: string; full_name: string }[]).map((p) => [
      p.id,
      { name: p.full_name || "Learner", onboarded: true },
    ])
  );

  const list = (myReferrals ?? []).map((r) => ({
    ...r,
    referee_name: profMap.get(r.referee_id)?.name ?? "Learner",
    referee_onboarded: profMap.get(r.referee_id)?.onboarded ?? false,
  }));

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const rewardedThisMonth = list.filter(
    (r) =>
      r.status === "rewarded" &&
      r.rewarded_at &&
      new Date(r.rewarded_at) >= monthStart
  ).length;

  return (
    <ReferralsView
      code={String(myCode || "")}
      shareLink={`${siteUrl}/signup?ref=${encodeURIComponent(String(myCode || ""))}`}
      rewardAmount={ruleMap.get("referral_reward") ?? 25}
      monthlyCap={ruleMap.get("referral_monthly_cap") ?? 10}
      rewardedThisMonth={rewardedThisMonth}
      referrals={list}
    />
  );
}
