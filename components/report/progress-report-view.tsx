"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Download,
  FileBarChart2,
  Flame,
  HelpCircle,
  Link2,
  Share2,
  Star,
  Trash2,
  TrendingUp,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageMotion } from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";

const ReportPerformanceChart = dynamic(
  () => import("./report-chart").then((m) => m.ReportPerformanceChart),
  {
    ssr: false,
    loading: () => <Skeleton className="h-64 w-full rounded-xl" />,
  }
);

export interface ProgressReportData {
  period: "30d" | "90d" | "all";
  generated_at: string;
  profile: {
    display_name: string;
    role: string;
    education_level: string | null;
    language_pref: string | null;
    member_since: string;
  };
  learner: {
    topics: { name: string; subject_code: string | null; unlocked_lessons: number }[];
    lessons_unlocked: number;
    lessons_watched: number;
    watch_minutes: number;
    ratings_given: number;
    credits_earned: number;
    credits_spent: number;
    current_balance: number;
    sessions_attended: number;
    doubts_asked: number;
    doubts_answered: number;
    test_attempts: {
      test_title: string;
      category_name: string;
      mcq_score: number;
      explanation_score: number | null;
      total: number;
      passed: boolean;
      status: string;
      created_at: string;
    }[];
    category_performance: { topic: string; avg_score: number; attempts: number }[];
    strengths: { topic: string; avg_score: number; attempts: number }[];
    weak_topics: { topic: string; avg_score: number; attempts: number }[];
    gamification: {
      xp: number;
      level: number;
      current_streak: number;
      longest_streak: number;
      badges_count: number;
      certificates_count: number;
    };
  };
  contributor: {
    uploads_total: number;
    uploads_approved: number;
    uploads_pending: number;
    avg_rating: number;
    total_ratings: number;
    earnings_credits: number;
    sessions_taught: number;
  } | null;
}

export interface ShareTokenRow {
  id: string;
  token: string;
  period: string;
  name_mode: string;
  expires_at: string;
  revoked: boolean;
  created_at: string;
}

