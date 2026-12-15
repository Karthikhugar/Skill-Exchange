import { createClient } from "@/lib/supabase/server";
import { AdminChatReportsView } from "@/components/admin/admin-chat-reports-view";

export const metadata = { title: "Admin Chat Reports" };

export default async function AdminChatReportsPage() {
  const supabase = await createClient();

  const [{ data: reports }, { data: profiles }] = await Promise.all([
    supabase
      .from("dm_reports")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("profiles").select("id, full_name"),
  ]);

  const names: Record<string, string> = {};
  (profiles ?? []).forEach((p) => {
    names[p.id] = p.full_name || "User";
  });

  return (
    <AdminChatReportsView initialReports={reports ?? []} userNames={names} />
  );
}
