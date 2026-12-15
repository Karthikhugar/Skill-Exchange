"use client";

import * as React from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Coins,
  CreditCard,
  Hourglass,
  Info,
  Loader2,
  Plus,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type {
  CreditRule,
  CreditSummary,
  CreditTransaction,
  CreditTxStatus,
  CreditTxType,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  CountUpNumber,
  PageMotion,
  StaggerCard,
  StaggerGrid,
} from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";
import { useT } from "@/components/providers/i18n-provider";

const TX_TYPE_LABELS: Record<CreditTxType, string> = {
  test_reward: "Skill Test Reward",
  upload_reward: "Upload Reward",
  unlock_spend: "Lesson Unlock",
  uploader_earning: "Teaching Earning",
  purchase: "Credit Pack Purchase",
  escrow_hold: "Escrow Hold",
  escrow_refund: "Escrow Refund",
  bounty_payout: "Doubt Bounty Payout",
  session_payout: "1:1 Session Payout",
  chat_payout: "Chat Pass Payout",
  referral_reward: "Referral Reward",
};

const PACKS = [
  {
    credits: 50,
    price: "₹99",
    tag: "Starter",
    desc: "Unlock 5 lessons immediately",
  },
  {
    credits: 150,
    price: "₹249",
    tag: "Most Popular",
    desc: "Unlock 15 lessons · Best for exams",
  },
  {
    credits: 500,
    price: "₹699",
    tag: "Power Learner",
    desc: "Unlock 50 lessons across all tracks",
  },
] as const;

const PAGE_SIZE = 10;

