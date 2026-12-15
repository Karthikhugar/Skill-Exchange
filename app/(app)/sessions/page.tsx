import { redirect } from "next/navigation";
import {
  getCachedProfile,
  getCachedServerClient,
  getCachedUser,
} from "@/lib/supabase/request-cache";
import {
  fetchCategoriesWithAncestors,
  getCachedRootCategories,
  getRequestCreditRules,
} from "@/lib/cache/reference-data";
import { indexCategories } from "@/lib/categories";
import { SessionsView } from "@/components/sessions/sessions-view";

export const metadata = { title: "1:1 Mentoring Sessions" };

export default async function SessionsPage() {
  const [supabase, user] = await Promise.all([
    getCachedServerClient(),
    getCachedUser(),
  ]);
  if (!user) redirect("/login");

  // Lazy maintenance trigger (60s-throttled)
  void supabase.rpc("run_maintenance", { p_source: "lazy" });

  const [
    profile,
    rootCategories,
    rules,
    { data: wallet },
    { data: slots },
    { data: bookings },
    { data: profiles },
    { data: myApprovedVids },
  ] = await Promise.all([
    getCachedProfile(user.id),
    getCachedRootCategories(),
    getRequestCreditRules(),
    supabase
      .from("credit_wallets")
      .select("balance")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("session_slots")
      .select("*")
      .order("start_at", { ascending: true })
      .limit(150),
    supabase
      .from("session_bookings")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.rpc("get_public_profiles", { p_ids: null }),
    supabase
      .from("videos")
      .select("id")
      .eq("uploader_id", user.id)
      .eq("status", "approved")
      .eq("kind", "lesson")
      .limit(1),
  ]);

  const rawSlots = slots ?? [];
  const cats = await fetchCategoriesWithAncestors(
    supabase,
    rawSlots.map((s) => s.category_id)
  );
  const catMap = indexCategories(cats);

  const nameMap = new Map<string, string>();
  ((profiles ?? []) as { id: string; full_name: string }[]).forEach((p) =>
    nameMap.set(p.id, p.full_name || "Member")
  );

  const slotMap = new Map(rawSlots.map((s) => [s.id, s]));

  const enrichedSlots = rawSlots.map((s) => {
    const c = catMap.get(s.category_id);
    return {
      ...s,
      contributor_name: nameMap.get(s.contributor_id) ?? "Contributor",
      category_name: c?.name ?? "Curriculum",
      category_ancestors: c?.ancestors ?? [],
    };
  });

  const enrichedBookings = (bookings ?? []).map((b) => {
    const s = slotMap.get(b.slot_id);
    const c = s ? catMap.get(s.category_id) : undefined;
    return {
      ...b,
      start_at: s?.start_at ?? b.created_at,
      end_at: s?.end_at ?? b.created_at,
      price_credits: s?.price_credits ?? 0,
      contributor_id: s?.contributor_id ?? "",
      contributor_name: s ? nameMap.get(s.contributor_id) ?? "Mentor" : "Mentor",
      learner_name: nameMap.get(b.learner_id) ?? "Learner",
      category_name: c?.name ?? "Session",
    };
  });

  const ruleMap = new Map(rules.map((r) => [r.key, Number(r.value)]));
  const canHost =
    profile?.role === "admin" ||
    (profile?.role === "contributor" && (myApprovedVids?.length ?? 0) > 0);

  return (
    <SessionsView
      userId={user.id}
      userRole={profile?.role ?? "learner"}
      canHost={canHost}
      initialBalance={Number(wallet?.balance ?? 0)}
      rules={{
        minNoticeHours: ruleMap.get("session_min_notice_hours") ?? 2,
        freeCancelHours: ruleMap.get("session_free_cancel_hours") ?? 24,
        autoReleaseHours: ruleMap.get("session_auto_release_hours") ?? 24,
        payoutPct: ruleMap.get("session_payout_pct") ?? 90,
      }}
      rootCategories={rootCategories}
      initialSlots={enrichedSlots}
      initialBookings={enrichedBookings}
    />
  );
}
