"use client";

import * as React from "react";
import { Coins, Save, Sliders } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { CreditRule, CreditTransaction, CreditTxType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { CountUpNumber, PageMotion } from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";

const TX_LABELS: Record<CreditTxType, string> = {
  test_reward: "Test Reward",
  upload_reward: "Upload Reward",
  unlock_spend: "Unlock Spend",
  uploader_earning: "Uploader Earning",
  purchase: "Purchase",
  escrow_hold: "Escrow Hold",
  escrow_refund: "Escrow Refund",
  bounty_payout: "Bounty Payout",
  session_payout: "Session Payout",
  chat_payout: "Chat Payout",
  referral_reward: "Referral Reward",
};

const PAGE_SIZE = 12;

export function AdminCreditsView({
  initialRules,
  transactions,
  userNames,
}: {
  initialRules: CreditRule[];
  transactions: CreditTransaction[];
  userNames: Record<string, string>;
}) {
  const [rules, setRules] = React.useState(initialRules);
  const [draftValues, setDraftValues] = React.useState<Record<string, string>>(
    () => {
      const init: Record<string, string> = {};
      initialRules.forEach((r) => {
        init[r.key] = String(r.value);
      });
      return init;
    }
  );
  const [savingKey, setSavingKey] = React.useState<string | null>(null);

  const [typeFilter, setTypeFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [page, setPage] = React.useState(1);

  const totals = React.useMemo(() => {
    let releasedIssued = 0;
    let heldTotal = 0;
    let totalSpent = 0;
    transactions.forEach((t) => {
      const a = Number(t.amount);
      if (t.status === "held" && a > 0) heldTotal += a;
      else if (t.status === "released" && a > 0) releasedIssued += a;
      else if (t.status === "released" && a < 0) totalSpent += Math.abs(a);
    });
    return {
      releasedIssued,
      heldTotal,
      totalSpent,
      netCirculating: releasedIssued - totalSpent,
    };
  }, [transactions]);

  const filtered = React.useMemo(() => {
    return transactions.filter((t) => {
      if (typeFilter !== "all" && t.type !== typeFilter) return false;
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      return true;
    });
  }, [transactions, typeFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const handleSaveRule = async (key: string) => {
    const parsed = Number(draftValues[key]);
    if (!Number.isFinite(parsed) || parsed < 0) {
      toast.error("Please enter a valid non-negative number.");
      return;
    }
    setSavingKey(key);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("credit_rules")
        .update({ value: parsed, updated_at: new Date().toISOString() })
        .eq("key", key);
      if (error) throw error;
      setRules((prev) =>
        prev.map((r) => (r.key === key ? { ...r, value: parsed } : r))
      );
      toast.success(`Updated "${key}" to ${parsed}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update rule.");
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <PageMotion className="space-y-6">
      {/* Totals */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Released issued</p>
            <p className="mt-1 text-2xl font-bold text-emerald-500">
              +<CountUpNumber value={totals.releasedIssued} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Held in escrow</p>
            <p className="mt-1 text-2xl font-bold text-amber-500">
              <CountUpNumber value={totals.heldTotal} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Total spent</p>
            <p className="mt-1 text-2xl font-bold text-rose-500">
              -<CountUpNumber value={totals.totalSpent} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Net circulating</p>
            <p className="mt-1 text-2xl font-bold text-indigo-500">
              <CountUpNumber value={totals.netCirculating} />
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Inline Editable Credit Rules */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sliders className="h-4 w-4 text-indigo-500" />
            Credit economy rules
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {rules.map((r) => {
              const dirty = Number(draftValues[r.key]) !== Number(r.value);
              return (
                <div
                  key={r.key}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-border/70 bg-secondary/25 p-4"
                >
                  <div>
                    <code className="text-xs font-semibold text-indigo-500">
                      {r.key}
                    </code>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {r.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      step="any"
                      min={0}
                      aria-label={r.key}
                      value={draftValues[r.key] ?? ""}
                      onChange={(e) =>
                        setDraftValues((prev) => ({
                          ...prev,
                          [r.key]: e.target.value,
                        }))
                      }
                      className="h-9 text-sm font-semibold"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={!dirty}
                      loading={savingKey === r.key}
                      onClick={() => handleSaveRule(r.key)}
                    >
                      {savingKey !== r.key && <Save className="h-3.5 w-3.5" />}
                      Save
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Platform Transactions Ledger */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">
            All platform transactions ({filtered.length})
          </CardTitle>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter type"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-xl border border-input bg-background px-3 text-xs"
            >
              <option value="all">All types</option>
              {(Object.keys(TX_LABELS) as CreditTxType[]).map((k) => (
                <option key={k} value={k}>
                  {TX_LABELS[k]}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-xl border border-input bg-background px-3 text-xs"
            >
              <option value="all">All statuses</option>
              <option value="released">Released</option>
              <option value="held">Held</option>
              <option value="frozen">Frozen</option>
            </select>
          </div>
        </CardHeader>

        <CardContent>
          {pageRows.length === 0 ? (
            <EmptyState
              icon={<Coins className="h-6 w-6" />}
              title="No matching transactions"
              description="Adjust your type or status filters."
            />
          ) : (
            <div className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border/70 text-xs uppercase tracking-wider text-muted-foreground">
                      <th className="py-3 pr-4">User</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 pl-4 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {pageRows.map((tx) => {
                      const pos = tx.amount > 0;
                      return (
                        <tr
                          key={tx.id}
                          className="transition-colors hover:bg-secondary/30"
                        >
                          <td className="py-3 pr-4 font-medium">
                            {userNames[tx.user_id] || "User"}
                          </td>
                          <td className="py-3 px-4 text-xs text-muted-foreground">
                            {TX_LABELS[tx.type] ?? tx.type}
                          </td>
                          <td className="py-3 px-4">
                            <Badge
                              tone={
                                tx.status === "released"
                                  ? "success"
                                  : tx.status === "frozen"
                                    ? "danger"
                                    : "warning"
                              }
                            >
                              {tx.status}
                            </Badge>
                          </td>
                          <td className="py-3 px-4 text-xs text-muted-foreground whitespace-nowrap">
                            {new Date(tx.created_at).toLocaleDateString()}
                          </td>
                          <td
                            className={cn(
                              "py-3 pl-4 text-right font-semibold tabular-nums",
                              pos ? "text-emerald-500" : "text-rose-500"
                            )}
                          >
                            {pos ? `+${tx.amount}` : tx.amount}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-border/60 pt-4">
                  <p className="text-xs text-muted-foreground">
                    Page {safePage} of {totalPages}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={safePage >= totalPages}
                      onClick={() =>
                        setPage((p) => Math.min(totalPages, p + 1))
                      }
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </PageMotion>
  );
}