export function WalletView({
  initialSummary,
  initialTransactions,
  rules,
}: {
  initialSummary: CreditSummary;
  initialTransactions: CreditTransaction[];
  rules: CreditRule[];
}) {
  const prefersReduced = useReducedMotion();
  const { t } = useT();
  const [summary, setSummary] = React.useState(initialSummary);
  const [transactions, setTransactions] =
    React.useState<CreditTransaction[]>(initialTransactions);

  const [typeFilter, setTypeFilter] = React.useState<string>("all");
  const [statusFilter, setStatusFilter] = React.useState<string>("all");
  const [page, setPage] = React.useState(1);

  const [buyOpen, setBuyOpen] = React.useState(false);
  const [selectedPack, setSelectedPack] = React.useState<50 | 150 | 500>(150);
  const [payStage, setPayStage] = React.useState<
    "idle" | "processing" | "success"
  >("idle");

  const ruleMap = React.useMemo(() => {
    const m = new Map<string, number>();
    rules.forEach((r) => m.set(r.key, Number(r.value)));
    return m;
  }, [rules]);

  const filtered = React.useMemo(() => {
    return transactions.filter((tx) => {
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      if (statusFilter !== "all" && tx.status !== statusFilter) return false;
      return true;
    });
  }, [transactions, typeFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const handleDemoPurchase = async () => {
    setPayStage("processing");
    try {
      // Short simulated payment animation so demo checkout feels crisp
      await new Promise((r) => setTimeout(r, 950));
      const supabase = createClient();
      const { error } = await supabase.rpc("buy_credits", {
        p_pack: selectedPack,
      });
      if (error) throw error;

      const [{ data: freshSum }, { data: freshTxs }] = await Promise.all([
        supabase
          .from("user_credit_summary")
          .select("*")
          .eq("user_id", summary.user_id)
          .maybeSingle(),
        supabase
          .from("credit_transactions")
          .select("*")
          .eq("user_id", summary.user_id)
          .order("created_at", { ascending: false }),
      ]);

      if (freshSum) setSummary(freshSum as CreditSummary);
      if (freshTxs) setTransactions(freshTxs as CreditTransaction[]);

      setPayStage("success");
      toast.success(`Added +${selectedPack} demo credits to your wallet!`);
      setTimeout(() => {
        setBuyOpen(false);
        setPayStage("idle");
      }, 1100);
    } catch (err) {
      setPayStage("idle");
      toast.error(
        err instanceof Error ? err.message : "Could not complete purchase."
      );
    }
  };

  return (
    <PageMotion className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-500">
            Credit Economy
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            {t("wallet.title")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("wallet.subtitle")}
          </p>
        </div>
        <Button onClick={() => setBuyOpen(true)}>
          <Plus className="h-4 w-4" />
          {t("wallet.buyCredits")}
        </Button>
      </div>

      {/* Animated Summary Cards */}
      <StaggerGrid className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StaggerCard>
          <Card className="h-full border-primary/30">
            <CardContent className="flex items-start justify-between p-6">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  {t("wallet.available")}
                </p>
                <p className="mt-2 text-3xl font-extrabold tracking-tight text-foreground">
                  <CountUpNumber value={summary.balance} />
                </p>
                <p className="mt-1 text-xs text-indigo-500">
                  Ready to unlock lessons
                </p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl brand-gradient text-white shadow-md">
                <Wallet className="h-5 w-5" />
              </span>
            </CardContent>
          </Card>
        </StaggerCard>

        <StaggerCard>
          <Card className="h-full">
            <CardContent className="flex items-start justify-between p-6">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  {t("wallet.held")}
                </p>
                <p className="mt-2 text-3xl font-bold tracking-tight text-foreground">
                  <CountUpNumber value={summary.held} />
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Unlocks at {ruleMap.get("release_min_count") ?? 5} ratings ≥{" "}
                  {ruleMap.get("release_min_avg") ?? 3.5}★
                </p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500">
                <Hourglass className="h-5 w-5" />
              </span>
            </CardContent>
          </Card>
        </StaggerCard>

        <StaggerCard>
          <Card className="h-full">
            <CardContent className="flex items-start justify-between p-6">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  {t("wallet.totalEarned")}
                </p>
                <p className="mt-2 text-3xl font-bold tracking-tight text-emerald-500">
                  +<CountUpNumber value={summary.total_earned} />
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Tests, uploads &amp; royalties
                </p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-500">
                <TrendingUp className="h-5 w-5" />
              </span>
            </CardContent>
          </Card>
        </StaggerCard>

        <StaggerCard>
          <Card className="h-full">
            <CardContent className="flex items-start justify-between p-6">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  {t("wallet.totalSpent")}
                </p>
                <p className="mt-2 text-3xl font-bold tracking-tight text-foreground">
                  <CountUpNumber value={summary.total_spent} />
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {ruleMap.get("unlock_cost") ?? 10} credits per lesson unlock
                </p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-500">
                <Coins className="h-5 w-5" />
              </span>
            </CardContent>
          </Card>
        </StaggerCard>
      </StaggerGrid>

      {/* How Credits Work */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Info className="h-4 w-4 text-indigo-500" />
            How SkillExchange credits work
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: Award,
                title: `Pass a skill test (+${ruleMap.get("test_pass_reward") ?? 50})`,
                desc: "Awarded once per topic assessment upon passing.",
              },
              {
                icon: Hourglass,
                title: `Lesson approved (+${ruleMap.get("upload_held_reward") ?? 30} held)`,
                desc: `Releases automatically once rated ${ruleMap.get("release_min_count") ?? 5}+ times with avg ≥ ${ruleMap.get("release_min_avg") ?? 3.5}★.`,
              },
              {
                icon: Coins,
                title: `Unlock any lesson (-${ruleMap.get("unlock_cost") ?? 10})`,
                desc: "Permanent access to watch and review anytime.",
              },
              {
                icon: ShieldCheck,
                title: `Teacher royalty (${ruleMap.get("uploader_share_pct") ?? 70}%)`,
                desc: "Contributors automatically earn a share of every credit unlock.",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-border/70 bg-secondary/25 p-4"
                >
                  <Icon className="h-4 w-4 text-indigo-500" />
                  <p className="mt-2 text-sm font-semibold">{item.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Ledger Table */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Transaction ledger</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              Append-only audit trail protected by PostgreSQL security functions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by transaction type"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-xl border border-input bg-background px-3 text-xs"
            >
              <option value="all">All types</option>
              {(Object.keys(TX_TYPE_LABELS) as CreditTxType[]).map((k) => (
                <option key={k} value={k}>
                  {TX_TYPE_LABELS[k]}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by status"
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
          {pageItems.length === 0 ? (
            <EmptyState
              icon={<Coins className="h-6 w-6" />}
              title="No transactions match"
              description="Pass a skill test, upload a lesson, or grab a demo credit pack to see activity here."
              action={
                <Button size="sm" onClick={() => setBuyOpen(true)}>
                  <Plus className="h-4 w-4" />
                  Buy demo credits
                </Button>
              }
            />
          ) : (
            <div className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border/70 text-xs uppercase tracking-wider text-muted-foreground">
                      <th className="py-3 pr-4">Activity</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 pl-4 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {pageItems.map((tx) => {
                      const positive = tx.amount > 0;
                      return (
                        <tr
                          key={tx.id}
                          className="transition-colors hover:bg-secondary/30"
                        >
                          <td className="py-3.5 pr-4">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={cn(
                                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl",
                                  positive
                                    ? "bg-emerald-500/15 text-emerald-500"
                                    : "bg-rose-500/15 text-rose-500"
                                )}
                              >
                                {positive ? (
                                  <ArrowDownLeft className="h-4 w-4" />
                                ) : (
                                  <ArrowUpRight className="h-4 w-4" />
                                )}
                              </span>
                              <span className="font-medium text-foreground">
                                {TX_TYPE_LABELS[tx.type] ?? tx.type}
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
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
                          <td className="py-3.5 px-4 text-xs text-muted-foreground whitespace-nowrap">
                            {new Date(tx.created_at).toLocaleDateString(
                              undefined,
                              {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                              }
                            )}
                          </td>
                          <td
                            className={cn(
                              "py-3.5 pl-4 text-right font-semibold tabular-nums",
                              positive
                                ? "text-emerald-500"
                                : "text-rose-500"
                            )}
                          >
                            {positive ? `+${tx.amount}` : tx.amount}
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

      {/* Buy Credits Demo Modal */}
      <Dialog
        open={buyOpen}
        onOpenChange={(o) => {
          if (payStage !== "processing") {
            setBuyOpen(o);
            setPayStage("idle");
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <div className="flex items-center gap-2">
            <DialogTitle>Buy skill credits</DialogTitle>
            <Badge tone="warning">Demo Checkout</Badge>
          </div>
          <DialogDescription>
            Simulated payment for testing — no real money is charged. Credits
            are added immediately as released funds.
          </DialogDescription>

          {payStage === "processing" ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Loader2 className="h-10 w-10 animate-spin text-indigo-500" />
              <p className="mt-4 text-sm font-semibold">
                Processing simulated payment...
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Crediting +{selectedPack} credits to your wallet
              </p>
            </div>
          ) : payStage === "success" ? (
            <motion.div
              initial={prefersReduced ? false : { scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="flex flex-col items-center justify-center py-12 text-center"
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500 text-white shadow-lg shadow-emerald-500/30">
                <CheckCircle2 className="h-8 w-8" />
              </span>
              <p className="mt-4 text-lg font-bold">
                +{selectedPack} credits added!
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Demo checkout complete.
              </p>
            </motion.div>
          ) : (
            <div className="mt-4 space-y-4">
              <div className="space-y-2.5" role="radiogroup">
                {PACKS.map((pk) => {
                  const active = selectedPack === pk.credits;
                  return (
                    <button
                      key={pk.credits}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setSelectedPack(pk.credits)}
                      className={cn(
                        "flex w-full items-center justify-between rounded-2xl border p-4 text-left transition-all cursor-pointer",
                        active
                          ? "border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/40"
                          : "border-border bg-secondary/25 hover:border-indigo-500/40"
                      )}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-base font-bold">
                            {pk.credits} Credits
                          </span>
                          <Badge tone={active ? "brand" : "outline"}>
                            {pk.tag}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {pk.desc}
                        </p>
                      </div>
                      <span className="text-lg font-extrabold text-foreground">
                        {pk.price}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between rounded-xl bg-secondary/50 px-3.5 py-2.5 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Info className="h-3.5 w-3.5 text-primary" />
                  Demo test transaction · instant release
                </span>
                <span className="font-semibold text-foreground">
                  New balance: {summary.balance + selectedPack}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setBuyOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="button" onClick={handleDemoPurchase}>
                  <CreditCard className="h-4 w-4" />
                  Confirm demo purchase
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </PageMotion>
  );
}
