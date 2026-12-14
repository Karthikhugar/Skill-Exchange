"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  FileBadge2,
  Flag,
  Grid,
  Hourglass,
  Keyboard,
  RotateCcw,
  Upload,
  Video,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { useT } from "@/components/providers/i18n-provider";
import type {
  AttemptRecord,
  Category,
  ExplanationAiFeedback,
  QuestionClient,
  TestRecord,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ProgressBar } from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageMotion } from "@/components/shared/motion";

interface ReviewItem {
  question_id: string;
  text: string;
  options: string[];
  correct_index: number;
  selected_index: number | null;
  is_correct: boolean;
}

interface McqResultState {
  attempt_id: string;
  mcq_score: number;
  correct_count: number;
  total_questions: number;
  items: ReviewItem[];
}

function ScoreRing({
  score,
  max,
  label,
  tone = "indigo",
}: {
  score: number;
  max: number;
  label: string;
  tone?: "indigo" | "emerald" | "rose";
}) {
  const prefersReduced = useReducedMotion();
  const pct = Math.min(100, Math.max(0, (score / max) * 100));
  const r = 52;
  const circumference = 2 * Math.PI * r;
  const strokeOffset = circumference * (1 - pct / 100);

  const strokeColor =
    tone === "emerald"
      ? "#10b981"
      : tone === "rose"
        ? "#f43f5e"
        : "#6366f1";

  return (
    <div className="relative inline-flex flex-col items-center">
      <svg className="h-36 w-36 -rotate-90" viewBox="0 0 128 128">
        <circle
          cx="64"
          cy="64"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="10"
          className="text-secondary"
        />
        <motion.circle
          cx="64"
          cy="64"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={
            prefersReduced
              ? { strokeDashoffset: strokeOffset }
              : { strokeDashoffset: circumference }
          }
          animate={{ strokeDashoffset: strokeOffset }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-2xl font-extrabold text-foreground">
          {Math.round(score)}
          <span className="text-sm font-medium text-muted-foreground">
            /{max}
          </span>
        </span>
        <span className="text-[11px] font-medium text-muted-foreground">
          {label}
        </span>
      </div>
    </div>
  );
}

const OPTION_KEYS = ["A", "B", "C", "D"];

export function TestRunnerView({
  test,
  topic,
  subject,
  root,
  questions,
  latestAttempt,
  passedAttempt,
  initialReviewItems,
  explanationFeedback = null,
  testPassReward,
}: {
  test: TestRecord;
  topic: Category | null;
  subject: Category | null;
  root: Category | null;
  questions: QuestionClient[];
  latestAttempt: AttemptRecord | null;
  passedAttempt: AttemptRecord | null;
  initialReviewItems: ReviewItem[] | null;
  explanationFeedback?: ExplanationAiFeedback | null;
  testPassReward: number;
}) {
  const prefersReduced = useReducedMotion();
  const { t } = useT();
  const storageKey = `skillexchange_test_${test.id}`;

  type Phase = "result" | "pre" | "taking" | "mcq_done";

  const initialPhase: Phase = React.useMemo(() => {
    if (passedAttempt) return "result";
    if (latestAttempt?.status === "pending_review") return "result";
    if (latestAttempt?.status === "failed") return "result";
    if (latestAttempt?.status === "in_progress") return "mcq_done";
    return "pre";
  }, [passedAttempt, latestAttempt]);

  const [phase, setPhase] = React.useState<Phase>(initialPhase);
  const [currentIndex, setCurrentIndex] = React.useState(0);
  const [answers, setAnswers] = React.useState<Record<string, number>>({});
  const [flagged, setFlagged] = React.useState<Record<string, boolean>>({});
  const [secondsLeft, setSecondsLeft] = React.useState(
    test.time_limit_min * 60
  );
  const [gridOpen, setGridOpen] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [mcqResult, setMcqResult] = React.useState<McqResultState | null>(
    latestAttempt?.status === "in_progress" && initialReviewItems
      ? {
          attempt_id: latestAttempt.id,
          mcq_score: Number(latestAttempt.mcq_score),
          correct_count: initialReviewItems.filter((i) => i.is_correct).length,
          total_questions: initialReviewItems.length,
          items: initialReviewItems,
        }
      : null
  );
  const [celebrationToasted, setCelebrationToasted] = React.useState(false);
  const [issuingCert, setIssuingCert] = React.useState(false);
  const router = useRouter();

  const handleGetCertificate = async () => {
    if (!passedAttempt) return;
    setIssuingCert(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("issue_certificate", {
        p_attempt_id: passedAttempt.id,
      });
      if (error) throw error;
      toast.success(
        data?.code
          ? `Certificate ready (${data.code})`
          : "Certificate issued"
      );
      router.push("/certificates");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not issue certificate"
      );
    } finally {
      setIssuingCert(false);
    }
  };

  // Toast once on passed celebration view
  React.useEffect(() => {
    if (passedAttempt && phase === "result" && !celebrationToasted) {
      setCelebrationToasted(true);
      toast.success(
        `You passed! Contributor status unlocked & +${testPassReward} credits awarded.`
      );
    }
  }, [passedAttempt, phase, celebrationToasted, testPassReward]);

  // Restore autosaved session when entering taking mode
  React.useEffect(() => {
    if (phase !== "taking") return;
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved.answers) setAnswers(saved.answers);
        if (saved.flagged) setFlagged(saved.flagged);
        if (typeof saved.currentIndex === "number")
          setCurrentIndex(
            Math.min(questions.length - 1, Math.max(0, saved.currentIndex))
          );
        if (typeof saved.secondsLeft === "number" && saved.secondsLeft > 0) {
          setSecondsLeft(saved.secondsLeft);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, [phase, storageKey, questions.length]);

  // Autosave to sessionStorage
  React.useEffect(() => {
    if (phase !== "taking") return;
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ answers, flagged, currentIndex, secondsLeft })
      );
    } catch {
      // ignore storage errors
    }
  }, [phase, answers, flagged, currentIndex, secondsLeft, storageKey]);

  const handleSubmitMcq = React.useCallback(async () => {
    if (submitting) return;
    setConfirmOpen(false);
    setSubmitting(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("submit_mcq", {
        p_test_id: test.id,
        p_answers: answers,
      });
      if (error) throw error;
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        // ignore
      }
      setMcqResult(data as McqResultState);
      setPhase("mcq_done");
      toast.success("MCQ submitted! Now record or upload your explanation.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not submit assessment."
      );
    } finally {
      setSubmitting(false);
    }
  }, [answers, storageKey, submitting, test.id]);

  // Countdown timer
  React.useEffect(() => {
    if (phase !== "taking") return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(id);
          handleSubmitMcq();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [phase, handleSubmitMcq]);

  // Keyboard shortcuts: 1-4 select option, Left/Right navigate, F flag
  React.useEffect(() => {
    if (phase !== "taking" || confirmOpen) return;
    const currentQ = questions[currentIndex];
    if (!currentQ) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (["1", "2", "3", "4"].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (idx < currentQ.options.length) {
          setAnswers((prev) => ({ ...prev, [currentQ.id]: idx }));
        }
      } else if (e.key === "ArrowRight") {
        setCurrentIndex((i) => Math.min(questions.length - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        setCurrentIndex((i) => Math.max(0, i - 1));
      } else if (e.key.toLowerCase() === "f") {
        setFlagged((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase, confirmOpen, currentIndex, questions]);

  const answeredCount = Object.keys(answers).length;
  const flaggedCount = Object.values(flagged).filter(Boolean).length;
  const mm = Math.floor(secondsLeft / 60);
  const ss = (secondsLeft % 60).toString().padStart(2, "0");

  const startFreshTest = () => {
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
    setAnswers({});
    setFlagged({});
    setCurrentIndex(0);
    setSecondsLeft(test.time_limit_min * 60);
    setPhase("pre");
  };

  return (
    <PageMotion className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link href="/tests">
            <ArrowLeft className="h-4 w-4" />
            All skill tests
          </Link>
        </Button>
        {root && topic && (
          <Badge tone="brand">
            {root.name}
            {subject ? ` · ${subject.name}` : ""} · {topic.name}
          </Badge>
        )}
      </div>

      {/* RESULT PHASE (Passed / Pending Review / Failed) */}
      {phase === "result" && (passedAttempt || latestAttempt) && (
        <div className="space-y-6">
          {passedAttempt ? (
            <Card className="overflow-hidden border-emerald-500/30">
              <CardContent className="p-8 text-center sm:p-10">
                <motion.div
                  initial={prefersReduced ? false : { scale: 0.94, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-white"
                >
                  <Award className="h-7 w-7" />
                </motion.div>
                <Badge tone="success" className="mb-3">
                  Assessment Passed · +{testPassReward} Credits Awarded
                </Badge>
                <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                  You&apos;re now a Contributor
                </h1>
                <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                  You proved mastery in <strong>{test.title}</strong>. Upload
                  your own lessons to earn held rewards and 70% of every learner
                  unlock.
                </p>

                <div className="mt-7 flex flex-col items-center justify-center gap-6 sm:flex-row">
                  <ScoreRing
                    score={Number(passedAttempt.total)}
                    max={100}
                    label="Total score"
                    tone="emerald"
                  />
                  <div className="grid grid-cols-2 gap-3 text-left">
                    <div className="rounded-2xl border border-border bg-card/80 p-4">
                      <p className="text-xs text-muted-foreground">MCQ Score</p>
                      <p className="mt-1 text-xl font-bold">
                        {Number(passedAttempt.mcq_score).toFixed(1)} / 50
                      </p>
                    </div>
                    <div className="rounded-2xl border border-border bg-card/80 p-4">
                      <p className="text-xs text-muted-foreground">
                        Explanation
                      </p>
                      <p className="mt-1 text-xl font-bold">
                        {Number(passedAttempt.explanation_score ?? 0).toFixed(1)}{" "}
                        / 50
                      </p>
                    </div>
                  </div>
                </div>

                {passedAttempt.admin_note && (
                  <div className="mx-auto mt-6 max-w-lg rounded-2xl border border-border bg-secondary/40 p-4 text-left text-sm">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Reviewer Feedback
                    </p>
                    <p className="mt-1 text-foreground">
                      {passedAttempt.admin_note}
                    </p>
                  </div>
                )}

                <div className="mt-8 flex flex-wrap justify-center gap-3">
                  <Button
                    size="lg"
                    onClick={handleGetCertificate}
                    loading={issuingCert}
                  >
                    <FileBadge2 className="h-4 w-4" />
                    {t("tests.getCertificate")}
                  </Button>
                  <Button size="lg" variant="outline" asChild>
                    <Link href="/upload">
                      <Upload className="h-4 w-4" />
                      Upload your first lesson
                    </Link>
                  </Button>
                  <Button variant="outline" size="lg" asChild>
                    <Link href="/wallet">View credit wallet</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : latestAttempt?.status === "pending_review" ? (
            <Card className="border-amber-500/30">
              <CardContent className="p-8 text-center">
                <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500">
                  <Hourglass className="h-7 w-7" />
                </span>
                <Badge tone="warning" className="mb-2">
                  Pending admin review
                </Badge>
                <h1 className="text-2xl font-bold">
                  Your explanation is under review
                </h1>
                <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                  You scored{" "}
                  <strong className="text-foreground">
                    {Number(latestAttempt.mcq_score).toFixed(1)}/50
                  </strong>{" "}
                  on the MCQ section. Once an admin scores your explanation
                  video, your final result and contributor status will update
                  automatically.
                </p>
                <div className="mt-6 flex justify-center gap-3">
                  <Button asChild>
                    <Link
                      href={`/tests/${test.id}/explain?attempt=${latestAttempt.id}`}
                    >
                      View review timeline
                    </Link>
                  </Button>
                  <Button variant="outline" asChild>
                    <Link href="/tests">Browse other tests</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : latestAttempt?.status === "failed" ? (
            <Card className="border-rose-500/30">
              <CardContent className="p-8 text-center">
                <Badge tone="danger" className="mb-3">
                  Did not meet pass mark ({test.pass_mark}/100)
                </Badge>
                <h1 className="text-2xl font-bold">{test.title}</h1>
                <div className="mt-6 flex flex-col items-center justify-center gap-6 sm:flex-row">
                  <ScoreRing
                    score={Number(latestAttempt.total)}
                    max={100}
                    label="Total score"
                    tone="rose"
                  />
                  <div className="grid grid-cols-2 gap-3 text-left">
                    <div className="rounded-2xl border border-border bg-secondary/30 p-4">
                      <p className="text-xs text-muted-foreground">MCQ Score</p>
                      <p className="mt-1 text-xl font-bold">
                        {Number(latestAttempt.mcq_score).toFixed(1)} / 50
                      </p>
                    </div>
                    <div className="rounded-2xl border border-border bg-secondary/30 p-4">
                      <p className="text-xs text-muted-foreground">
                        Explanation
                      </p>
                      <p className="mt-1 text-xl font-bold">
                        {Number(latestAttempt.explanation_score ?? 0).toFixed(1)}{" "}
                        / 50
                      </p>
                    </div>
                  </div>
                </div>
                {latestAttempt.admin_note && (
                  <div className="mx-auto mt-6 max-w-lg rounded-2xl border border-border bg-secondary/40 p-4 text-left text-sm">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Reviewer Note
                    </p>
                    <p className="mt-1">{latestAttempt.admin_note}</p>
                  </div>
                )}
                <div className="mt-7 flex justify-center gap-3">
                  <Button size="lg" onClick={startFreshTest}>
                    <RotateCcw className="h-4 w-4" />
                    Retake assessment
                  </Button>
                  <Button variant="outline" size="lg" asChild>
                    <Link href="/library">Review lessons first</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {explanationFeedback &&
            (passedAttempt || latestAttempt?.status === "failed") && (
              <Card>
                <CardContent className="p-6 space-y-4">
                  <div>
                    <h2 className="text-base font-semibold">
                      {t("tests.explanationFeedback")}
                    </h2>
                    {explanationFeedback.summary && (
                      <p className="mt-1 text-sm text-muted-foreground">
                        {explanationFeedback.summary}
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                        {t("tests.strengths")}
                      </p>
                      <ul className="mt-2 space-y-1.5 text-sm text-foreground">
                        {(explanationFeedback.strengths ?? []).map((s, idx) => (
                          <li key={idx}>• {s}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                        {t("tests.improvements")}
                      </p>
                      <ul className="mt-2 space-y-1.5 text-sm text-foreground">
                        {(explanationFeedback.improvements ?? []).map(
                          (imp, idx) => (
                            <li key={idx}>• {imp}</li>
                          )
                        )}
                      </ul>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

          {initialReviewItems && initialReviewItems.length > 0 && (
            <Card>
              <CardContent className="p-6 space-y-4">
                <h2 className="text-base font-semibold">
                  Your MCQ answer breakdown
                </h2>
                <div className="space-y-3">
                  {initialReviewItems.map((item, idx) => (
                    <div
                      key={item.question_id}
                      className="rounded-2xl border border-border/70 bg-secondary/20 p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-sm font-medium">
                          {idx + 1}. {item.text}
                        </p>
                        {item.is_correct ? (
                          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />
                        ) : (
                          <XCircle className="h-5 w-5 shrink-0 text-rose-500" />
                        )}
                      </div>
                      <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">
                        Correct answer: {item.options[item.correct_index]}
                      </p>
                      {!item.is_correct && item.selected_index !== null && (
                        <p className="mt-0.5 text-xs text-rose-500">
                          Your answer: {item.options[item.selected_index]}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* PRE-TEST SCREEN */}
      {phase === "pre" && (
        <Card className="overflow-hidden">
          <div className="h-2 brand-gradient" />
          <CardContent className="p-6 sm:p-8 space-y-6">
            <div>
              <Badge tone="brand" className="mb-3">
                {test.difficulty} · Pass mark {test.pass_mark}/100
              </Badge>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                {test.title}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Prove both conceptual accuracy and teaching clarity in two
                parts.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-border bg-secondary/30 p-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-500">
                  Part 1 · 50 Points
                </p>
                <h2 className="mt-1 text-base font-semibold">
                  {questions.length} Timed MCQs ({test.time_limit_min} mins)
                </h2>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Graded server-side immediately after submission. Correct
                  answers unlock only once you submit.
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-secondary/30 p-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-violet-500">
                  Part 2 · 50 Points
                </p>
                <h2 className="mt-1 text-base font-semibold">
                  1–3 Minute Explanation Video
                </h2>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Record directly in your browser or upload a clip teaching this
                  topic. Reviewed by an admin.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-border/80 bg-card p-4 text-xs text-muted-foreground space-y-1.5">
              <p className="flex items-center gap-2 font-semibold text-foreground">
                <Keyboard className="h-4 w-4 text-indigo-500" />
                Rules &amp; Shortcuts
              </p>
              <p>
                • Press <kbd className="rounded bg-secondary px-1.5 py-0.5">1</kbd>–
                <kbd className="rounded bg-secondary px-1.5 py-0.5">4</kbd> to
                select an option,{" "}
                <kbd className="rounded bg-secondary px-1.5 py-0.5">←</kbd>/
                <kbd className="rounded bg-secondary px-1.5 py-0.5">→</kbd> to
                navigate, <kbd className="rounded bg-secondary px-1.5 py-0.5">F</kbd>{" "}
                to flag.
              </p>
              <p>
                • Progress auto-saves to this browser tab in case of accidental
                refresh.
              </p>
              <p>
                • Score ≥ {test.pass_mark}/100 total to become a Contributor and
                receive +{testPassReward} credits.
              </p>
            </div>

            <div className="flex justify-end">
              <Button
                size="lg"
                disabled={questions.length === 0}
                onClick={() => setPhase("taking")}
              >
                {t("tests.beginMcq")}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* TAKING PHASE (1 question per screen) */}
      {phase === "taking" && questions[currentIndex] && (
        <div className="space-y-5">
          {/* Top Status Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold">
                Question {currentIndex + 1} of {questions.length}
              </span>
              <Badge tone="outline">
                {answeredCount}/{questions.length} answered
              </Badge>
            </div>

            <div className="flex items-center gap-2">
              <Badge
                tone={secondsLeft < 120 ? "danger" : "brand"}
                className="gap-1.5 px-3 py-1 font-mono text-xs"
              >
                <Clock className="h-3.5 w-3.5" />
                {mm}:{ss}
              </Badge>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setGridOpen((g) => !g)}
              >
                <Grid className="h-4 w-4" />
                Review grid
              </Button>
            </div>
          </div>

          <ProgressBar value={((currentIndex + 1) / questions.length) * 100} />

          {/* Review Grid Panel */}
          {gridOpen && (
            <Card>
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">
                    Jump to question
                  </span>
                  <span>{flaggedCount} flagged</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {questions.map((q, idx) => {
                    const isAns = answers[q.id] !== undefined;
                    const isFlag = Boolean(flagged[q.id]);
                    const isCurr = idx === currentIndex;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => {
                          setCurrentIndex(idx);
                          setGridOpen(false);
                        }}
                        className={cn(
                          "relative flex h-10 w-10 items-center justify-center rounded-xl border text-xs font-semibold transition-all cursor-pointer",
                          isCurr
                            ? "border-indigo-500 brand-gradient text-white"
                            : isAns
                              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                              : "border-border bg-secondary/40 text-foreground"
                        )}
                      >
                        {idx + 1}
                        {isFlag && (
                          <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-400" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Question Card */}
          <Card>
            <CardContent className="p-6 sm:p-8">
              <AnimatePresence mode="wait">
                <motion.div
                  key={questions[currentIndex].id}
                  initial={prefersReduced ? false : { opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={prefersReduced ? undefined : { opacity: 0, x: -14 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-6"
                >
                  <div className="flex items-start justify-between gap-4">
                    <h2 className="text-lg font-semibold leading-snug sm:text-xl">
                      {questions[currentIndex].text}
                    </h2>
                    <Button
                      type="button"
                      variant={
                        flagged[questions[currentIndex].id]
                          ? "secondary"
                          : "ghost"
                      }
                      size="sm"
                      onClick={() =>
                        setFlagged((prev) => ({
                          ...prev,
                          [questions[currentIndex].id]:
                            !prev[questions[currentIndex].id],
                        }))
                      }
                      className={cn(
                        "shrink-0",
                        flagged[questions[currentIndex].id] && "text-amber-500"
                      )}
                    >
                      <Flag className="h-4 w-4" />
                      {flagged[questions[currentIndex].id] ? "Flagged" : "Flag"}
                    </Button>
                  </div>

                  <div className="space-y-3" role="radiogroup">
                    {questions[currentIndex].options.map((opt, optIdx) => {
                      const selected =
                        answers[questions[currentIndex].id] === optIdx;
                      return (
                        <button
                          key={optIdx}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() =>
                            setAnswers((prev) => ({
                              ...prev,
                              [questions[currentIndex].id]: optIdx,
                            }))
                          }
                          className={cn(
                            "flex w-full items-center gap-3.5 rounded-2xl border p-4 text-left text-sm transition-all cursor-pointer active:scale-[0.99]",
                            selected
                              ? "border-indigo-500 bg-indigo-500/12 ring-1 ring-indigo-500/40 font-medium text-foreground"
                              : "border-border bg-secondary/20 text-foreground/90 hover:border-indigo-500/40 hover:bg-secondary/50"
                          )}
                        >
                          <span
                            className={cn(
                              "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold",
                              selected
                                ? "brand-gradient text-white"
                                : "bg-secondary text-muted-foreground"
                            )}
                          >
                            {OPTION_KEYS[optIdx] ?? optIdx + 1}
                          </span>
                          <span className="flex-1">{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              </AnimatePresence>

              <div className="mt-8 flex items-center justify-between border-t border-border/60 pt-5">
                <Button
                  type="button"
                  variant="outline"
                  disabled={currentIndex === 0}
                  onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                >
                  <ArrowLeft className="h-4 w-4" />
                  Previous
                </Button>

                {currentIndex < questions.length - 1 ? (
                  <Button
                    type="button"
                    onClick={() =>
                      setCurrentIndex((i) =>
                        Math.min(questions.length - 1, i + 1)
                      )
                    }
                  >
                    Next
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button
                    type="button"
                    loading={submitting}
                    onClick={() => setConfirmOpen(true)}
                  >
                    Submit MCQ
                    <CheckCircle2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Submit Confirmation Dialog */}
          <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
            <DialogContent>
              <DialogTitle>Submit your MCQ answers?</DialogTitle>
              <DialogDescription>
                You answered {answeredCount} of {questions.length} questions
                {flaggedCount > 0 ? ` (${flaggedCount} flagged for review)` : ""}.
                Once submitted, your MCQ score is locked and you will proceed to
                the explanation video step.
              </DialogDescription>
              {answeredCount < questions.length && (
                <div className="mt-3 flex items-center gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-600 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  {questions.length - answeredCount} unanswered{" "}
                  {questions.length - answeredCount === 1
                    ? "question"
                    : "questions"}{" "}
                  will score 0.
                </div>
              )}
              <div className="mt-5 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirmOpen(false)}
                >
                  Review answers
                </Button>
                <Button
                  type="button"
                  loading={submitting}
                  onClick={handleSubmitMcq}
                >
                  Confirm &amp; submit
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      )}

      {/* MCQ DONE -> ANIMATED SCORE RING + ANSWER SUMMARY + EXPLANATION CTA */}
      {phase === "mcq_done" && mcqResult && (
        <div className="space-y-6">
          <Card className="overflow-hidden border-indigo-500/30">
            <div className="h-2 brand-gradient" />
            <CardContent className="p-6 sm:p-8">
              <div className="flex flex-col items-center gap-6 text-center sm:flex-row sm:text-left">
                <ScoreRing
                  score={mcqResult.mcq_score}
                  max={50}
                  label="MCQ Score"
                />
                <div className="flex-1 space-y-2">
                  <Badge tone="brand">
                    Step 1 of 2 Complete · {mcqResult.correct_count}/
                    {mcqResult.total_questions} Correct
                  </Badge>
                  <h1 className="text-2xl font-bold tracking-tight">
                    Next: Record or upload your explanation
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    Your explanation video is worth up to{" "}
                    <strong className="text-foreground">50 more points</strong>.
                    Teach this topic clearly in 1–3 minutes to pass ({test.pass_mark}
                    /100 total needed).
                  </p>
                  <div className="pt-2">
                    <Button size="lg" asChild>
                      <Link
                        href={`/tests/${test.id}/explain?attempt=${mcqResult.attempt_id}`}
                      >
                        <Video className="h-4 w-4" />
                        Proceed to Explanation Step
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">
                  Per-question review
                </h2>
                <Badge tone="outline">
                  {mcqResult.correct_count}/{mcqResult.total_questions} correct
                </Badge>
              </div>
              <div className="space-y-3">
                {mcqResult.items.map((item, idx) => (
                  <div
                    key={item.question_id}
                    className={cn(
                      "rounded-2xl border p-4",
                      item.is_correct
                        ? "border-emerald-500/25 bg-emerald-500/5"
                        : "border-rose-500/25 bg-rose-500/5"
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-medium text-foreground">
                        {idx + 1}. {item.text}
                      </p>
                      {item.is_correct ? (
                        <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />
                      ) : (
                        <XCircle className="h-5 w-5 shrink-0 text-rose-500" />
                      )}
                    </div>
                    <p className="mt-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      Correct: {item.options[item.correct_index]}
                    </p>
                    {!item.is_correct && (
                      <p className="mt-0.5 text-xs text-rose-500">
                        Your choice:{" "}
                        {item.selected_index !== null
                          ? item.options[item.selected_index]
                          : "Unanswered"}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </PageMotion>
  );
}
