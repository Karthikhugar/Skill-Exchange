"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowUpDown,
  BarChart3,
  Clock,
  Coins,
  ExternalLink,
  Eye,
  Film,
  Search,
  Star,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { useT } from "@/components/providers/i18n-provider";
import type {
  ContributorAnalytics,
  ContributorVideoAnalytics,
} from "@/lib/types";
import { cn, formatDuration, getCredibilityMeta } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Skeleton } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { CountUpNumber, PageMotion } from "@/components/shared/motion";
import { EmptyState, ErrorState } from "@/components/shared/data-states";

const ViewsPerDayChart = dynamic(
  () => import("./studio-charts").then((m) => m.ViewsPerDayChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full rounded-xl" /> }
);
const RatingDistributionChart = dynamic(
  () => import("./studio-charts").then((m) => m.RatingDistributionChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full rounded-xl" /> }
);
const EarningsPerWeekChart = dynamic(
  () => import("./studio-charts").then((m) => m.EarningsPerWeekChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full rounded-xl" /> }
);
const VideoMiniViewsChart = dynamic(
  () => import("./studio-charts").then((m) => m.VideoMiniViewsChart),
  { ssr: false, loading: () => <Skeleton className="h-44 w-full rounded-xl" /> }
);

function formatWatchTime(seconds: number): string {
  if (!seconds || seconds < 60) return `${Math.max(0, Math.round(seconds))}s`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

type SortKey = "views" | "watch_seconds" | "avg_rating" | "credits_earned" | "created_at";

export function StudioView({
  userId,
  initialAnalytics,
}: {
  userId: string;
  initialAnalytics: ContributorAnalytics;
}) {
  const [analytics, setAnalytics] =
    React.useState<ContributorAnalytics>(initialAnalytics);
  const [days, setDays] = React.useState<number>(initialAnalytics.days || 30);
  const [loadingRange, setLoadingRange] = React.useState(false);
  const [rangeError, setRangeError] = React.useState<string | null>(null);

  const [query, setQuery] = React.useState("");
  const [sortBy, setSortBy] = React.useState<SortKey>("views");
  const [sortDir, setSortDir] = React.useState<"desc" | "asc">("desc");
  const [selectedVideo, setSelectedVideo] =
    React.useState<ContributorVideoAnalytics | null>(null);
  const { t } = useT();

  const loadRange = React.useCallback(
    async (nextDays: number) => {
      setDays(nextDays);
      setLoadingRange(true);
      setRangeError(null);
      try {
        const supabase = createClient();
        const { data, error } = await supabase.rpc("contributor_analytics", {
          p_user_id: userId,
          p_days: nextDays,
        });
        if (error) throw error;
        if (data) {
          setAnalytics(data as ContributorAnalytics);
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Could not load analytics";
        setRangeError(msg);
        toast.error(msg);
      } finally {
        setLoadingRange(false);
      }
    },
    [userId]
  );

  const toggleSort = (key: SortKey) => {
    if (sortBy === key) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(key);
      setSortDir("desc");
    }
  };

  const sortedVideos = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = analytics.videos.filter(
      (v) =>
        !q ||
        v.title.toLowerCase().includes(q) ||
        v.language.toLowerCase().includes(q)
    );
    return [...list].sort((a, b) => {
      const mul = sortDir === "desc" ? -1 : 1;
      if (sortBy === "created_at") {
        return (
          mul *
          (new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
        );
      }
      return mul * (Number(a[sortBy]) - Number(b[sortBy]));
    });
  }, [analytics.videos, query, sortBy, sortDir]);

  const s = analytics.summary;

  return (
    <PageMotion className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-500">
            {t("studio.eyebrow")}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            {t("studio.title")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("studio.subtitle")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-border bg-card p-1">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => loadRange(d)}
                disabled={loadingRange}
                className={cn(
                  "rounded-lg px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                  days === d
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {d}d
              </button>
            ))}
          </div>
          <Button size="sm" asChild>
            <Link href="/upload">
              <Upload className="h-4 w-4" />
              {t("studio.uploadLesson")}
            </Link>
          </Button>
        </div>
      </div>

      {rangeError && (
        <ErrorState
          title="Could not refresh analytics"
          message={rangeError}
          onRetry={() => loadRange(days)}
        />
      )}

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{t("studio.totalViews")} ({days}d: {s.period_views})</span>
              <Eye className="h-4 w-4 text-indigo-500" />
            </div>
            <p className="mt-2 text-2xl font-bold tracking-tight">
              <CountUpNumber value={s.total_views} />
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {s.approved_videos} approved of {s.total_videos} lessons
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{t("studio.watchTime")}</span>
              <Clock className="h-4 w-4 text-indigo-500" />
            </div>
            <p className="mt-2 text-2xl font-bold tracking-tight">
              {formatWatchTime(s.total_watch_seconds)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {formatWatchTime(s.period_watch_seconds)} in last {days} days
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{t("studio.avgRating")}</span>
              <Star className="h-4 w-4 text-amber-500" />
            </div>
            <p className="mt-2 text-2xl font-bold tracking-tight">
              {s.total_ratings > 0 ? Number(s.avg_rating).toFixed(2) : "—"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Across {s.total_ratings} verified rating{s.total_ratings === 1 ? "" : "s"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{t("studio.creditsEarned")}</span>
              <Coins className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="mt-2 text-2xl font-bold tracking-tight">
              <CountUpNumber value={s.credits_earned} />
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {s.credits_held > 0
                ? `+${s.credits_held} held pending ratings`
                : "Released from unlocks & rewards"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Empty state if contributor has 0 lessons */}
      {analytics.videos.length === 0 ? (
        <EmptyState
          icon={<Film className="h-6 w-6" />}
          title="No lessons uploaded yet"
          description="Publish your first lesson to start tracking views, watch time, peer ratings, and credit earnings."
          action={
            <Button asChild>
              <Link href="/upload">
                <Upload className="h-4 w-4" />
                Upload your first lesson
              </Link>
            </Button>
          }
        />
      ) : (
        <>
          {/* Charts Grid */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="lg:col-span-2">
              <CardContent className="p-6">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold">
                      {t("studio.viewsPerDay")} ({days}d)
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Learner playback sessions (excludes your own previews)
                    </p>
                  </div>
                  <BarChart3 className="h-4 w-4 text-muted-foreground" />
                </div>
                <ViewsPerDayChart data={analytics.views_by_day} />
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-6">
                <div className="mb-4">
                  <h2 className="text-base font-semibold">
                    {t("studio.ratingDist")}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Breakdown of 1–5 star ratings across all your lessons
                  </p>
                </div>
                <RatingDistributionChart data={analytics.rating_distribution} />
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-6">
                <div className="mb-4">
                  <h2 className="text-base font-semibold">
                    {t("studio.earningsPerWeek")}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Released upload rewards and 70% learner unlock earnings
                  </p>
                </div>
                <EarningsPerWeekChart data={analytics.earnings_by_week} />
              </CardContent>
            </Card>
          </div>

          {/* Top Videos Table */}
          <Card>
            <CardContent className="p-6 space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-semibold">{t("studio.topVideos")}</h2>
                  <p className="text-xs text-muted-foreground">
                    Select any lesson to open per-video views and rating
                    drill-down.
                  </p>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter your lessons..."
                    aria-label="Filter lessons"
                    className="pl-9"
                  />
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[740px] text-left text-sm">
                  <thead className="border-b border-border bg-secondary/40 text-xs uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Lesson</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">
                        <button
                          type="button"
                          onClick={() => toggleSort("views")}
                          className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                        >
                          Views <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-4 py-3 font-semibold">
                        <button
                          type="button"
                          onClick={() => toggleSort("watch_seconds")}
                          className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                        >
                          Watch Time <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-4 py-3 font-semibold">
                        <button
                          type="button"
                          onClick={() => toggleSort("avg_rating")}
                          className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                        >
                          Rating <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-4 py-3 font-semibold">
                        <button
                          type="button"
                          onClick={() => toggleSort("credits_earned")}
                          className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                        >
                          Credits <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-4 py-3 text-right font-semibold">
                        Details
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {sortedVideos.map((v) => {
                      const cred = getCredibilityMeta(
                        v.credibility_score,
                        v.rating_count
                      );
                      return (
                        <tr
                          key={v.id}
                          onClick={() => setSelectedVideo(v)}
                          className="cursor-pointer transition-colors hover:bg-secondary/30"
                        >
                          <td className="px-4 py-3">
                            <p className="font-medium text-foreground line-clamp-1">
                              {v.title}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {v.language} · {formatDuration(v.duration_sec)}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <Badge
                              tone={
                                v.status === "approved"
                                  ? "success"
                                  : v.status === "rejected"
                                    ? "danger"
                                    : "warning"
                              }
                              className="capitalize"
                            >
                              {v.status}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 font-semibold">{v.views}</td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {formatWatchTime(v.watch_seconds)}
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex items-center gap-1 font-medium">
                              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                              {v.rating_count > 0
                                ? Number(v.avg_rating).toFixed(1)
                                : "—"}
                            </span>
                            <span className="ml-1.5 text-xs text-muted-foreground">
                              ({v.rating_count} · {cred.label})
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                              +{v.credits_earned}
                            </span>
                            {v.credits_held > 0 && (
                              <span className="ml-1 text-xs text-amber-600 dark:text-amber-400">
                                ({v.credits_held} held)
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedVideo(v);
                              }}
                            >
                              {t("studio.inspect")}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {/* Per-Video Drill-Down Dialog */}
      <Dialog
        open={Boolean(selectedVideo)}
        onOpenChange={(o) => !o && setSelectedVideo(null)}
      >
        <DialogContent className="max-w-2xl">
          <DialogTitle>{selectedVideo?.title}</DialogTitle>
          <DialogDescription>
            Per-video performance across views, watch duration, and ratings.
          </DialogDescription>
          {selectedVideo && (
            <div className="mt-4 space-y-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-border bg-secondary/30 p-3">
                  <p className="text-[11px] text-muted-foreground">Views</p>
                  <p className="mt-0.5 text-lg font-bold">
                    {selectedVideo.views}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-secondary/30 p-3">
                  <p className="text-[11px] text-muted-foreground">Avg Watch</p>
                  <p className="mt-0.5 text-lg font-bold">
                    {formatWatchTime(selectedVideo.avg_watch_seconds)}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-secondary/30 p-3">
                  <p className="text-[11px] text-muted-foreground">Avg Rating</p>
                  <p className="mt-0.5 text-lg font-bold">
                    {selectedVideo.rating_count > 0
                      ? Number(selectedVideo.avg_rating).toFixed(2)
                      : "—"}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-secondary/30 p-3">
                  <p className="text-[11px] text-muted-foreground">Credits</p>
                  <p className="mt-0.5 text-lg font-bold text-emerald-600 dark:text-emerald-400">
                    +{selectedVideo.credits_earned}
                  </p>
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Views (Last 14 Days)
                </p>
                <VideoMiniViewsChart data={selectedVideo.daily_views} />
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Star Ratings Breakdown
                </p>
                <div className="space-y-1.5">
                  {[...selectedVideo.rating_breakdown].reverse().map((row) => {
                    const pct =
                      selectedVideo.rating_count > 0
                        ? Math.round(
                            (row.count / selectedVideo.rating_count) * 100
                          )
                        : 0;
                    return (
                      <div
                        key={row.star}
                        className="flex items-center gap-3 text-xs"
                      >
                        <span className="w-12 font-medium text-muted-foreground">
                          {row.star} star{row.star === 1 ? "" : "s"}
                        </span>
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-secondary">
                          <div
                            className="h-full rounded-full bg-amber-400"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="w-8 text-right font-mono text-muted-foreground">
                          {row.count}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setSelectedVideo(null)}>
                  Close
                </Button>
                <Button asChild>
                  <Link href={`/video/${selectedVideo.id}`}>
                    Open video page
                    <ExternalLink className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </PageMotion>
  );
}