export function ProgressReportView({
  report,
  siteUrl,
  initialShareTokens = [],
  readOnly = false,
}: {
  report: ProgressReportData;
  siteUrl?: string;
  initialShareTokens?: ShareTokenRow[];
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [tokens, setTokens] = React.useState(initialShareTokens);
  const [shareOpen, setShareOpen] = React.useState(false);
  const [shareExpiry, setShareExpiry] = React.useState<7 | 30>(7);
  const [nameMode, setNameMode] = React.useState<"first_name" | "hidden" | "full">("first_name");
  const [creatingShare, setCreatingShare] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);

  const l = report.learner;
  const g = l.gamification;
  const c = report.contributor;

  const handlePeriodChange = (p: "30d" | "90d" | "all") => {
    router.push(`/report?period=${p}`);
  };

  const handleCreateShare = async () => {
    setCreatingShare(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("create_report_share_link", {
        p_period: report.period,
        p_expiry_days: shareExpiry,
        p_name_mode: nameMode,
      });
      if (error) throw error;
      const newRow: ShareTokenRow = {
        id: data.id,
        token: data.token,
        period: data.period,
        name_mode: data.name_mode,
        expires_at: data.expires_at,
        revoked: false,
        created_at: new Date().toISOString(),
      };
      setTokens((prev) => [newRow, ...prev]);
      const fullUrl = `${siteUrl || ""}/report/share/${newRow.token}`;
      await navigator.clipboard.writeText(fullUrl).catch(() => {});
      toast.success("Read-only parent/teacher link created & copied!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create link.");
    } finally {
      setCreatingShare(false);
    }
  };

  const handleRevoke = async (id: string) => {
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("revoke_report_share_link", {
        p_token_id: id,
      });
      if (error) throw error;
      setTokens((prev) =>
        prev.map((t) => (t.id === id ? { ...t, revoked: true } : t))
      );
      toast.success("Share link revoked immediately.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Revoke failed.");
    }
  };

  const copyShareUrl = async (tok: ShareTokenRow) => {
    const url = `${siteUrl || ""}/report/share/${tok.token}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(tok.id);
    setTimeout(() => setCopiedId(null), 2000);
    toast.success("Share link copied!");
  };

  return (
    <PageMotion className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
            {readOnly ? "Shared Read-Only Report" : "Learning Analytics"}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            {report.profile.display_name} — Progress Report
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Track: {report.profile.education_level || "General"} · Language:{" "}
            {report.profile.language_pref || "English"} · Role:{" "}
            <span className="capitalize">{report.profile.role}</span>
          </p>
        </div>

        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl border border-border p-1 text-xs">
              {(["30d", "90d", "all"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => handlePeriodChange(p)}
                  className={cn(
                    "rounded-lg px-2.5 py-1 font-medium cursor-pointer",
                    report.period === p
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {p === "30d" ? "30 days" : p === "90d" ? "90 days" : "All time"}
                </button>
              ))}
            </div>
            <Button type="button" size="sm" variant="outline" asChild>
              <a href={`/api/report/pdf?period=${report.period}`}>
                <Download className="h-3.5 w-3.5" />
                Download PDF
              </a>
            </Button>
            <Button type="button" size="sm" onClick={() => setShareOpen(true)}>
              <Share2 className="h-3.5 w-3.5" />
              Share link
            </Button>
          </div>
        )}
      </div>

      {/* Learner KPI Grid */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              <BookOpen className="h-3.5 w-3.5 text-indigo-400" />
              Lessons Watched
            </p>
            <p className="mt-1.5 text-2xl font-bold">{l.lessons_watched}</p>
            <p className="text-[11px] text-muted-foreground">
              {l.lessons_unlocked} unlocked · {l.watch_minutes} min
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              <Flame className="h-3.5 w-3.5 text-amber-400" />
              Level &amp; Streak
            </p>
            <p className="mt-1.5 text-2xl font-bold">Lv {g.level}</p>
            <p className="text-[11px] text-muted-foreground">
              {g.xp} XP · {g.current_streak}d streak (best {g.longest_streak}d)
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              <Coins className="h-3.5 w-3.5 text-emerald-400" />
              Credits Flow
            </p>
            <p className="mt-1.5 text-2xl font-bold text-emerald-400">
              +{l.credits_earned}
            </p>
            <p className="text-[11px] text-muted-foreground">
              -{l.credits_spent} spent · Bal {l.current_balance}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              <Award className="h-3.5 w-3.5 text-indigo-400" />
              Credentials
            </p>
            <p className="mt-1.5 text-2xl font-bold">{g.certificates_count}</p>
            <p className="text-[11px] text-muted-foreground">
              {g.badges_count} badges · {l.sessions_attended} sessions · {l.doubts_asked} doubts
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Category Performance Chart + Strengths / Weaknesses */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="h-4 w-4 text-indigo-400" />
              Assessment Performance by Topic
            </CardTitle>
          </CardHeader>
          <CardContent>
            {l.category_performance.length === 0 ? (
              <EmptyState
                icon={<FileBarChart2 className="h-6 w-6" />}
                title="No test attempts in this period"
                description="Take a skill test to see topic-wise scores, strengths, and areas to improve."
              />
            ) : (
              <ReportPerformanceChart data={l.category_performance} />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Strengths &amp; Focus Areas</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                Strong Topics (70%+)
              </p>
              {l.strengths.length === 0 ? (
                <p className="text-xs text-muted-foreground">No strong topics recorded yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {l.strengths.map((s) => (
                    <Badge key={s.topic} tone="success">
                      {s.topic} · {s.avg_score}%
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                Needs Practice (&lt;70%)
              </p>
              {l.weak_topics.length === 0 ? (
                <p className="text-xs text-muted-foreground">No weak topics flagged.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {l.weak_topics.map((w) => (
                    <Badge key={w.topic} tone="warning">
                      {w.topic} · {w.avg_score}%
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2 border-t border-border/60 pt-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Chosen Study Topics
              </p>
              {l.topics.length === 0 ? (
                <p className="text-xs text-muted-foreground">No trial topics selected yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {l.topics.map((tp) => (
                    <div
                      key={tp.name}
                      className="flex items-center justify-between text-xs"
                    >
                      <span className="font-medium truncate">{tp.name}</span>
                      <span className="text-muted-foreground">
                        {tp.unlocked_lessons} unlocked
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Test Attempts Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Skill Test Attempts ({l.test_attempts.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {l.test_attempts.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No skill test attempts during this period.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border/60 text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">Assessment</th>
                    <th className="py-2 pr-3">MCQ</th>
                    <th className="py-2 pr-3">Explanation</th>
                    <th className="py-2 pr-3">Total</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {l.test_attempts.map((a, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5 pr-3 font-medium">{a.test_title}</td>
                      <td className="py-2.5 pr-3">{a.mcq_score}/50</td>
                      <td className="py-2.5 pr-3">
                        {a.explanation_score != null ? `${a.explanation_score}/50` : "—"}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold">{a.total}/100</td>
                      <td className="py-2.5 pr-3">
                        <Badge
                          tone={a.passed ? "success" : a.status === "failed" ? "danger" : "warning"}
                          className="capitalize"
                        >
                          {a.status.replace(/_/g, " ")}
                        </Badge>
                      </td>
                      <td className="py-2.5 text-muted-foreground">
                        {new Date(a.created_at).toLocaleDateString("en-IN")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Contributor Summary (when contributor/admin) */}
      {c && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Video className="h-4 w-4 text-indigo-400" />
              Contributor Teaching Impact
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <p className="text-xs text-muted-foreground">Uploads</p>
              <p className="mt-1 text-xl font-bold">{c.uploads_approved} approved</p>
              <p className="text-[11px] text-muted-foreground">
                {c.uploads_total} total ({c.uploads_pending} pending)
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Avg Rating</p>
              <p className="mt-1 flex items-center gap-1 text-xl font-bold">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                {c.avg_rating}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {c.total_ratings} learner ratings
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Teaching Earnings</p>
              <p className="mt-1 text-xl font-bold text-emerald-400">
                +{c.earnings_credits} cr
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">1:1 Sessions Taught</p>
              <p className="mt-1 text-xl font-bold">{c.sessions_taught}</p>
              <p className="text-[11px] text-muted-foreground">
                <HelpCircle className="inline h-3 w-3 mr-0.5" />
                {l.doubts_answered} doubts answered
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Share Modal */}
      {!readOnly && (
        <Dialog open={shareOpen} onOpenChange={setShareOpen}>
          <DialogContent className="max-w-lg">
            <DialogTitle>Share Read-Only Progress Link</DialogTitle>
            <DialogDescription>
              Create a private, non-indexed link for a parent or teacher. Revoke anytime.
            </DialogDescription>

            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="share-exp" className="text-xs font-medium">
                    Link expiry
                  </label>
                  <select
                    id="share-exp"
                    value={shareExpiry}
                    onChange={(e) => setShareExpiry(Number(e.target.value) as 7 | 30)}
                    className="h-10 w-full rounded-xl border border-input bg-background px-3 text-xs"
                  >
                    <option value={7}>7 days</option>
                    <option value={30}>30 days</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="share-priv" className="text-xs font-medium">
                    Name privacy
                  </label>
                  <select
                    id="share-priv"
                    value={nameMode}
                    onChange={(e) =>
                      setNameMode(e.target.value as "first_name" | "hidden" | "full")
                    }
                    className="h-10 w-full rounded-xl border border-input bg-background px-3 text-xs"
                  >
                    <option value="first_name">First name only</option>
                    <option value="hidden">Hide name</option>
                    <option value="full">Show full name</option>
                  </select>
                </div>
              </div>

              <Button
                type="button"
                className="w-full"
                loading={creatingShare}
                onClick={() => void handleCreateShare()}
              >
                <Link2 className="h-4 w-4" />
                Generate &amp; copy share link ({report.period})
              </Button>

              {tokens.length > 0 && (
                <div className="space-y-2 border-t border-border/60 pt-3">
                  <p className="text-xs font-semibold text-muted-foreground">
                    Active &amp; Recent Share Links
                  </p>
                  <div className="max-h-48 overflow-y-auto space-y-2">
                    {tokens.map((tok) => {
                      const expired = new Date(tok.expires_at) <= new Date();
                      const inactive = tok.revoked || expired;
                      return (
                        <div
                          key={tok.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-border/70 p-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium">
                              {tok.period} · {tok.name_mode.replace("_", " ")}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {tok.revoked
                                ? "Revoked"
                                : expired
                                  ? "Expired"
                                  : `Expires ${new Date(tok.expires_at).toLocaleDateString("en-IN")}`}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {!inactive && (
                              <>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  aria-label="Copy link"
                                  onClick={() => void copyShareUrl(tok)}
                                >
                                  {copiedId === tok.id ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                </Button>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  aria-label="Revoke link"
                                  onClick={() => void handleRevoke(tok.id)}
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                                </Button>
                              </>
                            )}
                            {inactive && (
                              <Badge tone="outline" className="text-[10px]">
                                Inactive
                              </Badge>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </PageMotion>
  );
}
