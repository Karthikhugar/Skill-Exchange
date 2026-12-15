"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Coins,
  Flag,
  MessageSquare,
  Send,
  ThumbsDown,
  ThumbsUp,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { UserRole } from "@/lib/types";
import { cn, timeAgo } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea, Label } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageMotion } from "@/components/shared/motion";

interface DoubtDetail {
  id: string;
  asker_id: string;
  asker_name: string;
  category_id: string;
  breadcrumb: string;
  title: string;
  body: string;
  bounty: number;
  status: "open" | "answered" | "resolved" | "expired" | "cancelled";
  accepted_answer_id: string | null;
  expires_at: string;
  created_at: string;
}

interface AnswerItem {
  id: string;
  doubt_id: string;
  author_id: string;
  author_name: string;
  author_role: string;
  body: string;
  votes_count: number;
  created_at: string;
}

export function DoubtDetailView({
  userId,
  userRole,
  doubt: initialDoubt,
  initialAnswers,
  initialVotes,
}: {
  userId: string;
  userRole: UserRole;
  doubt: DoubtDetail;
  initialAnswers: AnswerItem[];
  initialVotes: Record<string, number>;
}) {
  const router = useRouter();
  const [doubt, setDoubt] = React.useState(initialDoubt);
  const [answers, setAnswers] = React.useState(initialAnswers);
  const [votes, setVotes] = React.useState(initialVotes);
  const [answerBody, setAnswerBody] = React.useState("");
  const [submittingAns, setSubmittingAns] = React.useState(false);
  const [acceptingId, setAcceptingId] = React.useState<string | null>(null);
  const [cancelling, setCancelling] = React.useState(false);

  // Report modal
  const [reportTarget, setReportTarget] = React.useState<{
    answerId: string | null;
  } | null>(null);
  const [reportReason, setReportReason] = React.useState("");
  const [reporting, setReporting] = React.useState(false);

  const isAsker = doubt.asker_id === userId;
  const isContributor = userRole === "contributor" || userRole === "admin";
  const isOpenOrAnswered =
    (doubt.status === "open" || doubt.status === "answered") &&
    new Date(doubt.expires_at) > new Date();

  const canAnswer = isContributor && !isAsker && isOpenOrAnswered;
  const canCancel = isAsker && doubt.status === "open" && answers.length === 0;

  const handleSubmitAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (answerBody.trim().length < 10) {
      toast.error("Please write a clear answer (at least 10 characters).");
      return;
    }
    setSubmittingAns(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("answer_doubt", {
        p_doubt_id: doubt.id,
        p_body: answerBody.trim(),
      });
      if (error) throw error;
      toast.success("Answer submitted!");
      setAnswerBody("");
      router.refresh();
      // Reload answers cleanly
      const { data: fresh } = await supabase
        .from("doubt_answers")
        .select("*")
        .eq("doubt_id", doubt.id)
        .order("votes_count", { ascending: false })
        .order("created_at", { ascending: true });
      if (fresh) {
        setAnswers(
          fresh.map((a) => ({
            ...a,
            author_name:
              a.author_id === userId
                ? "You"
                : initialAnswers.find((x) => x.author_id === a.author_id)
                    ?.author_name ?? "Contributor",
            author_role: "contributor",
          }))
        );
        setDoubt((d) => (d.status === "open" ? { ...d, status: "answered" } : d));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not submit answer.");
    } finally {
      setSubmittingAns(false);
    }
  };

  const handleVote = async (answerId: string, val: 1 | -1) => {
    const prevVote = votes[answerId] ?? 0;
    const nextVote = prevVote === val ? 0 : val;
    const delta = nextVote - prevVote;

    // Optimistic update
    setVotes((v) => ({ ...v, [answerId]: nextVote }));
    setAnswers((list) =>
      list.map((a) =>
        a.id === answerId ? { ...a, votes_count: a.votes_count + delta } : a
      )
    );

    const supabase = createClient();
    const { data, error } = await supabase.rpc("vote_answer", {
      p_answer_id: answerId,
      p_value: val,
    });
    if (error) {
      toast.error(error.message);
      setVotes((v) => ({ ...v, [answerId]: prevVote }));
      setAnswers((list) =>
        list.map((a) =>
          a.id === answerId ? { ...a, votes_count: a.votes_count - delta } : a
        )
      );
    } else if (data?.votes_count !== undefined) {
      setAnswers((list) =>
        list.map((a) =>
          a.id === answerId ? { ...a, votes_count: Number(data.votes_count) } : a
        )
      );
    }
  };

  const handleAccept = async (answerId: string) => {
    if (
      !window.confirm(
        `Accept this answer and release ${doubt.bounty} escrowed credits to the contributor?`
      )
    ) {
      return;
    }
    setAcceptingId(answerId);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("accept_answer", {
        p_doubt_id: doubt.id,
        p_answer_id: answerId,
      });
      if (error) throw error;
      setDoubt((d) => ({
        ...d,
        status: "resolved",
        accepted_answer_id: answerId,
      }));
      toast.success(`Answer accepted! ${doubt.bounty} credits released.`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not accept answer.");
    } finally {
      setAcceptingId(null);
    }
  };

  const handleCancel = async () => {
    if (!window.confirm(`Cancel this doubt and refund ${doubt.bounty} credits?`)) {
      return;
    }
    setCancelling(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("cancel_doubt", {
        p_doubt_id: doubt.id,
      });
      if (error) throw error;
      setDoubt((d) => ({ ...d, status: "cancelled" }));
      toast.success(`Doubt cancelled and ${doubt.bounty} credits refunded.`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not cancel doubt.");
    } finally {
      setCancelling(false);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reportReason.trim().length < 5) {
      toast.error("Please provide a short reason (at least 5 characters).");
      return;
    }
    setReporting(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("report_doubt", {
        p_doubt_id: doubt.id,
        p_answer_id: reportTarget?.answerId ?? null,
        p_reason: reportReason.trim(),
      });
      if (error) throw error;
      toast.success("Report submitted for admin review.");
      setReportTarget(null);
      setReportReason("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Report failed.");
    } finally {
      setReporting(false);
    }
  };

  const timelineSteps = [
    { label: "Posted", done: true },
    { label: "Answered", done: answers.length > 0 || doubt.status === "resolved" },
    {
      label:
        doubt.status === "cancelled"
          ? "Cancelled & Refunded"
          : doubt.status === "expired"
            ? "Expired & Refunded"
            : "Resolved & Paid",
      done: ["resolved", "expired", "cancelled"].includes(doubt.status),
    },
  ];

  return (
    <PageMotion className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="ghost" size="sm" asChild>
          <Link href="/doubts">
            <ArrowLeft className="h-4 w-4" />
            All doubts
          </Link>
        </Button>
        <div className="flex items-center gap-2">
          {canCancel && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={cancelling}
              onClick={handleCancel}
            >
              <XCircle className="h-3.5 w-3.5" />
              Cancel &amp; refund
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setReportTarget({ answerId: null })}
          >
            <Flag className="h-3.5 w-3.5" />
            Report
          </Button>
        </div>
      </div>

      {/* Main Question Card */}
      <Card>
        <CardContent className="space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="brand" className="font-semibold">
                <Coins className="h-3.5 w-3.5" />
                {doubt.bounty} credit bounty
              </Badge>
              <Badge
                tone={
                  doubt.status === "resolved"
                    ? "success"
                    : doubt.status === "cancelled"
                      ? "danger"
                      : "outline"
                }
                className="capitalize"
              >
                {doubt.status}
              </Badge>
            </div>
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Clock className="h-3.5 w-3.5" />
              Expires {new Date(doubt.expires_at).toLocaleString("en-IN")}
            </span>
          </div>

          {doubt.breadcrumb && (
            <p className="text-xs font-medium text-indigo-400">
              {doubt.breadcrumb}
            </p>
          )}

          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            {doubt.title}
          </h1>

          <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
            {doubt.body}
          </p>

          <p className="text-xs text-muted-foreground">
            Asked by <span className="font-medium text-foreground">{doubt.asker_name}</span> ·{" "}
            {timeAgo(doubt.created_at)}
          </p>

          {/* Status timeline */}
          <div className="grid grid-cols-3 gap-2 border-t border-border/60 pt-4">
            {timelineSteps.map((st, idx) => (
              <div key={st.label} className="flex items-center gap-2">
                <span
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                    st.done
                      ? "bg-indigo-500 text-white"
                      : "border border-border text-muted-foreground"
                  )}
                >
                  {idx + 1}
                </span>
                <span
                  className={cn(
                    "text-xs font-medium truncate",
                    st.done ? "text-foreground" : "text-muted-foreground"
                  )}
                >
                  {st.label}
                </span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Answers list */}
      <div className="space-y-3">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <MessageSquare className="h-4 w-4 text-indigo-400" />
          {answers.length} Contributor Answer{answers.length === 1 ? "" : "s"}
        </h2>

        {answers.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              No answers yet. Verified contributors can submit a solution below.
            </CardContent>
          </Card>
        ) : (
          answers.map((ans) => {
            const isAccepted = doubt.accepted_answer_id === ans.id;
            const myVote = votes[ans.id] ?? 0;
            return (
              <Card
                key={ans.id}
                className={cn(
                  isAccepted && "border-emerald-500/50 bg-emerald-500/5"
                )}
              >
                <CardContent className="space-y-3 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">
                        {ans.author_name}
                      </span>
                      <Badge tone="outline" className="text-[10px] capitalize">
                        {ans.author_role}
                      </Badge>
                      {isAccepted && (
                        <Badge tone="success" className="text-[11px]">
                          <CheckCircle2 className="h-3 w-3" />
                          Accepted solution · +{doubt.bounty} credits
                        </Badge>
                      )}
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {timeAgo(ans.created_at)}
                    </span>
                  </div>

                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
                    {ans.body}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-3">
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant={myVote === 1 ? "primary" : "outline"}
                        disabled={ans.author_id === userId}
                        onClick={() => void handleVote(ans.id, 1)}
                        aria-label="Upvote answer"
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
                      </Button>
                      <span className="min-w-8 text-center text-xs font-semibold tabular-nums">
                        {ans.votes_count}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant={myVote === -1 ? "danger" : "outline"}
                        disabled={ans.author_id === userId}
                        onClick={() => void handleVote(ans.id, -1)}
                        aria-label="Downvote answer"
                      >
                        <ThumbsDown className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setReportTarget({ answerId: ans.id })}
                      >
                        <Flag className="h-3.5 w-3.5" />
                      </Button>
                    </div>

                    {isAsker && isOpenOrAnswered && !doubt.accepted_answer_id && (
                      <Button
                        type="button"
                        size="sm"
                        loading={acceptingId === ans.id}
                        onClick={() => void handleAccept(ans.id)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Accept &amp; pay {doubt.bounty} credits
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      {/* Contributor Answer Composer */}
      {canAnswer ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Write a verified answer</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmitAnswer} className="space-y-3">
              <Textarea
                rows={5}
                value={answerBody}
                onChange={(e) => setAnswerBody(e.target.value)}
                placeholder="Explain step-by-step clearly. If accepted by the asker (or top-voted at expiry), you receive the full bounty."
                maxLength={5000}
              />
              <div className="flex justify-end">
                <Button type="submit" loading={submittingAns}>
                  <Send className="h-4 w-4" />
                  Submit answer
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : (
        !isAsker &&
        isOpenOrAnswered && (
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs text-muted-foreground">
              <span>Only verified contributors can answer doubts and earn bounties.</span>
              <Button size="sm" variant="outline" asChild>
                <Link href="/tests">Pass a skill test to unlock</Link>
              </Button>
            </CardContent>
          </Card>
        )
      )}

      {/* Report Dialog */}
      <Dialog
        open={reportTarget !== null}
        onOpenChange={(open) => !open && setReportTarget(null)}
      >
        <DialogContent>
          <DialogTitle>Report content</DialogTitle>
          <DialogDescription>
            Flag spam, plagiarism, or abusive content for Admin review.
          </DialogDescription>
          <form onSubmit={handleReportSubmit} className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="rep-reason">Reason</Label>
              <Textarea
                id="rep-reason"
                rows={3}
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="Explain why this needs moderator attention..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setReportTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" loading={reporting}>
                Submit report
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </PageMotion>
  );
}
