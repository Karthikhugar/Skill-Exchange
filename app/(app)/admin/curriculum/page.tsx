import { createClient } from "@/lib/supabase/server";
import { CurriculumImportView } from "@/components/admin/curriculum-import-view";

export const metadata = { title: "Admin Curriculum Import" };

export default async function AdminCurriculumPage() {
  const supabase = await createClient();

  const [
    { count: subjectsCount },
    { count: modulesCount },
    { count: topicsCount },
    { count: branchesCount },
  ] = await Promise.all([
    supabase
      .from("categories")
      .select("id", { count: "exact", head: true })
      .eq("type", "subject")
      .not("scheme", "is", null),
    supabase
      .from("categories")
      .select("id", { count: "exact", head: true })
      .eq("type", "module")
      .not("scheme", "is", null),
    supabase
      .from("categories")
      .select("id", { count: "exact", head: true })
      .eq("type", "topic")
      .not("scheme", "is", null),
    supabase
      .from("categories")
      .select("id", { count: "exact", head: true })
      .eq("type", "branch")
      .not("scheme", "is", null),
  ]);

  return (
    <CurriculumImportView
      stats={{
        branches: branchesCount ?? 0,
        subjects: subjectsCount ?? 0,
        modules: modulesCount ?? 0,
        topics: topicsCount ?? 0,
      }}
    />
  );
}
