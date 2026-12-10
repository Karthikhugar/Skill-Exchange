"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  HelpCircle,
  Hourglass,
  RotateCcw,
  Video,
  XCircle,
} from "lucide-react";
import type { AttemptRecord, Category, TestRecord } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageMotion, StaggerCard, StaggerGrid } from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";

export interface EnrichedTestItem extends TestRecord {
  questionCount: number;
  topic: Category | null;
  subject: Category | null;
  root: Category | null;
  matchesUserTopic: boolean;
  latestAttempt: AttemptRecord | null;
  bestPassedAttempt: AttemptRecord | null;
}

const DIFFICULTY_TONE: Record<string, "success" | "warning" | "danger" | "outline"> = {
  Beginner: "success",
  Intermediate: "warning",
  Advanced: "danger",
};

export function TestsListView({
  tests,
  testPassReward,
}: {
  tests: EnrichedTestItem[];
  testPassReward: number;
}) {
  return (
    <PageMotion className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-500">
            Skill Assessments
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            Prove your mastery &amp; become a Contributor
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Each assessment combines an MCQ check (50 pts) and a 1–3 minute
            recorded explanation (50 pts). Pass to unlock Contributor upload
            access and earn <strong className="text-foreground">+{testPassReward} credits</strong>.
          </p>
        </div>
      </div>

      {tests.length === 0 ? (
        <EmptyState
          icon={<Award className="h-6 w-6" />}
          title="No skill tests available yet"
          description="Check back soon as admins publish assessments across topics."
        />
      ) : (
        <StaggerGrid className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
          {tests.map((t) => {
            const latest = t.latestAttempt;
            const passed = t.bestPassedAttempt;

            let statusBadge = (
              <Badge tone="outline">Not attempted</Badge>
            );
            let ctaHref = `/tests/${t.id}`;
            let ctaLabel = "Start test";
            let ctaIcon = <ArrowRight className="h-4 w-4" />;

            if (passed) {
              statusBadge = (
                <Badge tone="success" className="gap-1">
                  <CheckCircle2 className="h-3 w-3" />
                  Passed · {Math.round(passed.total)}/100
                </Badge>
              );
              ctaHref = `/tests/${t.id}`;
              ctaLabel = "View result";
            } else if (latest?.status === "pending_review") {
              statusBadge = (
                <Badge tone="warning" className="gap-1">
                  <Hourglass className="h-3 w-3" />
                  Pending review
                </Badge>
              );
              ctaHref = `/tests/${t.id}/explain?attempt=${latest.id}`;
              ctaLabel = "Review timeline";
            } else if (latest?.status === "in_progress") {
              statusBadge = (
                <Badge tone="brand" className="gap-1">
                  <Video className="h-3 w-3" />
                  MCQ {Math.round(latest.mcq_score)}/50 · Next: Video
                </Badge>
              );
              ctaHref = `/tests/${t.id}/explain?attempt=${latest.id}`;
              ctaLabel = "Submit explanation";
            } else if (latest?.status === "failed") {
              statusBadge = (
                <Badge tone="danger" className="gap-1">
                  <XCircle className="h-3 w-3" />
                  Score {Math.round(latest.total)}/100
                </Badge>
              );
              ctaHref = `/tests/${t.id}`;
              ctaLabel = "Review / Retake";
              ctaIcon = <RotateCcw className="h-4 w-4" />;
            }

            return (
              <StaggerCard key={t.id} className="h-full">
                <Card
                  className={cn(
                    "flex h-full flex-col transition-all hover:border-indigo-500/40",
                    t.matchesUserTopic && "ring-1 ring-indigo-500/25"
                  )}
                >
                  <CardContent className="flex flex-1 flex-col p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge
                        tone={DIFFICULTY_TONE[t.difficulty] ?? "outline"}
                      >
                        {t.difficulty}
                      </Badge>
                      {t.matchesUserTopic && (
                        <Badge tone="brand">Your topic</Badge>
                      )}
                    </div>

                    {t.root && t.topic && (
                      <p className="mt-3 text-xs font-medium text-indigo-500 dark:text-indigo-400">
                        {t.root.name}
                        {t.subject ? ` · ${t.subject.name}` : ""} ·{" "}
                        {t.topic.name}
                      </p>
                    )}

                    <h2 className="mt-1.5 text-lg font-bold tracking-tight text-foreground">
                      {t.title}
                    </h2>

                    <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-secondary/40 p-3 text-center text-xs">
                      <div>
                        <p className="text-muted-foreground flex items-center justify-center gap-1">
                          <HelpCircle className="h-3 w-3" />
                          MCQs
                        </p>
                        <p className="mt-0.5 font-semibold text-foreground">
                          {t.questionCount}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground flex items-center justify-center gap-1">
                          <Clock className="h-3 w-3" />
                          Time
                        </p>
                        <p className="mt-0.5 font-semibold text-foreground">
                          {t.time_limit_min}m
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground flex items-center justify-center gap-1">
                          <Award className="h-3 w-3" />
                          Pass
                        </p>
                        <p className="mt-0.5 font-semibold text-foreground">
                          {t.pass_mark}%
                        </p>
                      </div>
                    </div>

                    <div className="mt-auto flex items-center justify-between gap-3 pt-5">
                      {statusBadge}
                      <Button size="sm" asChild>
                        <Link href={ctaHref}>
                          {ctaLabel}
                          {ctaIcon}
                        </Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </StaggerCard>
            );
          })}
        </StaggerGrid>
      )}
    </PageMotion>
  );
}
