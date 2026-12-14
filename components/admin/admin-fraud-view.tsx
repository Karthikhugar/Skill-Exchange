"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { FraudFlag, FraudFlagStatus, FraudFlagType } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageMotion } from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";

const FLAG_TYPE_LABELS: Record<FraudFlagType, string> = {
  suspicious_rating_pair: "Mutual 5-Star Ring",
  rapid_rater: "Rapid Rating Burst",
  concentrated_rater: "Concentrated Raters",
};

function formatEvidence(
  type: FraudFlagType,
  details: Record<string, unknown>,
  userNames: Record<string, string>
): string[] {
  if (type === "suspicious_rating_pair") {
    const partnerId = String(details.partner_id ?? "");
    const partner = userNames[partnerId] || partnerId.slice(0, 8);
    return [
      `Partner account: ${partner}`,
      `Mutual 5-star ratings: ${details.mutual_total ?? 0} (A→B: ${details.a_to_b_fives ?? 0}, B→A: ${details.b_to_a_fives ?? 0})`,
    ];
  }
  if (type === "rapid_rater") {
    return [
      `Peak burst: ${details.max_ratings_in_10m ?? 0} ratings within 10 minutes`,
      details.first_burst_at
        ? `Detected at: ${new Date(String(details.first_burst_at)).toLocaleString()}`
        : "",
    ].filter(Boolean);
  }
  return [
    `Total ratings: ${details.total_ratings ?? 0} across ${details.distinct_raters ?? 0} distinct raters`,
    `Top 2 raters account for ${details.top2_pct ?? 0}% (${details.top2_ratings ?? 0} ratings)`,
  ];
}

type ConfirmAction =
  | { kind: "dismiss"; flag: FraudFlag }
  | { kind: "actioned"; flag: FraudFlag }
  | { kind: "freeze"; flag: FraudFlag };

