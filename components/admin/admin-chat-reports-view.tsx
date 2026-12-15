"use client";

import * as React from "react";
import { CheckCircle2, Flag, ShieldCheck, XCircle } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { timeAgo } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageMotion } from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";

interface SnapshotMessage {
  id: string;
  sender_id: string;
  sender_name: string | null;
  body: string;
  created_at: string;
}

interface DmReportRow {
  id: string;
  thread_id: string;
  reporter_id: string;
  reason: string;
  snapshot_messages: SnapshotMessage[];
  status: string;
  admin_note: string | null;
  created_at: string;
}

export function AdminChatReportsView({
  initialReports,
  userNames,
}: {
  initialReports: DmReportRow[];
  userNames: Record<string, string>;
}) {
  const [reports, setReports] = React.useState(initialReports);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const handleResolve = async (
    reportId: string,
    status: "reviewed" | "dismissed"
  ) => {
    const note = window.prompt("Admin moderation note:") ?? "";
    setBusyId(reportId + status);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_resolve_dm_report", {
        p_report_id: reportId,
        p_status: status,
        p_note: note,
      });
      if (error) throw error;
      setReports((prev) =>
        prev.map((r) =>
          r.id === reportId ? { ...r, status, admin_note: note } : r
        )
      );
      toast.success(`Chat report marked ${status}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update report.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <PageMotion className="space-y-6">
      <div className="flex items-center gap-2 rounded-xl border border-border/70 bg-muted/20 px-3.5 py-2.5 text-xs text-muted-foreground">
        <ShieldCheck className="h-4 w-4 shrink-0 text-indigo-400" />
        <span>
          Privacy-scoped view: only threads explicitly reported by a participant are visible to admins, with up to 20 attached evidence messages.
        </span>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Flag className="h-4 w-4 text-amber-400" />
            Reported Conversations ({reports.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {reports.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-5 w-5" />}
              title="No chat reports"
              description="Reported learner–contributor threads will appear here."
            />
          ) : (
            reports.map((r) => (
              <div
                key={r.id}
                className="rounded-2xl border border-border/70 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">
                      Reported by {userNames[r.reporter_id] ?? "User"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {timeAgo(r.created_at)} · Thread {r.thread_id.slice(0, 8)}
                    </p>
                  </div>
                  <Badge
                    tone={
                      r.status === "open"
                        ? "warning"
                        : r.status === "reviewed"
                          ? "success"
                          : "outline"
                    }
                    className="capitalize"
                  >
                    {r.status}
                  </Badge>
                </div>

                <p className="text-xs text-foreground">Reason: {r.reason}</p>

                {Array.isArray(r.snapshot_messages) &&
                  r.snapshot_messages.length > 0 && (
                    <div className="max-h-56 overflow-y-auto rounded-xl border border-border/60 bg-background/50 p-3 space-y-2">
                      {r.snapshot_messages.map((m) => (
                        <div key={m.id} className="text-xs">
                          <span className="font-semibold text-indigo-400">
                            {m.sender_name || userNames[m.sender_id] || "User"}:
                          </span>{" "}
                          <span className="text-foreground/90">{m.body}</span>
                        </div>
                      ))}
                    </div>
                  )}

                {r.status === "open" && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      loading={busyId === r.id + "reviewed"}
                      onClick={() => void handleResolve(r.id, "reviewed")}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark reviewed
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      loading={busyId === r.id + "dismissed"}
                      onClick={() => void handleResolve(r.id, "dismissed")}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Dismiss
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </PageMotion>
  );
}
