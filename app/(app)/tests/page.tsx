import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCategoryAncestry, indexCategories } from "@/lib/categories";
import type { AttemptRecord, Category, TestRecord } from "@/lib/types";
import {
  TestsListView,
  type EnrichedTestItem,
} from "@/components/tests/tests-list-view";

export const metadata = { title: "Skill Tests" };

export default async function TestsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const [
    { data: tests },
    { data: categories },
    { data: userTopics },
    { data: attempts },
    { data: rewardRule },
  ] = await Promise.all([
    supabase.from("tests").select("*").order("created_at", { ascending: true }),
    supabase.from("categories").select("id, parent_id, name, type, slug"),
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
  ]);

  const typedTests = (tests ?? []) as TestRecord[];
  const qCountEntries = await Promise.all(
    typedTests.map(async (t) => {
      const { data } = await supabase.rpc("get_test_questions", {
        p_test_id: t.id,
      });
      return [t.id, Array.isArray(data) ? data.length : 0] as const;
    })
  );
  const qCountMap = new Map<string, number>(qCountEntries);

  const catMap = indexCategories((categories ?? []) as Category[]);
  const myTopicSet = new Set((userTopics ?? []).map((r) => r.category_id));
  const typedAttempts = (attempts ?? []) as AttemptRecord[];

  const enriched: EnrichedTestItem[] = typedTests
    .map((t) => {
      const { topic, subject, root } = getCategoryAncestry(
        t.category_id,
        catMap
      );
      const testAttempts = typedAttempts.filter((a) => a.test_id === t.id);
      const latestAttempt = testAttempts[0] ?? null;
      const bestPassedAttempt =
        testAttempts
          .filter((a) => a.passed || a.status === "passed")
          .sort((a, b) => Number(b.total) - Number(a.total))[0] ?? null;

      return {
        ...t,
        questionCount: qCountMap.get(t.id) ?? 0,
        topic,
        subject,
        root,
        matchesUserTopic: myTopicSet.has(t.category_id),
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
