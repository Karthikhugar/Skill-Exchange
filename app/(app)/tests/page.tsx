import { redirect } from "next/navigation";
import {
  getCachedServerClient,
  getCachedUser,
} from "@/lib/supabase/request-cache";
import { fetchCategoriesWithAncestors } from "@/lib/cache/reference-data";
import { getCategoryAncestry, indexCategories } from "@/lib/categories";
import type { AttemptRecord, Category, TestRecord } from "@/lib/types";
import {
  TestsListView,
  type EnrichedTestItem,
} from "@/components/tests/tests-list-view";

export const metadata = { title: "Skill Tests" };

export default async function TestsPage() {
  const [supabase, user] = await Promise.all([
    getCachedServerClient(),
    getCachedUser(),
  ]);

  if (!user) redirect("/login");

  const [
    { data: tests },
    { data: userTopics },
    { data: attempts },
    { data: rewardRule },
    { data: qCounts },
  ] = await Promise.all([
    supabase.from("tests").select("*").order("created_at", { ascending: true }),
    supabase.from("user_topics").select("category_id").eq("user_id", user.id),
    supabase
      .from("attempts")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("credit_rules")
      .select("value")
      .eq("key", "test_pass_reward")
      .maybeSingle(),
    supabase.rpc("get_test_question_counts"),
  ]);

  const typedTests = (tests ?? []) as TestRecord[];
  const myTopicIds = (userTopics ?? []).map((r) => r.category_id);
  const categories = await fetchCategoriesWithAncestors(supabase, [
    ...typedTests.map((t) => t.category_id),
    ...myTopicIds,
  ]);
  const qCountMap = new Map<string, number>(
    ((qCounts ?? []) as { test_id: string; question_count: number }[]).map(
      (r) => [r.test_id, Number(r.question_count ?? 0)]
    )
  );

  const catMap = indexCategories(categories);
  const myTopicSet = new Set(myTopicIds);
  const typedAttempts = (attempts ?? []) as AttemptRecord[];

  const enriched: EnrichedTestItem[] = typedTests
    .map((t) => {
      const { topic, subject, root, chain } = getCategoryAncestry(
        t.category_id,
        catMap
      );
      const testAttempts = typedAttempts.filter((a) => a.test_id === t.id);
      const latestAttempt = testAttempts[0] ?? null;
      const bestPassedAttempt =
        testAttempts
          .filter((a) => a.passed || a.status === "passed")
          .sort((a, b) => Number(b.total) - Number(a.total))[0] ?? null;

      const matchesUserTopic =
        myTopicSet.has(t.category_id) ||
        chain.some((node) => myTopicSet.has(node.id));

      return {
        ...t,
        questionCount: qCountMap.get(t.id) ?? 0,
        topic,
        subject,
        root,
        matchesUserTopic,
        latestAttempt,
        bestPassedAttempt,
      };
    })
    .sort((a, b) => {
      if (a.matchesUserTopic !== b.matchesUserTopic) {
        return a.matchesUserTopic ? -1 : 1;
      }
      return a.title.localeCompare(b.title);
    });

  return (
    <TestsListView
      tests={enriched}
      testPassReward={Number(rewardRule?.value ?? 50)}
    />
  );
}
