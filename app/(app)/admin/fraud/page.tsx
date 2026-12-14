import { createClient } from "@/lib/supabase/server";
import type { FraudFlag } from "@/lib/types";
import { AdminFraudView } from "@/components/admin/admin-fraud-view";

export const metadata = { title: "Admin Fraud Monitor" };

export default async function AdminFraudPage() {
  const supabase = await createClient();

  const [{ data: flags }, { data: profiles }, { data: heldTxs }] =
    await Promise.all([
      supabase
        .from("fraud_flags")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase.from("profiles").select("id, full_name"),
      supabase
        .from("credit_transactions")
        .select("user_id, amount")
        .eq("status", "held"),
    ]);

  const userNames: Record<string, string> = {};
  (profiles ?? []).forEach((p) => {
    userNames[p.id] = p.full_name || "User";
  });

  const heldCreditsByUser: Record<string, number> = {};
  (heldTxs ?? []).forEach((t) => {
    heldCreditsByUser[t.user_id] =
      (heldCreditsByUser[t.user_id] ?? 0) + Number(t.amount);
  });

  return (
    <AdminFraudView
      initialFlags={(flags ?? []) as FraudFlag[]}
      userNames={userNames}
      heldCreditsByUser={heldCreditsByUser}
    />
  );
}
