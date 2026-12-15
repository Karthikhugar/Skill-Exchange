import { createClient } from "@/lib/supabase/server";
import {
  fetchCategoriesWithAncestors,
  getCachedRootCategories,
} from "@/lib/cache/reference-data";
import { getCategoryAncestry, indexCategories } from "@/lib/categories";
import type { QuestionAdmin, TestRecord } from "@/lib/types";
import { AdminTestsView } from "@/components/admin/admin-tests-view";

export const metadata = { title: "Admin Tests" };

export default async function AdminTestsPage() {
  const supabase = await createClient();

  const [{ data: tests }, { data: questions }, rootCategories] =
    await Promise.all([
      supabase.from("tests").select("*").order("created_at", { ascending: false }),
      supabase.from("questions").select("*").order("id"),
      getCachedRootCategories(),
    ]);

  const typedTests = (tests ?? []) as TestRecord[];
  const existingCats = await fetchCategoriesWithAncestors(
    supabase,
    typedTests.map((t) => t.category_id)
  );
  const catMap = indexCategories(existingCats);
  const topics = typedTests
    .map((t) => {
      const { root, subject, topic } = getCategoryAncestry(
        t.category_id,
        catMap
      );
      return {
        id: t.category_id,
        label: [root?.name, subject?.name, topic?.name]
          .filter(Boolean)
          .join(" · "),
      };
    })
    .filter((x, i, arr) => x.label && arr.findIndex((y) => y.id === x.id) === i);

  return (
    <AdminTestsView
      initialTests={typedTests}
      initialQuestions={(questions ?? []) as QuestionAdmin[]}
      topics={topics}
      rootCategories={rootCategories}
    />
  );
}