export function AdminFraudView({
  initialFlags,
  userNames,
  heldCreditsByUser,
}: {
  initialFlags: FraudFlag[];
  userNames: Record<string, string>;
  heldCreditsByUser: Record<string, number>;
}) {
  const router = useRouter();
  const [flags, setFlags] = React.useState(initialFlags);
  const [heldMap, setHeldMap] = React.useState(heldCreditsByUser);
  const [statusFilter, setStatusFilter] = React.useState<string>("open");
  const [typeFilter, setTypeFilter] = React.useState<string>("all");
  const [scanning, setScanning] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [confirmAction, setConfirmAction] =
    React.useState<ConfirmAction | null>(null);

  const filtered = React.useMemo(() => {
    return flags.filter((f) => {
      if (statusFilter !== "all" && f.status !== statusFilter) return false;
      if (typeFilter !== "all" && f.type !== typeFilter) return false;
      return true;
    });
  }, [flags, statusFilter, typeFilter]);

  const openCount = flags.filter((f) => f.status === "open").length;
  const actionedCount = flags.filter((f) => f.status === "actioned").length;

  const handleRunScan = async () => {
    setScanning(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("scan_fraud");
      if (error) throw error;

      const { data: freshFlags } = await supabase
        .from("fraud_flags")
        .select("*")
        .order("created_at", { ascending: false });

      if (freshFlags) setFlags(freshFlags as FraudFlag[]);
      const inserted = Number(data?.inserted ?? 0);
      toast.success(
        inserted > 0
          ? `Fraud scan complete: ${inserted} new flag${inserted === 1 ? "" : "s"} created.`
          : "Fraud scan complete: no new anomalies detected."
      );
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not run fraud scan."
      );
    } finally {
      setScanning(false);
    }
  };

  const handleConfirm = async () => {
    if (!confirmAction) return;
    setBusy(true);
    try {
      const supabase = createClient();
      if (confirmAction.kind === "dismiss" || confirmAction.kind === "actioned") {
        const nextStatus: FraudFlagStatus =
          confirmAction.kind === "dismiss" ? "dismissed" : "actioned";
        const { error } = await supabase.rpc("resolve_fraud_flag", {
          p_flag_id: confirmAction.flag.id,
          p_status: nextStatus,
        });
        if (error) throw error;
        setFlags((prev) =>
          prev.map((f) =>
            f.id === confirmAction.flag.id
              ? { ...f, status: nextStatus, resolved_at: new Date().toISOString() }
              : f
          )
        );
        toast.success(
          nextStatus === "actioned"
            ? "Flag marked actioned. User ratings are now excluded from video_stats."
            : "Flag dismissed."
        );
      } else if (confirmAction.kind === "freeze") {
        const uid = confirmAction.flag.user_id;
        const { data, error } = await supabase.rpc("freeze_held_credits", {
          p_user_id: uid,
        });
        if (error) throw error;
        const frozenAmt = Number(data?.frozen_amount ?? 0);
        setHeldMap((prev) => ({ ...prev, [uid]: 0 }));
        toast.success(
          frozenAmt > 0
            ? `Frozen ${frozenAmt} held credits for ${userNames[uid] || "user"}.`
            : "No held credits found to freeze for this user."
        );
      }
      setConfirmAction(null);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageMotion className="space-y-6">
      {/* Header & Summary */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold">Fraud Detection &amp; Integrity</h2>
          <p className="text-xs text-muted-foreground">
            Detects mutual 5-star rating rings, rapid bursts (&gt;10 in 10m), and
            concentrated rater patterns. Actioned accounts are automatically
            excluded from video credibility stats.
          </p>
        </div>
        <Button onClick={handleRunScan} loading={scanning}>
          {!scanning && <RefreshCw className="h-4 w-4" />}
          Run scan
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Open flags</p>
            <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
              {openCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Actioned flags</p>
            <p className="mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">
              {actionedCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Total recorded</p>
            <p className="mt-1 text-2xl font-bold">{flags.length}</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters & Flag Queue */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">
            Fraud flags ({filtered.length})
          </CardTitle>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter flags by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-xl border border-input bg-background px-3 text-xs"
            >
              <option value="all">All statuses</option>
              <option value="open">Open</option>
              <option value="actioned">Actioned</option>
              <option value="dismissed">Dismissed</option>
            </select>
            <select
              aria-label="Filter flags by type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="h-9 rounded-xl border border-input bg-background px-3 text-xs"
            >
              <option value="all">All types</option>
              <option value="suspicious_rating_pair">Mutual 5-Star Ring</option>
              <option value="rapid_rater">Rapid Rating Burst</option>
              <option value="concentrated_rater">Concentrated Raters</option>
            </select>
          </div>
        </CardHeader>

        <CardContent>
          {filtered.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck className="h-6 w-6" />}
              title="No matching fraud flags"
              description="Click 'Run scan' to check recent rating activity against integrity rules."
            />
          ) : (
            <div className="space-y-3">
              {filtered.map((flag) => {
                const userName = userNames[flag.user_id] || "User";
                const heldAmount = heldMap[flag.user_id] ?? 0;
                const evidence = formatEvidence(
                  flag.type,
                  flag.details,
                  userNames
                );

                return (
                  <div
                    key={flag.id}
                    className="flex flex-col gap-4 rounded-xl border border-border bg-secondary/20 p-4 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="brand">
                          <ShieldAlert className="h-3 w-3" />
                          {FLAG_TYPE_LABELS[flag.type] ?? flag.type}
                        </Badge>
                        <Badge
                          tone={
                            flag.status === "open"
                              ? "warning"
                              : flag.status === "actioned"
                                ? "danger"
                                : "outline"
                          }
                        >
                          {flag.status}
                        </Badge>
                        <span className="text-sm font-semibold text-foreground">
                          {userName}
                        </span>
                        {heldAmount > 0 && (
                          <Badge tone="warning">
                            {heldAmount} held credits
                          </Badge>
                        )}
                      </div>

                      <ul className="space-y-0.5 text-xs text-muted-foreground">
                        {evidence.map((line, i) => (
                          <li key={i}>• {line}</li>
                        ))}
                      </ul>
                      <p className="text-[11px] text-muted-foreground">
                        Flagged {new Date(flag.created_at).toLocaleString()}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {flag.status !== "dismissed" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setConfirmAction({ kind: "dismiss", flag })
                          }
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Dismiss
                        </Button>
                      )}
                      {flag.status !== "actioned" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            setConfirmAction({ kind: "actioned", flag })
                          }
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Mark actioned
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={heldAmount <= 0}
                        onClick={() =>
                          setConfirmAction({ kind: "freeze", flag })
                        }
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Freeze held ({heldAmount})
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Confirmation Dialog */}
      <Dialog
        open={Boolean(confirmAction)}
        onOpenChange={(o) => !o && !busy && setConfirmAction(null)}
      >
        <DialogContent>
          <DialogTitle>
            {confirmAction?.kind === "dismiss"
              ? "Dismiss this fraud flag?"
              : confirmAction?.kind === "actioned"
                ? "Mark flag as actioned?"
                : "Freeze held credits?"}
          </DialogTitle>
          <DialogDescription>
            {confirmAction?.kind === "dismiss"
              ? "Dismissing closes this alert with no penalty to the user."
              : confirmAction?.kind === "actioned"
                ? `Marking this flag actioned immediately excludes all ratings from ${userNames[confirmAction.flag.user_id] || "this user"} out of video_stats credibility calculations.`
                : `This will change all currently held credits (${heldMap[confirmAction?.flag.user_id ?? ""] ?? 0}) for ${userNames[confirmAction?.flag.user_id ?? ""] || "this user"} to 'frozen', preventing automatic release.`}
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setConfirmAction(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={
                confirmAction?.kind === "dismiss" ? "primary" : "danger"
              }
              loading={busy}
              onClick={handleConfirm}
            >
              Confirm
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </PageMotion>
  );
}
