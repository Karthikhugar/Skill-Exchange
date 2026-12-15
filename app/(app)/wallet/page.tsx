import { redirect } from "next/navigation";
import {
  getCachedServerClient,
  getCachedUser,
} from "@/lib/supabase/request-cache";
import type {
  CreditRule,
  CreditSummary,
  CreditTransaction,
} from "@/lib/types";
import { WalletView } from "@/components/wallet/wallet-view";

export const metadata = { title: "Credit Wallet" };

export default async function WalletPage() {
  const [supabase, user] = await Promise.all([
    getCachedServerClient(),
    getCachedUser(),
  ]);
  if (!user) redirect("/login");

  const [{ data: summary }, { data: transactions }, { data: rules }] =
    await Promise.all([
      supabase
        .from("user_credit_summary")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("credit_transactions")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
      supabase.from("credit_rules").select("*"),
    ]);

  const fallbackSummary: CreditSummary = (summary as CreditSummary) ?? {
    user_id: user.id,
    balance: 0,
    held: 0,
    total_earned: 0,
    total_spent: 0,
  };

  return (
    <WalletView
      initialSummary={fallbackSummary}
      initialTransactions={(transactions ?? []) as CreditTransaction[]}
      rules={(rules ?? []) as CreditRule[]}
    />
  );
}
