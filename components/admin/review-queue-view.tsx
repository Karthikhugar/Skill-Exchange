"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Cpu,
  Film,
  Globe,
  RefreshCw,
  User,
  Video,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { ExplanationAiFeedback } from "@/lib/types";
import { cn, formatDuration } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label, Skeleton, Textarea } from "@/components/ui/input";
import { Slider } from "@/components/ui/popover";
import { PageMotion } from "@/components/shared/motion";
import { EmptyState, ErrorState } from "@/components/shared/data-states";

export interface PendingLessonItem {
  id: string;
  title: string;
  description: string;
  language: string;
  duration_sec: number;
  thumbnail_url: string | null;
  created_at: string;
  uploader_name: string;
  category_path: string;
}

export interface PendingExplanationItem {
  attempt_id: string;
  test_title: string;
  pass_mark: number;
  mcq_score: number;
  user_name: string;
  explanation_video_id: string | null;
  submitted_at: string;
  topic_name: string;
  ai_feedback?: ExplanationAiFeedback | null;
}

function AdminVideoPlayer({ videoId }: { videoId: string | null }) {
  const [url, setUrl] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    if (!videoId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/videos/${videoId}/play`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load video");
      setUrl(data.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Stream error");
    } finally {
      setLoading(false);
    }
  }, [videoId]);

  React.useEffect(() => {
    setUrl(null);
    load();
  }, [load]);

  if (!videoId) {
    return (
      <div className="flex aspect-video items-center justify-center rounded-2xl border border-border bg-secondary/40 text-xs text-muted-foreground">
        No video attached to this submission.
      </div>
    );
  }

  if (loading) {
    return <Skeleton className="aspect-video w-full rounded-2xl" />;
  }

  if (error) {
    return (
      <ErrorState
        title="Could not load video"
        message={error}
        onRetry={load}
      />
    );
  }

  return url ? (
    <video
      key={url}
      src={url}
      controls
      playsInline
      className="aspect-video w-full rounded-2xl bg-black"
    />
  ) : null;
}

export function ReviewQueueView({
  initialVideos,
  initialExplanations,
}: {
  initialVideos: PendingLessonItem[];
  initialExplanations: PendingExplanationItem[];
}) {
  const router = useRouter();
  const [tab, setTab] = React.useState<"videos" | "explanations">(
    initialVideos.length > 0 || initialExplanations.length === 0
      ? "videos"
      : "explanations"
  );

  const [videos, setVideos] = React.useState(initialVideos);
  const [explanations, setExplanations] = React.useState(initialExplanations);

  const [selectedVideoId, setSelectedVideoId] = React.useState<string>(
    initialVideos[0]?.id ?? ""
  );
  const [selectedAttemptId, setSelectedAttemptId] = React.useState<string>(
    initialExplanations[0]?.attempt_id ?? ""
  );

  const [note, setNote] = React.useState("");
  const [expScore, setExpScore] = React.useState<number>(35);
  const [submitting, setSubmitting] = React.useState(false);

  const [aiFeedbackByAttempt, setAiFeedbackByAttempt] = React.useState<
    Record<string, ExplanationAiFeedback>
  >(() => {
    const map: Record<string, ExplanationAiFeedback> = {};
    initialExplanations.forEach((item) => {
      if (item.ai_feedback) {
        map[item.attempt_id] = item.ai_feedback;
      }
    });
    return map;
  });
  const [generatingAi, setGeneratingAi] = React.useState(false);
  const [aiError, setAiError] = React.useState<string | null>(null);

  const selectedVideo =
    videos.find((v) => v.id === selectedVideoId) ?? videos[0] ?? null;
  const selectedExplanation =
    explanations.find((e) => e.attempt_id === selectedAttemptId) ??
    explanations[0] ??
    null;

  const activeAiFeedback = selectedExplanation
    ? aiFeedbackByAttempt[selectedExplanation.attempt_id] ?? null
    : null;

  React.useEffect(() => {
    setAiError(null);
  }, [selectedAttemptId]);

  const handleGenerateAiFeedback = async () => {
    if (!selectedExplanation) return;
    setGeneratingAi(true);
    setAiError(null);
    try {
      const res = await fetch("/api/explanation-feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attemptId: selectedExplanation.attempt_id }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not generate AI feedback");
      }
      if (data.feedback) {
        setAiFeedbackByAttempt((prev) => ({
          ...prev,
          [selectedExplanation.attempt_id]: data.feedback as ExplanationAiFeedback,
        }));
        toast.success("AI rubric feedback ready");
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "AI feedback failed. Manual grading still works.";
      setAiError(msg);
      toast.error(msg);
    } finally {
      setGeneratingAi(false);
    }
  };

  // Keyboard navigation through queue items (Up/Down when not typing)
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLInputElement
      ) {
        return;
      }
      if (tab === "videos" && videos.length > 1) {
        const idx = videos.findIndex((v) => v.id === selectedVideo?.id);
        if (e.key === "ArrowDown" && idx < videos.length - 1) {
          e.preventDefault();
          setSelectedVideoId(videos[idx + 1].id);
        } else if (e.key === "ArrowUp" && idx > 0) {
          e.preventDefault();
          setSelectedVideoId(videos[idx - 1].id);
        }
      } else if (tab === "explanations" && explanations.length > 1) {
        const idx = explanations.findIndex(
          (x) => x.attempt_id === selectedExplanation?.attempt_id
        );
        if (e.key === "ArrowDown" && idx < explanations.length - 1) {
          e.preventDefault();
          setSelectedAttemptId(explanations[idx + 1].attempt_id);
        } else if (e.key === "ArrowUp" && idx > 0) {
          e.preventDefault();
          setSelectedAttemptId(explanations[idx - 1].attempt_id);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [tab, videos, explanations, selectedVideo, selectedExplanation]);

  const handleVideoDecision = async (decision: "approve" | "reject") => {
    if (!selectedVideo) return;
    const target = selectedVideo;
    const prevList = videos;

    // Optimistic removal
    const nextList = videos.filter((v) => v.id !== target.id);
    setVideos(nextList);
    setSelectedVideoId(nextList[0]?.id ?? "");
    setSubmitting(true);

    try {
      const supabase = createClient();
      const fn = decision === "approve" ? "approve_video" : "reject_video";
      const { error } = await supabase.rpc(fn, {
        p_video_id: target.id,
        p_note: note.trim() || null,
      });
      if (error) throw error;
      setNote("");
      toast.success(
        decision === "approve"
          ? `Approved "${target.title}" (+held upload reward issued)`
          : `Rejected "${target.title}"`
      );
      router.refresh();
    } catch (err) {
      setVideos(prevList);
      setSelectedVideoId(target.id);
      toast.error(
        err instanceof Error ? err.message : "Could not process decision."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleScoreExplanation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExplanation) return;
    const target = selectedExplanation;
    const prevList = explanations;

    // Optimistic removal
    const nextList = explanations.filter(
      (x) => x.attempt_id !== target.attempt_id
    );
    setExplanations(nextList);
    setSelectedAttemptId(nextList[0]?.attempt_id ?? "");
    setSubmitting(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("score_explanation", {
        p_attempt_id: target.attempt_id,
        p_score: expScore,
        p_note: note.trim() || null,
      });
      if (error) throw error;
      setNote("");
      setExpScore(35);
      toast.success(
        data?.passed
          ? `Scored ${data.total}/100 (PASSED) — ${target.user_name} upgraded & credited!`
          : `Scored ${data?.total ?? target.mcq_score + expScore}/100 (FAILED)`
      );
      router.refresh();
    } catch (err) {
      setExplanations(prevList);
      setSelectedAttemptId(target.attempt_id);
      toast.error(
        err instanceof Error ? err.message : "Could not submit score."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const previewTotal = selectedExplanation
    ? Number(selectedExplanation.mcq_score) + expScore
    : 0;
  const previewPasses = selectedExplanation
    ? previewTotal >= selectedExplanation.pass_mark
    : false;

  return (
    <PageMotion className="space-y-6">
      {/* Queue Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2 rounded-2xl border border-border bg-card p-1.5">
          <button
            type="button"
            onClick={() => {
              setTab("videos");
              setNote("");
            }}
            className={cn(
              "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-all cursor-pointer",
              tab === "videos"
                ? "brand-gradient text-white shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Film className="h-4 w-4" />
            Videos
            <Badge
              tone={tab === "videos" ? "outline" : "warning"}
              className={cn(
                "px-1.5 py-0 text-[11px]",
                tab === "videos" && "border-white/30 text-white"
              )}
            >
              {videos.length}
            </Badge>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab("explanations");
              setNote("");
            }}
            className={cn(
              "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-all cursor-pointer",
              tab === "explanations"
                ? "brand-gradient text-white shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Award className="h-4 w-4" />
            Explanations
            <Badge
              tone={tab === "explanations" ? "outline" : "warning"}
              className={cn(
                "px-1.5 py-0 text-[11px]",
                tab === "explanations" && "border-white/30 text-white"
              )}
            >
              {explanations.length}
            </Badge>
          </button>
        </div>

        <p className="text-xs text-muted-foreground">
          Tip: Use ↑ / ↓ arrows to cycle through queue items.
        </p>
      </div>

      {/* VIDEOS TAB */}
      {tab === "videos" && (
        <>
          {videos.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck className="h-6 w-6" />}
              title="Video queue is clear!"
              description="All submitted lesson videos have been reviewed."
            />
          ) : (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[280px_1fr]">
              {/* Left Queue List */}
              <div className="space-y-2">
                {videos.map((v) => {
                  const active = selectedVideo?.id === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setSelectedVideoId(v.id);
                        setNote("");
                      }}
                      className={cn(
                        "flex w-full flex-col gap-1 rounded-2xl border p-3.5 text-left transition-all cursor-pointer",
                        active
                          ? "border-indigo-500 bg-indigo-500/10"
                          : "border-border/80 bg-card hover:border-indigo-500/40"
                      )}
                    >
                      <p className="line-clamp-2 text-sm font-semibold text-foreground">
                        {v.title}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {v.uploader_name} · {v.language}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Right Split Review Workspace */}
              {selectedVideo && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <Card>
                    <CardContent className="p-5 space-y-4">
                      <AdminVideoPlayer videoId={selectedVideo.id} />
                      <div className="space-y-2">
                        <Badge tone="brand">{selectedVideo.category_path}</Badge>
                        <h2 className="text-lg font-bold">
                          {selectedVideo.title}
                        </h2>
                        <p className="text-sm text-muted-foreground">
                          {selectedVideo.description || "No description."}
                        </p>
                        <div className="flex flex-wrap gap-3 pt-2 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <User className="h-3.5 w-3.5" />
                            {selectedVideo.uploader_name}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Globe className="h-3.5 w-3.5" />
                            {selectedVideo.language}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            {formatDuration(selectedVideo.duration_sec)}
                          </span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="h-fit">
                    <CardHeader>
                      <CardTitle className="text-base">
                        Moderation decision
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="video-review-note">
                          Reviewer note (optional)
                        </Label>
                        <Textarea
                          id="video-review-note"
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          placeholder="Audio quality, concept clarity, or reasons for rejection..."
                        />
                      </div>

                      <div className="rounded-xl bg-secondary/40 p-3 text-xs text-muted-foreground">
                        Approving publishes this lesson to the Skill Library and
                        credits the uploader with a <strong>held</strong> upload
                        reward.
                      </div>

                      <div className="flex flex-wrap gap-3 pt-2">
                        <Button
                          type="button"
                          loading={submitting}
                          onClick={() => handleVideoDecision("approve")}
                          className="flex-1"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Approve lesson
                        </Button>
                        <Button
                          type="button"
                          variant="danger"
                          loading={submitting}
                          onClick={() => handleVideoDecision("reject")}
                          className="flex-1"
                        >
                          <XCircle className="h-4 w-4" />
                          Reject
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* EXPLANATIONS TAB */}
      {tab === "explanations" && (
        <>
          {explanations.length === 0 ? (
            <EmptyState
              icon={<Video className="h-6 w-6" />}
              title="No pending explanations"
              description="All submitted skill test explanation videos have been graded."
            />
          ) : (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[280px_1fr]">
              <div className="space-y-2">
                {explanations.map((item) => {
                  const active =
                    selectedExplanation?.attempt_id === item.attempt_id;
                  return (
                    <button
                      key={item.attempt_id}
                      type="button"
                      onClick={() => {
                        setSelectedAttemptId(item.attempt_id);
                        setNote("");
                      }}
                      className={cn(
                        "flex w-full flex-col gap-1 rounded-2xl border p-3.5 text-left transition-all cursor-pointer",
                        active
                          ? "border-indigo-500 bg-indigo-500/10"
                          : "border-border/80 bg-card hover:border-indigo-500/40"
                      )}
                    >
                      <p className="truncate text-sm font-semibold text-foreground">
                        {item.user_name}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {item.test_title}
                      </p>
                      <Badge tone="brand" className="mt-1 w-fit">
                        MCQ {Number(item.mcq_score).toFixed(1)}/50
                      </Badge>
                    </button>
                  );
                })}
              </div>

              {selectedExplanation && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <Card>
                    <CardContent className="p-5 space-y-4">
                      <AdminVideoPlayer
                        videoId={selectedExplanation.explanation_video_id}
                      />
                      <div className="space-y-2">
                        <Badge tone="brand">
                          {selectedExplanation.topic_name}
                        </Badge>
                        <h2 className="text-lg font-bold">
                          {selectedExplanation.test_title}
                        </h2>
                        <div className="grid grid-cols-2 gap-3 pt-2 text-xs">
                          <div className="rounded-xl bg-secondary/40 p-3">
                            <p className="text-muted-foreground">Candidate</p>
                            <p className="mt-0.5 font-semibold text-foreground">
                              {selectedExplanation.user_name}
                            </p>
                          </div>
                          <div className="rounded-xl bg-secondary/40 p-3">
                            <p className="text-muted-foreground">
                              MCQ Score (50%)
                            </p>
                            <p className="mt-0.5 font-semibold text-foreground">
                              {Number(selectedExplanation.mcq_score).toFixed(1)}{" "}
                              / 50
                            </p>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="h-fit">
                    <CardHeader className="flex flex-row items-center justify-between gap-3">
                      <CardTitle className="text-base">
                        Grade explanation (0–50)
                      </CardTitle>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleGenerateAiFeedback}
                        loading={generatingAi}
                        disabled={!selectedExplanation.explanation_video_id}
                      >
                        {activeAiFeedback ? (
                          <RefreshCw className="h-3.5 w-3.5" />
                        ) : (
                          <Cpu className="h-3.5 w-3.5" />
                        )}
                        {activeAiFeedback
                          ? "Regenerate AI feedback"
                          : "Generate AI feedback"}
                      </Button>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      {aiError && (
                        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-700 dark:text-amber-300">
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>{aiError}</span>
                        </div>
                      )}

                      {activeAiFeedback && (
                        <div className="space-y-3 rounded-2xl border border-indigo-500/30 bg-indigo-50/40 p-4 dark:bg-indigo-500/5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                                AI Rubric Review
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                AI suggestion. Admin decision is final.
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge tone="brand" className="font-bold">
                                Suggested {activeAiFeedback.suggested_score}/50
                              </Badge>
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setExpScore(activeAiFeedback.suggested_score);
                                  toast.info(
                                    `Slider set to ${activeAiFeedback.suggested_score}/50. Review and submit when ready.`
                                  );
                                }}
                              >
                                Apply suggestion
                              </Button>
                            </div>
                          </div>

                          {/* 4 Rubric Bars */}
                          <div className="grid grid-cols-2 gap-2.5">
                            {(
                              [
                                ["Clarity", activeAiFeedback.rubric?.clarity ?? 0],
                                ["Accuracy", activeAiFeedback.rubric?.accuracy ?? 0],
                                ["Structure", activeAiFeedback.rubric?.structure ?? 0],
                                ["Depth", activeAiFeedback.rubric?.depth ?? 0],
                              ] as const
                            ).map(([label, val]) => (
                              <div key={label} className="space-y-1">
                                <div className="flex justify-between text-[11px]">
                                  <span className="text-muted-foreground">
                                    {label}
                                  </span>
                                  <span className="font-semibold text-foreground">
                                    {val}/10
                                  </span>
                                </div>
                                <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                                  <div
                                    className="h-full rounded-full bg-primary"
                                    style={{
                                      width: `${Math.min(100, Math.max(0, Number(val) * 10))}%`,
                                    }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>

                          {activeAiFeedback.summary && (
                            <p className="text-xs text-muted-foreground">
                              {activeAiFeedback.summary}
                            </p>
                          )}

                          <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                            <div className="rounded-xl border border-border bg-card p-3">
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                                Strengths
                              </p>
                              <ul className="mt-1.5 space-y-1 text-xs text-foreground">
                                {(activeAiFeedback.strengths ?? []).map(
                                  (s, i) => (
                                    <li key={i}>• {s}</li>
                                  )
                                )}
                              </ul>
                            </div>
                            <div className="rounded-xl border border-border bg-card p-3">
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                                Improvements
                              </p>
                              <ul className="mt-1.5 space-y-1 text-xs text-foreground">
                                {(activeAiFeedback.improvements ?? []).map(
                                  (imp, i) => (
                                    <li key={i}>• {imp}</li>
                                  )
                                )}
                              </ul>
                            </div>
                          </div>
                        </div>
                      )}

                      <form
                        onSubmit={handleScoreExplanation}
                        className="space-y-5"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <Label>Explanation score</Label>
                            <span className="text-lg font-bold text-indigo-500">
                              {expScore} / 50
                            </span>
                          </div>
                          <Slider
                            min={0}
                            max={50}
                            step={1}
                            value={[expScore]}
                            onValueChange={([v]) => setExpScore(v ?? 0)}
                          />
                        </div>

                        <div className="flex items-center justify-between rounded-2xl border border-border bg-secondary/35 p-4">
                          <div>
                            <p className="text-xs text-muted-foreground">
                              Projected Total (Pass ≥{" "}
                              {selectedExplanation.pass_mark})
                            </p>
                            <p className="mt-0.5 text-xl font-extrabold">
                              {previewTotal.toFixed(1)} / 100
                            </p>
                          </div>
                          <Badge
                            tone={previewPasses ? "success" : "danger"}
                            className="px-3 py-1 text-xs font-bold"
                          >
                            {previewPasses ? "WILL PASS" : "WILL FAIL"}
                          </Badge>
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="exp-note">Feedback note</Label>
                          <Textarea
                            id="exp-note"
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder="Share constructive feedback on explanation clarity and accuracy..."
                          />
                        </div>

                        <Button
                          type="submit"
                          size="lg"
                          loading={submitting}
                          className="w-full"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Submit grade ({previewTotal.toFixed(1)}/100)
                        </Button>
                      </form>
                    </CardContent>
                  </Card>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </PageMotion>
  );
}
