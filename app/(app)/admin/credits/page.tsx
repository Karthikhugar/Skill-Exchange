import { createClient } from "@/lib/supabase/server";
import type { CreditRule, CreditTransaction } from "@/lib/types";
import { AdminCreditsView } from "@/components/admin/admin-credits-view";

export const metadata = { title: "Admin Credits" };

export default async function AdminCreditsPage() {
  const supabase = await createClient();

  const [{ data: rules }, { data: transactions }, { data: profiles }] =
    await Promise.all([
      supabase.from("credit_rules").select("*").order("key"),
      supabase
        .from("credit_transactions")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(250),
      supabase.from("profiles").select("id, full_name"),
    ]);

  const userNames: Record<string, string> = {};
  (profiles ?? []).forEach((p) => {
    userNames[p.id] = p.full_name || "User";
  });

  return (
    <AdminCreditsView
      initialRules={(rules ?? []) as CreditRule[]}
      transactions={(transactions ?? []) as CreditTransaction[]}
      userNames={userNames}
    />
  );
}
