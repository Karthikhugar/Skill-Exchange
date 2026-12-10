import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCategoryAncestry, indexCategories } from "@/lib/categories";
import type {
  AttemptRecord,
  Category,
  QuestionClient,
  TestRecord,
} from "@/lib/types";
import { TestRunnerView } from "@/components/tests/test-runner-view";

export const metadata = { title: "Skill Assessment" };

export default async function TestDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const [
    { data: test },
    { data: questions },
    { data: categories },
    { data: attempts },
    { data: rewardRule },
  ] = await Promise.all([
    supabase.from("tests").select("*").eq("id", id).maybeSingle(),
    supabase.rpc("get_test_questions", { p_test_id: id }),
    supabase.from("categories").select("id, parent_id, name, type, slug"),
    supabase
      .from("attempts")
      .select("*")
      .eq("user_id", user.id)
      .eq("test_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("credit_rules")
      .select("value")
      .eq("key", "test_pass_reward")
      .maybeSingle(),
  ]);

  if (!test) notFound();

  const typedAttempts = (attempts ?? []) as AttemptRecord[];
  const latestAttempt = typedAttempts[0] ?? null;
  const passedAttempt =
    typedAttempts.find((a) => a.passed || a.status === "passed") ?? null;

  const reviewTarget = passedAttempt ?? latestAttempt;
  let initialReviewItems = null;
  if (reviewTarget && reviewTarget.submitted_at) {
    const { data: reviewData } = await supabase.rpc("get_attempt_review", {
      p_attempt_id: reviewTarget.id,
    });
    if (reviewData?.items) {
      initialReviewItems = reviewData.items;
    }
  }

  const catMap = indexCategories((categories ?? []) as Category[]);
  const { topic, subject, root } = getCategoryAncestry(
    (test as TestRecord).category_id,
    catMap
  );

  return (
    <TestRunnerView
      test={test as TestRecord}
      topic={topic}
      subject={subject}
      root={root}
      questions={(questions ?? []) as QuestionClient[]}
      latestAttempt={latestAttempt}
      passedAttempt={passedAttempt}
      initialReviewItems={initialReviewItems}
      testPassReward={Number(rewardRule?.value ?? 50)}
    />
  );
}
