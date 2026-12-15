import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fetchCategoriesWithAncestors } from "@/lib/cache/reference-data";
import { getCategoryAncestry, indexCategories } from "@/lib/categories";
import type {
  AttemptRecord,
  Category,
  ExplanationAiFeedback,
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
    { data: attempts },
    { data: rewardRule },
  ] = await Promise.all([
    supabase.from("tests").select("*").eq("id", id).maybeSingle(),
    supabase.rpc("get_test_questions", { p_test_id: id }),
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

  const categories = await fetchCategoriesWithAncestors(supabase, [
    (test as TestRecord).category_id,
  ]);

  const typedAttempts = (attempts ?? []) as AttemptRecord[];
  const latestAttempt = typedAttempts[0] ?? null;
  const passedAttempt =
    typedAttempts.find((a) => a.passed || a.status === "passed") ?? null;

  const reviewTarget = passedAttempt ?? latestAttempt;
  let initialReviewItems = null;
  let explanationFeedback: ExplanationAiFeedback | null = null;
  if (reviewTarget && reviewTarget.submitted_at) {
    const { data: reviewData } = await supabase.rpc("get_attempt_review", {
      p_attempt_id: reviewTarget.id,
    });
    if (reviewData?.items) {
      initialReviewItems = reviewData.items;
    }
  }
  if (
    reviewTarget &&
    (reviewTarget.status === "passed" || reviewTarget.status === "failed")
  ) {
    const { data: fbRow } = await supabase
      .from("explanation_ai_feedback")
      .select("attempt_id, suggested_score, rubric, strengths, improvements, summary, model, created_at")
      .eq("attempt_id", reviewTarget.id)
      .maybeSingle();
    if (fbRow) {
      explanationFeedback = fbRow as ExplanationAiFeedback;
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
      explanationFeedback={explanationFeedback}
      testPassReward={Number(rewardRule?.value ?? 50)}
    />
  );
}
