"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, Flag, HelpCircle, RotateCcw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { timeAgo } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageMotion } from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";

interface ReportRow {
  id: string;
  doubt_id: string;
  answer_id: string | null;
  reporter_id: string;
  reason: string;
  status: string;
  admin_note: string | null;
  created_at: string;
}

interface DoubtRow {
  id: string;
  asker_id: string;
  title: string;
  bounty: number;
  status: string;
  expires_at: string;
  created_at: string;
}

interface AnswerRow {
  id: string;
  doubt_id: string;
  author_id: string;
  body: string;
  votes_count: number;
}

export function AdminDoubtsView({
  initialReports,
  initialDoubts,
  answers,
  userNames,
}: {
  initialReports: ReportRow[];
  initialDoubts: DoubtRow[];
  answers: AnswerRow[];
  userNames: Record<string, string>;
}) {
  const [reports, setReports] = React.useState(initialReports);
  const [doubts, setDoubts] = React.useState(initialDoubts);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const doubtMap = React.useMemo(() => {
    const m = new Map<string, DoubtRow>();
    doubts.forEach((d) => m.set(d.id, d));
    return m;
  }, [doubts]);

  const handleAction = async (
    doubtId: string,
    action: "refund" | "accept_answer" | "dismiss_reports",
    answerId?: string
  ) => {
    const note = window.prompt("Optional admin note:") ?? "";
    setBusyId(doubtId + action);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_resolve_doubt", {
        p_doubt_id: doubtId,
        p_action: action,
        p_answer_id: answerId ?? null,
        p_note: note,
      });
      if (error) throw error;
      toast.success(`Doubt action "${action}" completed.`);
      setReports((prev) =>
        prev.map((r) =>
          r.doubt_id === doubtId && r.status === "open"
            ? {
                ...r,
                status: action === "dismiss_reports" ? "dismissed" : "resolved",
                admin_note: note,
              }
            : r
        )
      );
      if (action === "refund") {
        setDoubts((prev) =>
          prev.map((d) => (d.id === doubtId ? { ...d, status: "cancelled" } : d))
        );
      } else if (action === "accept_answer") {
        setDoubts((prev) =>
          prev.map((d) => (d.id === doubtId ? { ...d, status: "resolved" } : d))
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  };

  const openReports = reports.filter((r) => r.status === "open");

  return (
    <PageMotion className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Flag className="h-4 w-4 text-amber-400" />
            Open Doubt Reports ({openReports.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {openReports.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-5 w-5" />}
              title="No open doubt reports"
              description="All reported doubts and answers have been handled."
            />
          ) : (
            openReports.map((r) => {
              const d = doubtMap.get(r.doubt_id);
              const dAnswers = answers.filter((a) => a.doubt_id === r.doubt_id);
              return (
                <div
                  key={r.id}
                  className="rounded-xl border border-border/70 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <Link
                        href={`/doubts/${r.doubt_id}`}
                        className="text-sm font-semibold text-indigo-400 hover:underline"
                      >
                        {d?.title ?? r.doubt_id}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        Reported by {userNames[r.reporter_id] ?? "User"} ·{" "}
                        {timeAgo(r.created_at)}
                      </p>
                    </div>
                    {d && (
                      <Badge tone="brand">
                        {d.bounty} cr · {d.status}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-foreground/90">Reason: {r.reason}</p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {d && ["open", "answered"].includes(d.status) && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          loading={busyId === r.doubt_id + "refund"}
                          onClick={() => void handleAction(r.doubt_id, "refund")}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Refund asker
                        </Button>
                        {dAnswers.length > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            loading={busyId === r.doubt_id + "accept_answer"}
                            onClick={() =>
                              void handleAction(
                                r.doubt_id,
                                "accept_answer",
                                dAnswers[0].id
                              )
                            }
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Award top answer ({userNames[dAnswers[0].author_id] ?? "Contributor"})
                          </Button>
                        )}
                      </>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      loading={busyId === r.doubt_id + "dismiss_reports"}
                      onClick={() =>
                        void handleAction(r.doubt_id, "dismiss_reports")
                      }
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Dismiss report
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <HelpCircle className="h-4 w-4 text-indigo-400" />
            Recent Doubts ({doubts.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border/60 text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3">Title</th>
                  <th className="py-2 pr-3">Asker</th>
                  <th className="py-2 pr-3">Bounty</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {doubts.slice(0, 25).map((d) => (
                  <tr key={d.id}>
                    <td className="py-2.5 pr-3 font-medium">
                      <Link href={`/doubts/${d.id}`} className="hover:text-indigo-400">
                        {d.title}
                      </Link>
                    </td>
                    <td className="py-2.5 pr-3 text-muted-foreground">
                      {userNames[d.asker_id] ?? "Learner"}
                    </td>
                    <td className="py-2.5 pr-3 font-semibold">{d.bounty} cr</td>
                    <td className="py-2.5 pr-3 capitalize">{d.status}</td>
                    <td className="py-2.5">
                      {["open", "answered"].includes(d.status) ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          loading={busyId === d.id + "refund"}
                          onClick={() => void handleAction(d.id, "refund")}
                        >
                          Refund
                        </Button>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </PageMotion>
  );
}
