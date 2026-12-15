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
import { DoubtsFeedView, type DoubtFeedItem } from "@/components/doubts/doubts-feed-view";

export const metadata = { title: "Doubt Bounties" };

export default async function DoubtsPage() {
  const [supabase, user] = await Promise.all([
    getCachedServerClient(),
    getCachedUser(),
  ]);
  if (!user) redirect("/login");

  // Lazy maintenance trigger (60s-throttled in Postgres)
  void supabase.rpc("run_maintenance", { p_source: "lazy" });

  const [
    profile,
    rootCategories,
    rules,
    { data: wallet },
    { data: doubts },
    { data: answers },
    { data: profiles },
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
      .from("doubts")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("doubt_answers").select("id, doubt_id"),
    supabase.rpc("get_public_profiles", { p_ids: null }),
  ]);

  const rawDoubts = doubts ?? [];
  const cats = await fetchCategoriesWithAncestors(
    supabase,
    rawDoubts.map((d) => d.category_id)
  );
  const catMap = indexCategories(cats);

  const nameMap = new Map<string, string>();
  ((profiles ?? []) as { id: string; full_name: string }[]).forEach((p) =>
    nameMap.set(p.id, p.full_name || "Learner")
  );

  const ansCountMap = new Map<string, number>();
  (answers ?? []).forEach((a) => {
    ansCountMap.set(a.doubt_id, (ansCountMap.get(a.doubt_id) ?? 0) + 1);
  });

  const items: DoubtFeedItem[] = rawDoubts.map((d) => {
    const c = catMap.get(d.category_id);
    return {
      id: d.id,
      asker_id: d.asker_id,
      asker_name: nameMap.get(d.asker_id) ?? "Learner",
      category_id: d.category_id,
      category_name: c?.name ?? "Curriculum",
      category_ancestors: c?.ancestors ?? [],
      title: d.title,
      body: d.body,
      bounty: d.bounty,
      status: d.status,
      expires_at: d.expires_at,
      created_at: d.created_at,
      answers_count: ansCountMap.get(d.id) ?? 0,
    };
  });

  const ruleMap = new Map(rules.map((r) => [r.key, Number(r.value)]));

  return (
    <DoubtsFeedView
      userId={user.id}
      userRole={profile?.role ?? "learner"}
      initialBalance={Number(wallet?.balance ?? 0)}
      bountyMin={ruleMap.get("bounty_min") ?? 5}
      bountyMax={ruleMap.get("bounty_max") ?? 200}
      bountyExpiryDays={ruleMap.get("bounty_expiry_days") ?? 7}
      rootCategories={rootCategories}
      initialDoubts={items}
    />
  );
}
