"use client";

import * as React from "react";
import {
  Check,
  Coins,
  Copy,
  Gift,
  Share2,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { timeAgo } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ProgressBar } from "@/components/ui/popover";
import { PageMotion } from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";
import { useT } from "@/components/providers/i18n-provider";

interface ReferralRow {
  id: string;
  referee_name: string;
  referee_onboarded: boolean;
  status: "pending" | "qualified" | "rewarded" | "rejected";
  rewarded_at: string | null;
  created_at: string;
}

export function ReferralsView({
  code,
  shareLink,
  rewardAmount,
  monthlyCap,
  rewardedThisMonth,
  referrals,
}: {
  code: string;
  shareLink: string;
  rewardAmount: number;
  monthlyCap: number;
  rewardedThisMonth: number;
  referrals: ReferralRow[];
}) {
  const { t } = useT();
  const [copiedCode, setCopiedCode] = React.useState(false);
  const [copiedLink, setCopiedLink] = React.useState(false);

  const rewardedTotal = referrals.filter((r) => r.status === "rewarded").length;
  const totalCreditsEarned = rewardedTotal * rewardAmount;
  const capPct = Math.min(100, Math.round((rewardedThisMonth / Math.max(1, monthlyCap)) * 100));

  const copyText = async (text: string, which: "code" | "link") => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === "code") {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2000);
      } else {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
      }
      toast.success(which === "code" ? "Referral code copied!" : "Invite link copied!");
    } catch {
      toast.error("Could not copy to clipboard.");
    }
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(
    `Join me on SkillExchange for peer-verified VTU, CBSE, and degree lessons! Sign up with my referral code ${code} and we both earn +${rewardAmount} credits after your first lesson: ${shareLink}`
  )}`;

  return (
    <PageMotion className="mx-auto max-w-4xl space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
          Invite &amp; Earn
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
          {t("nav.referrals")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Share your invite link. When your friend completes onboarding and watches or unlocks their first lesson, you both earn{" "}
          <span className="font-semibold text-foreground">+{rewardAmount} credits</span>.
        </p>
      </div>

      {/* Share Card */}
      <Card className="border-indigo-500/30">
        <CardContent className="space-y-4 p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Your personal referral code</p>
              <p className="mt-1 font-mono text-3xl font-bold tracking-widest text-indigo-400">
                {code || "--------"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void copyText(code, "code")}
              >
                {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                Copy code
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void copyText(shareLink, "link")}
              >
                {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                Copy invite link
              </Button>
              <Button type="button" variant="outline" size="sm" asChild>
                <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                  <Share2 className="h-3.5 w-3.5" />
                  WhatsApp
                </a>
              </Button>
            </div>
          </div>

          <div className="rounded-xl border border-border/70 bg-muted/30 px-3.5 py-2 font-mono text-xs text-muted-foreground truncate">
            {shareLink}
          </div>
        </CardContent>
      </Card>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Invited</p>
            <p className="mt-1 text-2xl font-bold">{referrals.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Rewarded</p>
            <p className="mt-1 text-2xl font-bold text-emerald-400">{rewardedTotal}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Credits earned</p>
            <p className="mt-1 flex items-center gap-1 text-2xl font-bold text-indigo-400">
              <Coins className="h-5 w-5" />
              {totalCreditsEarned}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Monthly cap</span>
              <span className="font-semibold">
                {rewardedThisMonth}/{monthlyCap}
              </span>
            </div>
            <ProgressBar value={capPct} />
          </CardContent>
        </Card>
      </div>

      {/* Referred Friends List */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="h-4 w-4 text-indigo-400" />
            Referred Friends ({referrals.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {referrals.length === 0 ? (
            <EmptyState
              icon={<Gift className="h-6 w-6" />}
              title="No referrals yet"
              description="Share your invite link on WhatsApp or with classmates to start earning credits."
              action={
                <Button size="sm" onClick={() => void copyText(shareLink, "link")}>
                  <UserPlus className="h-4 w-4" />
                  Copy invite link
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-border/50">
              {referrals.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                >
                  <div>
                    <p className="font-semibold">{r.referee_name}</p>
                    <p className="text-xs text-muted-foreground">
                      Joined {timeAgo(r.created_at)} ·{" "}
                      {r.status === "rewarded"
                        ? `+${rewardAmount} credits paid to both`
                        : r.referee_onboarded
                          ? "Onboarded — awaiting first lesson"
                          : "Awaiting onboarding & first lesson"}
                    </p>
                  </div>
                  <Badge
                    tone={
                      r.status === "rewarded"
                        ? "success"
                        : r.status === "rejected"
                          ? "danger"
                          : r.status === "qualified"
                            ? "brand"
                            : "warning"
                    }
                    className="capitalize"
                  >
                    {r.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </PageMotion>
  );
}
