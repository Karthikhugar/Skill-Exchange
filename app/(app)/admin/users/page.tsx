import { createClient } from "@/lib/supabase/server";
import type { CreditSummary, UserRole } from "@/lib/types";
import {
  AdminUsersView,
  type AdminUserRow,
} from "@/components/admin/admin-users-view";

export const metadata = { title: "Admin Users" };

export default async function AdminUsersPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: profiles }, { data: summaries }, { data: attempts }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase.from("user_credit_summary").select("*"),
      supabase.from("attempts").select("user_id"),
    ]);

  const sumMap = new Map<string, CreditSummary>();
  ((summaries ?? []) as CreditSummary[]).forEach((s) =>
    sumMap.set(s.user_id, s)
  );

  const attemptCountMap = new Map<string, number>();
  (attempts ?? []).forEach((a) => {
    attemptCountMap.set(a.user_id, (attemptCountMap.get(a.user_id) ?? 0) + 1);
  });

  const rows: AdminUserRow[] = (profiles ?? []).map((p) => {
    const s = sumMap.get(p.id);
    return {
      id: p.id,
      full_name: p.full_name,
      role: p.role as UserRole,
      education_level: p.education_level,
      language_pref: p.language_pref,
      onboarded: p.onboarded,
      created_at: p.created_at,
      balance: s?.balance ?? 0,
      held: s?.held ?? 0,
      attempts_count: attemptCountMap.get(p.id) ?? 0,
    };
  });

  return (
    <AdminUsersView
      initialUsers={rows}
      currentAdminId={user?.id ?? ""}
    />
  );
}
