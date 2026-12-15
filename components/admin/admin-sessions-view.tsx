"use client";

import * as React from "react";
import { AlertTriangle, Calendar, CheckCircle2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageMotion } from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";

interface AdminBooking {
  id: string;
  learner_name: string;
  contributor_name: string;
  start_at: string;
  price_credits: number;
  status: string;
  dispute_reason: string | null;
  rating: number | null;
}

export function AdminSessionsView({
  initialBookings,
}: {
  initialBookings: AdminBooking[];
}) {
  const [bookings, setBookings] = React.useState(initialBookings);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const disputes = bookings.filter((b) => b.status === "disputed");

  const handleResolve = async (
    bookingId: string,
    decision: "refund_learner" | "pay_contributor"
  ) => {
    const note = window.prompt("Admin resolution note:") ?? "";
    setBusyId(bookingId + decision);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_resolve_session_dispute", {
        p_booking_id: bookingId,
        p_decision: decision,
        p_note: note,
      });
      if (error) throw error;
      setBookings((prev) =>
        prev.map((b) =>
          b.id === bookingId
            ? {
                ...b,
                status: decision === "refund_learner" ? "cancelled" : "completed",
              }
            : b
        )
      );
      toast.success(
        decision === "refund_learner"
          ? "Refunded learner in full."
          : "Released payout to contributor."
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Resolution failed.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <PageMotion className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            Disputed Sessions ({disputes.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {disputes.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-5 w-5" />}
              title="No active session disputes"
              description="All 1:1 sessions are running smoothly."
            />
          ) : (
            disputes.map((b) => (
              <div
                key={b.id}
                className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">
                    {b.learner_name} ↔ {b.contributor_name}
                  </p>
                  <Badge tone="warning">{b.price_credits} cr in escrow</Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  Scheduled: {new Date(b.start_at).toLocaleString("en-IN")}
                </p>
                <p className="text-xs text-foreground">
                  Dispute reason: {b.dispute_reason || "—"}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    loading={busyId === b.id + "refund_learner"}
                    onClick={() => void handleResolve(b.id, "refund_learner")}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Refund learner
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    loading={busyId === b.id + "pay_contributor"}
                    onClick={() => void handleResolve(b.id, "pay_contributor")}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Pay contributor
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Calendar className="h-4 w-4 text-indigo-400" />
            All Bookings ({bookings.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border/60 text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3">Learner</th>
                  <th className="py-2 pr-3">Mentor</th>
                  <th className="py-2 pr-3">Scheduled</th>
                  <th className="py-2 pr-3">Price</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {bookings.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2.5 pr-3 font-medium">{b.learner_name}</td>
                    <td className="py-2.5 pr-3">{b.contributor_name}</td>
                    <td className="py-2.5 pr-3 text-muted-foreground">
                      {new Date(b.start_at).toLocaleString("en-IN")}
                    </td>
                    <td className="py-2.5 pr-3 font-semibold">{b.price_credits} cr</td>
                    <td className="py-2.5 capitalize">{b.status}</td>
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
