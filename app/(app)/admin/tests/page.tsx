import { createClient } from "@/lib/supabase/server";
import { getCategoryAncestry, indexCategories } from "@/lib/categories";
import type { Category, QuestionAdmin, TestRecord } from "@/lib/types";
import { AdminTestsView } from "@/components/admin/admin-tests-view";

export const metadata = { title: "Admin Tests" };

export default async function AdminTestsPage() {
  const supabase = await createClient();

  const [{ data: tests }, { data: questions }, { data: categories }] =
    await Promise.all([
      supabase.from("tests").select("*").order("created_at", { ascending: false }),
      supabase.from("questions").select("*").order("id"),
      supabase.from("categories").select("id, parent_id, name, type, slug"),
    ]);

  const allCats = (categories ?? []) as Category[];
  const catMap = indexCategories(allCats);
  const topics = allCats
    .filter((c) => c.type === "topic")
    .map((c) => {
      const { root, subject } = getCategoryAncestry(c.id, catMap);
      return {
        id: c.id,
        label: [root?.name, subject?.name, c.name].filter(Boolean).join(" · "),
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label));

  return (
    <AdminTestsView
      initialTests={(tests ?? []) as TestRecord[]}
      initialQuestions={(questions ?? []) as QuestionAdmin[]}
      topics={topics}
    />
  );
}
