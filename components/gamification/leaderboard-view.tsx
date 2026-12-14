"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, Minus, Trophy } from "lucide-react";
import type { XpLeaderboardRow } from "@/lib/types";
import { cn, getInitials } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageMotion } from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";
import { useT } from "@/components/providers/i18n-provider";

function RankChange({ delta }: { delta: number }) {
  if (delta > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
        <ArrowUp className="h-3.5 w-3.5" />
        {delta}
      </span>
    );
  }
  if (delta < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
        <ArrowDown className="h-3.5 w-3.5" />
        {Math.abs(delta)}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center text-xs text-muted-foreground">
      <Minus className="h-3.5 w-3.5" />
    </span>
  );
}

export function LeaderboardView({
  currentUserId,
  weeklyRows,
  allTimeRows,
  myWeekly,
  myAllTime,
}: {
  currentUserId: string;
  weeklyRows: XpLeaderboardRow[];
  allTimeRows: XpLeaderboardRow[];
  myWeekly: XpLeaderboardRow | null;
  myAllTime: XpLeaderboardRow | null;
}) {
  const [tab, setTab] = React.useState<"weekly" | "alltime">("weekly");
  const { t } = useT();

  const rows = tab === "weekly" ? weeklyRows : allTimeRows;
  const myRow = tab === "weekly" ? myWeekly : myAllTime;
  const inTop20 = rows.some((r) => r.user_id === currentUserId);

  return (
    <PageMotion className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            {t("leaderboard.eyebrow")}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            {t("leaderboard.title")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("leaderboard.subtitle")}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Leaderboard timeframe"
          className="flex gap-1.5 rounded-xl border border-border bg-card p-1 w-fit"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "weekly"}
            onClick={() => setTab("weekly")}
            className={cn(
              "rounded-lg px-4 py-1.5 text-sm font-medium transition-colors cursor-pointer",
              tab === "weekly"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {t("leaderboard.weekly")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "alltime"}
            onClick={() => setTab("alltime")}
            className={cn(
              "rounded-lg px-4 py-1.5 text-sm font-medium transition-colors cursor-pointer",
              tab === "alltime"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {t("leaderboard.allTime")}
          </button>
        </div>
      </div>

      {myRow && (
        <Card className="border-primary/40">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-3">
              <Badge tone="brand" className="px-2.5 py-1 text-xs font-bold">
                {t("leaderboard.yourRank")}: #{myRow.rank}
              </Badge>
              <span className="text-sm font-semibold text-foreground">
                {myRow.full_name}
              </span>
              <span className="text-xs text-muted-foreground">
                Level {myRow.level}
              </span>
            </div>
            <div className="flex items-center gap-4">
              <RankChange delta={myRow.rank_change} />
              <span className="text-sm font-bold text-primary tabular-nums">
                {myRow.xp.toLocaleString()} XP
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-0">
          {rows.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Trophy className="h-6 w-6" />}
                title="No rankings yet"
                description="Earn XP by unlocking lessons, rating videos, or passing skill tests."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="py-3.5 pl-6 pr-3 w-20">Rank</th>
                    <th className="py-3.5 px-3">Learner</th>
                    <th className="py-3.5 px-3">Level</th>
                    <th className="py-3.5 px-3">Change</th>
                    <th className="py-3.5 pl-3 pr-6 text-right">
                      {tab === "weekly" ? "7d XP" : "Total XP"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((row) => {
                    const isMe = row.user_id === currentUserId;
                    return (
                      <tr
                        key={row.user_id}
                        className={cn(
                          "transition-colors",
                          isMe
                            ? "bg-indigo-50/80 dark:bg-indigo-500/15"
                            : "hover:bg-secondary/40"
                        )}
                      >
                        <td className="py-3.5 pl-6 pr-3 font-bold tabular-nums">
                          <span
                            className={cn(
                              "inline-flex h-7 w-7 items-center justify-center rounded-lg text-xs",
                              row.rank === 1
                                ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                : row.rank <= 3
                                  ? "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                                  : "text-muted-foreground"
                            )}
                          >
                            #{row.rank}
                          </span>
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="flex items-center gap-3">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-xs font-bold text-foreground">
                              {getInitials(row.full_name)}
                            </span>
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="truncate font-semibold text-foreground">
                                {row.full_name || "Learner"}
                              </span>
                              {isMe && (
                                <Badge tone="brand" className="text-[10px]">
                                  You
                                </Badge>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-3">
                          <Badge tone="outline">Lv {row.level}</Badge>
                        </td>
                        <td className="py-3.5 px-3">
                          <RankChange delta={row.rank_change} />
                        </td>
                        <td className="py-3.5 pl-3 pr-6 text-right font-bold tabular-nums text-foreground">
                          {row.xp.toLocaleString()} XP
                        </td>
                      </tr>
                    );
                  })}
                  {myRow && !inTop20 && (
                    <tr className="bg-indigo-50/80 dark:bg-indigo-500/15 border-t-2 border-primary/30">
                      <td className="py-3.5 pl-6 pr-3 font-bold tabular-nums">
                        #{myRow.rank}
                      </td>
                      <td className="py-3.5 px-3 font-semibold">
                        {myRow.full_name}{" "}
                        <Badge tone="brand" className="ml-1 text-[10px]">
                          You
                        </Badge>
                      </td>
                      <td className="py-3.5 px-3">
                        <Badge tone="outline">Lv {myRow.level}</Badge>
                      </td>
                      <td className="py-3.5 px-3">
                        <RankChange delta={myRow.rank_change} />
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right font-bold tabular-nums">
                        {myRow.xp.toLocaleString()} XP
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </PageMotion>
  );
}
