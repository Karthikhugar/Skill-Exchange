"use client";

import * as React from "react";
import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Coins,
  Flame,
  GraduationCap,
  Lock,
  Medal,
  PlayCircle,
  ThumbsUp,
  TrendingUp,
  Upload,
  Users,
} from "lucide-react";
import type { BadgeProgress, UserStats, XpEvent } from "@/lib/types";
import { cn, getLevelProgress } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/ui/popover";
import { CountUpNumber, PageMotion, StaggerCard, StaggerGrid } from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";
import { useT } from "@/components/providers/i18n-provider";

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  "play-circle": PlayCircle,
  "book-open": BookOpen,
  graduation: GraduationCap,
  upload: Upload,
  medal: Medal,
  "thumbs-up": ThumbsUp,
  flame: Flame,
  calendar: Calendar,
  coins: Coins,
  users: Users,
  award: Award,
};

const XP_EVENT_LABELS: Record<string, string> = {
  watch_unlock: "Lesson unlocked",
  rate_video: "Lesson rated",
  pass_test: "Skill test passed",
  upload_approved: "Uploaded lesson approved",
  daily_active: "Daily check-in",
};

const HISTORY_PAGE_SIZE = 10;

export function AchievementsView({
  stats,
  badges,
  events,
}: {
  stats: UserStats;
  badges: BadgeProgress[];
  events: XpEvent[];
}) {
  const [filter, setFilter] = React.useState<"all" | "unlocked" | "locked">(
    "all"
  );
  const [page, setPage] = React.useState(1);
  const { t } = useT();

  const lvl = getLevelProgress(stats.xp);
  const unlockedCount = badges.filter((b) => b.unlocked).length;

  const filteredBadges = React.useMemo(() => {
    if (filter === "unlocked") return badges.filter((b) => b.unlocked);
    if (filter === "locked") return badges.filter((b) => !b.unlocked);
    return badges;
  }, [badges, filter]);

  const totalPages = Math.max(1, Math.ceil(events.length / HISTORY_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageEvents = events.slice(
    (safePage - 1) * HISTORY_PAGE_SIZE,
    safePage * HISTORY_PAGE_SIZE
  );

  return (
    <PageMotion className="space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-primary">
          {t("achievements.eyebrow")}
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
          {t("achievements.title")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("achievements.subtitle")}
        </p>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-6 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Current Level
                </p>
                <p className="mt-1 text-3xl font-bold">
                  Level <CountUpNumber value={lvl.level} />
                </p>
              </div>
              <Badge tone="brand">{stats.xp.toLocaleString()} XP</Badge>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-muted-foreground">
                <span>Next level</span>
                <span>
                  {lvl.xpIntoLevel}/{lvl.xpForLevel} XP
                </span>
              </div>
              <ProgressBar value={lvl.progressPct} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between p-6">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                Activity Streak
              </p>
              <p className="mt-1 text-3xl font-bold">
                <CountUpNumber value={stats.current_streak} suffix="d" />
              </p>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Longest streak: {stats.longest_streak} days
              </p>
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <Flame className="h-5 w-5" />
            </span>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between p-6">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                Badges Earned
              </p>
              <p className="mt-1 text-3xl font-bold">
                <CountUpNumber
                  value={unlockedCount}
                  suffix={`/${badges.length}`}
                />
              </p>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {badges.length - unlockedCount} remaining to unlock
              </p>
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
              <Medal className="h-5 w-5" />
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Badge Grid */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight">Badges</h2>
          <div className="flex gap-1.5 rounded-xl border border-border bg-card p-1">
            {(["all", "unlocked", "locked"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={cn(
                  "rounded-lg px-3 py-1 text-xs font-medium capitalize transition-colors cursor-pointer",
                  filter === tab
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {filteredBadges.length === 0 ? (
          <EmptyState
            icon={<Medal className="h-6 w-6" />}
            title="No badges in this filter"
            description="Unlock lessons, rate videos, and pass skill tests to earn badges."
          />
        ) : (
          <StaggerGrid className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredBadges.map((b) => {
              const Icon = ICON_MAP[b.icon] ?? Award;
              const pct = Math.min(
                100,
                Math.round((b.current_value / Math.max(1, b.target_value)) * 100)
              );

              return (
                <StaggerCard key={b.badge_id} lift={false}>
                  <Card
                    className={cn(
                      "h-full",
                      b.unlocked
                        ? "border-primary/40"
                        : "opacity-85"
                    )}
                  >
                    <CardContent className="flex h-full flex-col gap-4 p-5">
                      <div className="flex items-start justify-between gap-3">
                        <span
                          className={cn(
                            "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                            b.unlocked
                              ? "bg-primary text-primary-foreground"
                              : "bg-secondary text-muted-foreground"
                          )}
                        >
                          <Icon className="h-5 w-5" />
                        </span>
                        {b.unlocked ? (
                          <Badge tone="success" className="gap-1">
                            <CheckCircle2 className="h-3 w-3" />
                            Unlocked
                          </Badge>
                        ) : (
                          <Badge tone="outline" className="gap-1 text-muted-foreground">
                            <Lock className="h-3 w-3" />
                            Locked
                          </Badge>
                        )}
                      </div>

                      <div>
                        <h3 className="text-sm font-bold text-foreground">
                          {b.name}
                        </h3>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {b.description}
                        </p>
                      </div>

                      <div className="mt-auto space-y-1.5 pt-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-muted-foreground">
                            {b.criteria_text}
                          </span>
                          <span className="font-semibold text-foreground tabular-nums">
                            {b.current_value}/{b.target_value}
                          </span>
                        </div>
                        <ProgressBar value={b.unlocked ? 100 : pct} />
                        {b.unlocked && b.awarded_at && (
                          <p className="text-[11px] text-muted-foreground pt-0.5">
                            Earned{" "}
                            {new Date(b.awarded_at).toLocaleDateString()}
                          </p>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </StaggerCard>
              );
            })}
          </StaggerGrid>
        )}
      </section>

      {/* XP History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <TrendingUp className="h-4 w-4 text-primary" />
            XP History ({events.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {pageEvents.length === 0 ? (
            <EmptyState
              icon={<TrendingUp className="h-6 w-6" />}
              title="No XP activity yet"
              description="Unlock a lesson, submit a rating, or complete a skill test to begin earning XP."
            />
          ) : (
            <div className="space-y-4">
              <div className="divide-y divide-border">
                {pageEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-4 py-3 text-sm"
                  >
                    <div>
                      <p className="font-medium text-foreground">
                        {XP_EVENT_LABELS[ev.type] ?? ev.type}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(ev.created_at).toLocaleString(undefined, {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                    <Badge tone="brand" className="font-semibold tabular-nums">
                      +{ev.xp} XP
                    </Badge>
                  </div>
                ))}
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-border pt-4">
                  <p className="text-xs text-muted-foreground">
                    Page {safePage} of {totalPages}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={safePage >= totalPages}
                      onClick={() =>
                        setPage((p) => Math.min(totalPages, p + 1))
                      }
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </PageMotion>
  );
}
