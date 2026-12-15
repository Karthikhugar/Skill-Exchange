import { createClient } from "@/lib/supabase/server";
import { fetchCategoriesWithAncestors } from "@/lib/cache/reference-data";
import { getCategoryAncestry, indexCategories } from "@/lib/categories";
import type { Category, ExplanationAiFeedback } from "@/lib/types";
import {
  ReviewQueueView,
  type PendingExplanationItem,
  type PendingLessonItem,
} from "@/components/admin/review-queue-view";

export const metadata = { title: "Admin Review Queue" };

export default async function AdminReviewPage() {
  const supabase = await createClient();

  const [
    { data: pendingVideos },
    { data: pendingAttempts },
    { data: profiles },
    { data: tests },
    { data: feedbackRows },
  ] = await Promise.all([
    supabase
      .from("videos")
      .select("*")
      .eq("status", "pending")
      .eq("kind", "lesson")
      .order("created_at", { ascending: true }),
    supabase
      .from("attempts")
      .select("*")
      .eq("status", "pending_review")
      .order("submitted_at", { ascending: true }),
    supabase.from("profiles").select("id, full_name"),
    supabase.from("tests").select("id, title, pass_mark, category_id"),
    supabase.from("explanation_ai_feedback").select("*"),
  ]);

  const categories = await fetchCategoriesWithAncestors(supabase, [
    ...(pendingVideos ?? []).map((v) => v.category_id),
    ...(tests ?? []).map((t) => t.category_id),
  ]);

  const profileMap = new Map<string, string>();
  (profiles ?? []).forEach((p) => profileMap.set(p.id, p.full_name || "User"));

  const catMap = indexCategories((categories ?? []) as Category[]);
  const testMap = new Map<
    string,
    { title: string; pass_mark: number; category_id: string }
  >();
  (tests ?? []).forEach((t) => testMap.set(t.id, t));

  const videoItems: PendingLessonItem[] = (pendingVideos ?? []).map((v) => {
    const { root, subject, topic } = getCategoryAncestry(v.category_id, catMap);
    return {
      id: v.id,
      title: v.title,
      description: v.description,
      language: v.language,
      duration_sec: v.duration_sec,
      thumbnail_url: v.thumbnail_url,
      created_at: v.created_at,
      uploader_name: profileMap.get(v.uploader_id) ?? "Contributor",
      category_path: [root?.name, subject?.name, topic?.name]
        .filter(Boolean)
        .join(" · "),
    };
  });

  const feedbackMap = new Map<string, ExplanationAiFeedback>();
  (feedbackRows ?? []).forEach((f) => {
    feedbackMap.set(f.attempt_id as string, f as ExplanationAiFeedback);
  });

  const explanationItems: PendingExplanationItem[] = (pendingAttempts ?? []).map(
    (a) => {
      const t = testMap.get(a.test_id);
      const topicName = t ? catMap.get(t.category_id)?.name ?? "" : "";
      return {
        attempt_id: a.id,
        test_title: t?.title ?? "Skill Assessment",
        pass_mark: t?.pass_mark ?? 60,
        mcq_score: Number(a.mcq_score ?? 0),
        user_name: profileMap.get(a.user_id) ?? "Learner",
        explanation_video_id: a.explanation_video_id,
        submitted_at: a.submitted_at ?? a.created_at,
        topic_name: topicName,
        ai_feedback: feedbackMap.get(a.id) ?? null,
      };
    }
  );

  return (
    <ReviewQueueView
      initialVideos={videoItems}
      initialExplanations={explanationItems}
    />
  );
}
