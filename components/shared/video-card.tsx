"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  Lock,
  Play,
  ShieldCheck,
  Star,
} from "lucide-react";
import type { EnrichedVideo } from "@/lib/types";
import { cn, formatDuration, getCredibilityMeta, getInitials } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { StaggerCard } from "@/components/shared/motion";

export function VideoCard({
  video,
  className,
}: {
  video: EnrichedVideo;
  className?: string;
}) {
  const cred = getCredibilityMeta(
    video.stats.credibility_score,
    video.stats.rating_count
  );

  const accessBadge =
    video.access_state === "unlocked" ? (
      <Badge tone="success" className="gap-1">
        <CheckCircle2 className="h-3 w-3" />
        Unlocked
      </Badge>
    ) : video.access_state === "trial_eligible" ? (
      <Badge tone="brand" className="gap-1">
        Free trial
      </Badge>
    ) : (
      <Badge tone="outline" className="gap-1 text-muted-foreground">
        <Lock className="h-3 w-3" />
        10 cr
      </Badge>
    );

  return (
    <StaggerCard className={cn("h-full", className)}>
      <Link
        href={`/video/${video.id}`}
        prefetch={false}
        className="glass-panel group flex h-full flex-col overflow-hidden rounded-2xl border transition-[border-color,box-shadow] duration-250 ease-out hover:border-primary/50 hover:shadow-xl"
      >
        <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
          {video.thumbnail_url ? (
            <img
              src={video.thumbnail_url}
              alt={video.title}
              className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.05]"
              loading="lazy"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-primary">
              <Play className="h-10 w-10 text-white/90" />
            </div>
          )}

          <div className="absolute inset-0 bg-slate-950/0 transition-colors duration-250 ease-out group-hover:bg-slate-950/25" />

          <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
            <span className="rounded-lg border border-white/15 bg-slate-950/55 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-md">
              {video.language}
            </span>
          </div>

          <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1 rounded-lg border border-white/15 bg-slate-950/60 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-md">
            <Clock className="h-3 w-3 text-slate-300" />
            {formatDuration(video.duration_sec)}
          </div>

          <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-200 ease-out group-hover:opacity-100">
            <span className="flex h-12 w-12 scale-90 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform duration-200 ease-out group-hover:scale-100">
              <Play className="h-5 w-5 fill-current ml-0.5" />
            </span>
          </div>
        </div>

        <div className="flex flex-1 flex-col p-4">
          {video.root && video.category && (
            <p className="mb-1.5 truncate text-[11px] font-semibold uppercase tracking-wide text-primary">
              {video.root.name}
              {video.subject ? ` · ${video.subject.name}` : ""} ·{" "}
              {video.category.name}
            </p>
          )}

          <h3 className="line-clamp-2 text-[15px] font-bold leading-snug text-foreground group-hover:text-primary transition-colors">
            {video.title}
          </h3>

          <div className="mt-2.5 flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary text-[10px] font-bold text-foreground">
              {getInitials(video.uploader?.full_name || "Contributor")}
            </span>
            <p className="truncate text-xs text-muted-foreground">
              {video.uploader?.full_name || "Verified Contributor"}
            </p>
          </div>

          <div className="mt-auto pt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-border">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                {video.stats.rating_count > 0
                  ? video.stats.avg_rating.toFixed(1)
                  : "—"}
                <span className="font-normal text-muted-foreground">
                  ({video.stats.rating_count})
                </span>
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium",
                  cred.badgeClass
                )}
              >
                <ShieldCheck className="h-3 w-3" />
                {cred.label}
              </span>
            </div>

            {accessBadge}
          </div>
        </div>
      </Link>
    </StaggerCard>
  );
}
