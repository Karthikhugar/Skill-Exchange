"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coins,
  Compass,
  Film,
  Flame,
  Hourglass,
  Medal,
  MessageSquare,
  Play,
  PlayCircle,
  ShieldCheck,
  Trophy,
  Upload,
} from "lucide-react";
import type {
  AttemptRecord,
  BadgeProgress,
  Category,
  CreditSummary,
  CreditTransaction,
  EnrichedVideo,
  LeaderboardEntry,
  Profile,
  RecommendedVideo,
  UserStats,
  VideoRecord,
} from "@/lib/types";
import {
  formatDuration,
  getInitials,
  getLevelProgress,
  ROLE_LABELS,
} from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/ui/popover";
import {
  CountUpNumber,
  PageMotion,
  StaggerCard,
  StaggerGrid,
} from "@/components/shared/motion";
import { VideoCard } from "@/components/shared/video-card";
import { EmptyState } from "@/components/shared/data-states";
import { useT } from "@/components/providers/i18n-provider";

export function DashboardView({
  profile,
  creditSummary,
  trialUsed,
  userTopics,
  continueVideos,
  attempts,
  leaderboard,
  myUploads,
  myUploadRewards,
  recommendedVideos,
  userStats,
  badgeProgress,
}: {
  profile: Profile;
  creditSummary: CreditSummary;
  trialUsed: number;
  userTopics: {
    topic: Category;
    subject: Category | null;
    root: Category | null;
  }[];
  continueVideos: EnrichedVideo[];
  attempts: AttemptRecord[];
  leaderboard: LeaderboardEntry[];
  myUploads: VideoRecord[];
  myUploadRewards: CreditTransaction[];
  recommendedVideos: RecommendedVideo[];
  userStats: UserStats;
  badgeProgress: BadgeProgress[];
}) {
  const lvl = getLevelProgress(userStats.xp);
  const { t } = useT();
  const unlockedBadgeCount = badgeProgress.filter((b) => b.unlocked).length;
  const nextBadge =
    badgeProgress
      .filter((b) => !b.unlocked)
      .sort(
        (a, b) =>
          b.current_value / Math.max(1, b.target_value) -
          a.current_value / Math.max(1, a.target_value)
      )[0] ?? null;
  const recCarouselRef = React.useRef<HTMLDivElement | null>(null);
  const scrollRecs = (dir: -1 | 1) => {
    recCarouselRef.current?.scrollBy({ left: dir * 320, behavior: "smooth" });
  };
  const firstName = profile.full_name?.trim().split(/\s+/)[0] || "Learner";
  const passedCount = attempts.filter(
    (a) => a.passed || a.status === "passed"
  ).length;
  const pendingAttempt = attempts.find((a) => a.status === "pending_review");
  const inProgressAttempt = attempts.find((a) => a.status === "in_progress");

  const rewardByVideo = React.useMemo(() => {
    const m = new Map<string, CreditTransaction>();
    myUploadRewards.forEach((r) => {
      if (r.ref_id) m.set(r.ref_id, r);
    });
    return m;
  }, [myUploadRewards]);

  return (
    <PageMotion className="space-y-8">
      {/* Greeting Banner */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-500">
            {t("dashboard.eyebrow")}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            {t("dashboard.greeting", { name: firstName })}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("dashboard.subtitle")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" size="sm" asChild>
            <Link href="/tests">
              <Award className="h-4 w-4" />
              {t("dashboard.openTests")}
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href="/library">
              <Compass className="h-4 w-4" />
              {t("dashboard.browseLibrary")}
            </Link>
          </Button>
          {(profile.role === "contributor" || profile.role === "admin") && (
            <Button size="sm" asChild>
              <Link href="/upload">
                <Upload className="h-4 w-4" />
                {t("studio.uploadLesson")}
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Animated Stat Cards */}
      <StaggerGrid className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StaggerCard>
          <Link href="/wallet" className="block h-full">
            <Card className="h-full border-border/80 bg-card/90 transition-colors hover:border-indigo-500/40">
              <CardContent className="flex items-start justify-between p-6">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">
                    Credits balance
                  </p>
                  <p className="mt-2 text-3xl font-bold tracking-tight text-foreground">
                    <CountUpNumber value={creditSummary.balance} />
                  </p>
                  <div className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
                    {creditSummary.held > 0 ? (
                      <Badge tone="warning" className="gap-1 px-2 py-0">
                        <Hourglass className="h-3 w-3" />+{creditSummary.held}{" "}
                        held
                      </Badge>
                    ) : (
                      <span>Open wallet →</span>
                    )}
                  </div>
                </div>
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-500">
                  <Coins className="h-5 w-5" />
                </span>
              </CardContent>
            </Card>
          </Link>
        </StaggerCard>

        <StaggerCard>
          <Card className="h-full border-border/80 bg-card/90">
            <CardContent className="flex items-start justify-between p-6">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Trial videos used
                </p>
                <p className="mt-2 text-3xl font-bold tracking-tight text-foreground">
                  <CountUpNumber value={trialUsed} suffix="/2" />
                </p>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {Math.max(0, 2 - trialUsed)} free trial{" "}
                  {2 - trialUsed === 1 ? "unlock" : "unlocks"} remaining
                </p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                <PlayCircle className="h-5 w-5" />
              </span>
            </CardContent>
          </Card>
        </StaggerCard>

        <StaggerCard>
          <Card className="h-full border-border/80 bg-card/90">
            <CardContent className="flex items-start justify-between p-6">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Current role
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <Badge
                    tone={profile.role === "learner" ? "brand" : "success"}
                    className="px-3 py-1 text-sm font-semibold"
                  >
                    {ROLE_LABELS[profile.role]}
                  </Badge>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {profile.education_level || "General"} ·{" "}
                  {profile.language_pref}
                </p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-500">
                <ShieldCheck className="h-5 w-5" />
              </span>
            </CardContent>
          </Card>
        </StaggerCard>
      </StaggerGrid>

      {/* Streak + Next Badge Card */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-6 p-6 md:grid-cols-2">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                  <Flame className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {userStats.current_streak}-day learning streak
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Longest: {userStats.longest_streak} days · Level {lvl.level} ({userStats.xp} XP)
                  </p>
                </div>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link href="/leaderboard">
                  <Trophy className="h-3.5 w-3.5" />
                  Leaderboard
                </Link>
              </Button>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-muted-foreground">
                <span>Level {lvl.level} progress</span>
                <span>
                  {lvl.xpIntoLevel}/{lvl.xpForLevel} XP
                </span>
              </div>
              <ProgressBar value={lvl.progressPct} />
            </div>
          </div>

          <div className="flex flex-col justify-between gap-3 border-t border-border pt-4 md:border-l md:border-t-0 md:pl-6 md:pt-0">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                  <Medal className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">
                    Next badge ({unlockedBadgeCount}/{badgeProgress.length || 10} unlocked)
                  </p>
                  <p className="text-sm font-semibold text-foreground">
                    {nextBadge ? nextBadge.name : "All 10 badges unlocked"}
                  </p>
                  {nextBadge && (
                    <p className="text-xs text-muted-foreground">
                      {nextBadge.criteria_text}
                    </p>
                  )}
                </div>
              </div>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/achievements">
                  View all
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
            {nextBadge && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-muted-foreground">
                  <span>Progress</span>
                  <span>
                    {nextBadge.current_value}/{nextBadge.target_value}
                  </span>
                </div>
                <ProgressBar
                  value={Math.round(
                    (nextBadge.current_value / Math.max(1, nextBadge.target_value)) * 100
                  )}
                />
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Assessment Status + Top-5 Contributors Leaderboard */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Live Skill Test Status Card */}
        <Card className="flex flex-col justify-between">
          <CardContent className="p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1.5">
                <Badge
                  tone={
                    passedCount > 0
                      ? "success"
                      : pendingAttempt
                        ? "warning"
                        : "brand"
                  }
                >
                  {passedCount > 0
                    ? `${passedCount} assessment${passedCount > 1 ? "s" : ""} passed`
                    : pendingAttempt
                      ? "Explanation pending review"
                      : inProgressAttempt
                        ? "Explanation video needed"
                        : "Earn +50 credits & Contributor role"}
                </Badge>
                <h2 className="text-lg font-bold text-foreground">
                  Skill Assessment Status
                </h2>
                <p className="text-sm text-muted-foreground">
                  {pendingAttempt
                    ? "An admin is reviewing your explanation clip. Check your timeline for live updates."
                    : inProgressAttempt
                      ? "You finished the MCQ portion! Record or upload your 1–3 minute explanation to complete your attempt."
                      : passedCount > 0
                        ? "You're verified to publish lessons. Take additional topic assessments to earn +50 credits each."
                        : "Pass an 8-question MCQ + 1–3 min explanation video to become a verified Contributor."}
                </p>
              </div>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-500">
                <Award className="h-6 w-6" />
              </span>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {pendingAttempt ? (
                <Button size="sm" asChild>
                  <Link
                    href={`/tests/${pendingAttempt.test_id}/explain?attempt=${pendingAttempt.id}`}
                  >
                    View review timeline
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              ) : inProgressAttempt ? (
                <Button size="sm" asChild>
                  <Link
                    href={`/tests/${inProgressAttempt.test_id}/explain?attempt=${inProgressAttempt.id}`}
                  >
                    Submit explanation video
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              ) : (
                <Button size="sm" asChild>
                  <Link href="/tests">
                    Explore skill tests
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Top-5 Contributors Leaderboard */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center justify-between text-base">
              <span className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-400" />
                Top Contributors
              </span>
              <Badge tone="outline">By credibility</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {leaderboard.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No contributors ranked yet.
              </p>
            ) : (
              leaderboard.map((entry, idx) => (
                <div
                  key={entry.user_id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-secondary/25 px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-xs font-bold text-indigo-500">
                      #{idx + 1}
                    </span>
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl brand-gradient text-[11px] font-bold text-white">
                      {getInitials(entry.full_name)}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {entry.full_name}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {entry.approved_videos}{" "}
                        {entry.approved_videos === 1 ? "lesson" : "lessons"} ·{" "}
                        {entry.total_ratings} ratings
                      </p>
                    </div>
                  </div>
                  <Badge tone="brand" className="shrink-0">
                    {entry.avg_credibility}/100
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Contributor "My Uploads" */}
      {(profile.role === "contributor" ||
        profile.role === "admin" ||
        myUploads.length > 0) && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">
                My uploads
              </h2>
              <p className="text-xs text-muted-foreground">
                Approval status and upload reward progress on your lessons.
              </p>
            </div>
            <Button size="sm" variant="outline" asChild>
              <Link href="/upload">
                <Upload className="h-3.5 w-3.5" />
                Upload new
              </Link>
            </Button>
          </div>

          {myUploads.length === 0 ? (
            <EmptyState
              icon={<Film className="h-6 w-6" />}
              title="No lessons uploaded yet"
              description="Publish your first lesson to earn +30 held credits upon approval and 70% of learner unlocks."
              action={
                <Button size="sm" asChild>
                  <Link href="/upload">Upload your first lesson</Link>
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {myUploads.map((v) => {
                const rew = rewardByVideo.get(v.id);
                return (
                  <Link
                    key={v.id}
                    href={`/video/${v.id}`}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-border/80 bg-card p-4 transition-colors hover:border-indigo-500/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 text-sm font-semibold text-foreground">
                        {v.title}
                      </p>
                      <Badge
                        tone={
                          v.status === "approved"
                            ? "success"
                            : v.status === "rejected"
                              ? "danger"
                              : "warning"
                        }
                        className="shrink-0"
                      >
                        {v.status}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        {v.language} · {formatDuration(v.duration_sec)}
                      </span>
                      {rew && (
                        <Badge
                          tone={rew.status === "released" ? "success" : "warning"}
                        >
                          +{rew.amount} {rew.status}
                        </Badge>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Your Topics */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              Your trial topics
            </h2>
            <p className="text-xs text-muted-foreground">
              Free trial unlocks apply to approved lessons in these two topics.
            </p>
          </div>
          <Link
            href="/profile"
            className="text-xs font-medium text-indigo-500 hover:text-indigo-400"
          >
            View in profile
          </Link>
        </div>

        {userTopics.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-6 w-6" />}
            title="No trial topics selected"
            description="Complete onboarding or explore the library to discover topics across boards and university streams."
            action={
              <Button size="sm" asChild>
                <Link href="/library">Explore library</Link>
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {userTopics.map(({ topic, subject, root }) => (
              <Link
                key={topic.id}
                href={`/library?category=${topic.id}`}
                className="group flex items-center justify-between gap-4 rounded-2xl border border-border/80 bg-card p-5 shadow-sm transition-all hover:border-indigo-500/40 hover:-translate-y-0.5"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl brand-gradient text-white shadow-sm">
                    <BookOpen className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground group-hover:text-indigo-500 transition-colors">
                      {topic.name}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {root?.name}
                      {subject ? ` · ${subject.name}` : ""}
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-indigo-500" />
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Continue Learning */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              Continue learning
            </h2>
            <p className="text-xs text-muted-foreground">
              Your unlocked lessons and top recommendations in your chosen
              topics.
            </p>
          </div>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/library">
              View all
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>

        {continueVideos.length === 0 ? (
          <EmptyState
            icon={<PlayCircle className="h-6 w-6" />}
            title="Start your first lesson"
            description="Browse the Skill Library to unlock your first free trial video."
            action={
              <Button size="sm" asChild>
                <Link href="/library">Go to Skill Library</Link>
              </Button>
            }
          />
        ) : (
          <StaggerGrid className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {continueVideos.map((video) => (
              <VideoCard key={video.id} video={video} />
            ))}
          </StaggerGrid>
        )}
      </section>

      {/* Recommended for You Carousel (SQL recommend_videos — works with or without LLM) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              Recommended for you
            </h2>
            <p className="text-xs text-muted-foreground">
              Ranked by your chosen topics, language preference, and peer
              credibility.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => scrollRecs(-1)}
              aria-label="Scroll recommendations left"
              className="h-8 w-8"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => scrollRecs(1)}
              aria-label="Scroll recommendations right"
              className="h-8 w-8"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button size="sm" variant="secondary" asChild>
              <Link href="/assistant">
                <MessageSquare className="h-4 w-4 text-primary" />
                Study assistant
              </Link>
            </Button>
          </div>
        </div>

        {recommendedVideos.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-6 w-6" />}
            title="All caught up!"
            description="You've already unlocked all currently matched lessons. Open the Study assistant or browse the full library."
            action={
              <Button size="sm" asChild>
                <Link href="/assistant">Open Study assistant</Link>
              </Button>
            }
          />
        ) : (
          <div
            ref={recCarouselRef}
            className="flex gap-4 overflow-x-auto pb-2 snap-x snap-mandatory"
          >
            {recommendedVideos.map((rec) => (
              <Link
                key={rec.video_id}
                href={`/video/${rec.video_id}`}
                className="group flex w-72 shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm transition-all hover:border-indigo-500/40 hover:-translate-y-1 sm:w-80"
              >
                <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                  {rec.thumbnail_url ? (
                    <img
                      src={rec.thumbnail_url}
                      alt={rec.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center brand-gradient">
                      <Play className="h-8 w-8 text-white/80" />
                    </div>
                  )}
                  <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-slate-950/80 px-2 py-0.5 text-[11px] font-medium text-white">
                    <Clock className="h-3 w-3 text-indigo-300" />
                    {formatDuration(rec.duration_sec)}
                  </span>
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <Badge tone="brand" className="mb-2 w-fit text-[11px]">
                    {rec.reason}
                  </Badge>
                  <h3 className="line-clamp-2 text-sm font-semibold text-foreground group-hover:text-indigo-500 transition-colors">
                    {rec.title}
                  </h3>
                  <p className="mt-auto pt-2 text-xs text-muted-foreground">
                    {rec.uploader_name} · {rec.category_name}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </PageMotion>
  );
}
