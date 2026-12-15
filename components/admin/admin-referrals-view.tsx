"use client";

import * as React from "react";
import { Gift, XCircle } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { timeAgo } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageMotion } from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";

interface ReferralAdminRow {
  id: string;
  referrer_id: string;
  referee_id: string;
  code_used: string;
  status: string;
  rewarded_at: string | null;
  admin_note: string | null;
  created_at: string;
}

export function AdminReferralsView({
  initialReferrals,
  userNames,
}: {
  initialReferrals: ReferralAdminRow[];
  userNames: Record<string, string>;
}) {
  const [referrals, setReferrals] = React.useState(initialReferrals);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const handleReject = async (id: string) => {
    const note = window.prompt("Reason for rejecting this referral:") ?? "";
    setBusyId(id);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("admin_reject_referral", {
        p_referral_id: id,
        p_note: note,
      });
      if (error) throw error;
      setReferrals((prev) =>
        prev.map((r) =>
          r.id === id ? { ...r, status: "rejected", admin_note: note } : r
        )
      );
      toast.success("Referral rejected.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not reject referral.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <PageMotion className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Gift className="h-4 w-4 text-indigo-400" />
            All Referrals ({referrals.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {referrals.length === 0 ? (
            <EmptyState
              icon={<Gift className="h-5 w-5" />}
              title="No referrals recorded yet"
              description="User referral claims will appear here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border/60 text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">Referrer</th>
                    <th className="py-2 pr-3">Referee</th>
                    <th className="py-2 pr-3">Code</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {referrals.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 pr-3 font-medium">
                        {userNames[r.referrer_id] ?? "User"}
                      </td>
                      <td className="py-2.5 pr-3">
                        {userNames[r.referee_id] ?? "User"}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">{r.code_used}</td>
                      <td className="py-2.5 pr-3">
                        <Badge
                          tone={
                            r.status === "rewarded"
                              ? "success"
                              : r.status === "rejected"
                                ? "danger"
                                : "outline"
                          }
                          className="capitalize"
                        >
                          {r.status}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-3 text-muted-foreground">
                        {timeAgo(r.created_at)}
                      </td>
                      <td className="py-2.5">
                        {["pending", "qualified"].includes(r.status) ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            loading={busyId === r.id}
                            onClick={() => void handleReject(r.id)}
                          >
                            <XCircle className="h-3.5 w-3.5 text-rose-400" />
                            Reject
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
          )}
        </CardContent>
      </Card>
    </PageMotion>
  );
}
