import { createClient } from "@/lib/supabase/server";
import { AdminDoubtsView } from "@/components/admin/admin-doubts-view";

export const metadata = { title: "Admin Doubts & Disputes" };

export default async function AdminDoubtsPage() {
  const supabase = await createClient();

  const [
    { data: reports },
    { data: doubts },
    { data: answers },
    { data: profiles },
  ] = await Promise.all([
    supabase
      .from("doubt_reports")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("doubts")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("doubt_answers").select("id, doubt_id, author_id, body, votes_count"),
    supabase.from("profiles").select("id, full_name"),
  ]);

  const names: Record<string, string> = {};
  (profiles ?? []).forEach((p) => {
    names[p.id] = p.full_name || "User";
  });

  return (
    <AdminDoubtsView
      initialReports={reports ?? []}
      initialDoubts={doubts ?? []}
      answers={answers ?? []}
      userNames={names}
    />
  );
}
