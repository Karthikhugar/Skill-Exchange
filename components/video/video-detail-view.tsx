"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  BookmarkPlus,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Gauge,
  Globe,
  Hourglass,
  ListPlus,
  Lock,
  MessageSquare,
  Play,
  Plus,
  ShieldCheck,
  Star,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { useAssistantDrawer } from "@/components/assistant/assistant-context";
import type {
  CreditTransaction,
  EnrichedVideo,
  PlaylistWithCount,
} from "@/lib/types";
import {
  cn,
  formatDuration,
  getCredibilityMeta,
  getInitials,
  ROLE_LABELS,
} from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Skeleton } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  ProgressBar,
} from "@/components/ui/popover";
import { PageMotion, StaggerGrid } from "@/components/shared/motion";
import { VideoCard } from "@/components/shared/video-card";
import { ErrorState } from "@/components/shared/data-states";
import { useT } from "@/components/providers/i18n-provider";

const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 2];

export function VideoDetailView({
  video: initialVideo,
  userId,
  initialUserRating,
  initialPlaylists,
  relatedVideos,
  trialUsedCount,
  isInUserTopics,
  userBalance: initialBalance,
  unlockCost,
  releaseMinAvg,
  releaseMinCount,
  ownerUploadReward,
}: {
  video: EnrichedVideo;
  userId: string;
  initialUserRating: number | null;
  initialPlaylists: PlaylistWithCount[];
  relatedVideos: EnrichedVideo[];
  trialUsedCount: number;
  isInUserTopics: boolean;
  userBalance: number;
  unlockCost: number;
  releaseMinAvg: number;
  releaseMinCount: number;
  ownerUploadReward: CreditTransaction | null;
}) {
  const prefersReduced = useReducedMotion();
  const { openWithContext } = useAssistantDrawer();
  const { t } = useT();
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const [video, setVideo] = React.useState(initialVideo);
  const [hasAccess, setHasAccess] = React.useState(
    initialVideo.access_state === "unlocked"
  );
  const [trialsUsed, setTrialsUsed] = React.useState(trialUsedCount);
  const [balance, setBalance] = React.useState(initialBalance);
  const [unlocking, setUnlocking] = React.useState(false);
  const [creditConfirmOpen, setCreditConfirmOpen] = React.useState(false);
  const [justUnlockedBanner, setJustUnlockedBanner] = React.useState(false);

  const router = useRouter();
  const [playUrl, setPlayUrl] = React.useState<string | null>(null);
  const [loadingUrl, setLoadingUrl] = React.useState(false);
  const [urlError, setUrlError] = React.useState<string | null>(null);
  const [playbackSpeed, setPlaybackSpeed] = React.useState<number>(1);

  const [userRating, setUserRating] = React.useState<number | null>(
    initialUserRating
  );
  const [hoverRating, setHoverRating] = React.useState<number>(0);
  const [savingRating, setSavingRating] = React.useState(false);

  const [playlists, setPlaylists] =
    React.useState<PlaylistWithCount[]>(initialPlaylists);
  const [newPlaylistName, setNewPlaylistName] = React.useState("");
  const [creatingPlaylist, setCreatingPlaylist] = React.useState(false);

  const trialsLeft = Math.max(0, 2 - trialsUsed);
  const canUseTrial = !hasAccess && isInUserTopics && trialsLeft > 0;
  const canAfford = balance >= unlockCost;
  const isOwner = video.uploader_id === userId;

  const fetchPlayUrl = React.useCallback(async () => {
    setLoadingUrl(true);
    setUrlError(null);
    try {
      const res = await fetch(`/api/videos/${video.id}/play`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load video stream");
      setPlayUrl(data.url);
    } catch (err) {
      setUrlError(
        err instanceof Error ? err.message : "Failed to load video stream."
      );
    } finally {
      setLoadingUrl(false);
    }
  }, [video.id]);

  React.useEffect(() => {
    if (hasAccess) {
      fetchPlayUrl();
    }
  }, [hasAccess, fetchPlayUrl]);

  React.useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed, playUrl]);

  // Playback view recording + 15-second heartbeat (skip uploader's own views)
  const sessionIdRef = React.useRef<string>("");
  const watchedSecRef = React.useRef<number>(0);
  const playStartedAtRef = React.useRef<number | null>(null);
  const hasPlayedRef = React.useRef<boolean>(false);
  const heartbeatTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(
    null
  );

  React.useEffect(() => {
    sessionIdRef.current =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    watchedSecRef.current = 0;
    playStartedAtRef.current = null;
    hasPlayedRef.current = false;
  }, [video.id]);

  const flushViewHeartbeat = React.useCallback(() => {
    if (isOwner || !hasAccess || !sessionIdRef.current) return;
    if (playStartedAtRef.current !== null) {
      const elapsed = (Date.now() - playStartedAtRef.current) / 1000;
      if (elapsed > 0) {
        watchedSecRef.current += elapsed;
      }
      playStartedAtRef.current = Date.now();
    }
    const seconds = Math.max(0, Math.round(watchedSecRef.current));
    const supabase = createClient();
    void supabase.rpc("record_video_view", {
      p_video_id: video.id,
      p_session_id: sessionIdRef.current,
      p_watched_seconds: seconds,
    });
  }, [isOwner, hasAccess, video.id]);

  const stopHeartbeatLoop = React.useCallback(
    (flush: boolean) => {
      if (heartbeatTimerRef.current) {
        clearInterval(heartbeatTimerRef.current);
        heartbeatTimerRef.current = null;
      }
      if (flush && hasPlayedRef.current) {
        flushViewHeartbeat();
      }
      playStartedAtRef.current = null;
    },
    [flushViewHeartbeat]
  );

  const handleVideoPlay = React.useCallback(() => {
    if (isOwner || !hasAccess) return;
    hasPlayedRef.current = true;
    playStartedAtRef.current = Date.now();
    flushViewHeartbeat();
    if (!heartbeatTimerRef.current) {
      heartbeatTimerRef.current = setInterval(() => {
        flushViewHeartbeat();
      }, 15_000);
    }
  }, [isOwner, hasAccess, flushViewHeartbeat]);

  React.useEffect(() => {
    return () => {
      stopHeartbeatLoop(true);
    };
  }, [stopHeartbeatLoop]);

  const handleUseTrial = async () => {
    setUnlocking(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("video_access").insert({
        user_id: userId,
        video_id: video.id,
        via: "trial",
      });
      if (error) throw error;
      setHasAccess(true);
      setTrialsUsed((c) => c + 1);
      setVideo((prev) => ({
        ...prev,
        access_state: "unlocked",
        access_via: "trial",
      }));
      toast.success("Lesson unlocked with your free trial (+5 XP)");
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Could not unlock with free trial.";
      toast.error(msg);
    } finally {
      setUnlocking(false);
    }
  };

  const handleUnlockWithCredits = async () => {
    setUnlocking(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("unlock_video", {
        p_video_id: video.id,
      });
      if (error) throw error;

      if (typeof data?.balance === "number") {
        setBalance(data.balance);
      }
      setCreditConfirmOpen(false);
      setHasAccess(true);
      setJustUnlockedBanner(true);
      setVideo((prev) => ({
        ...prev,
        access_state: "unlocked",
        access_via: "credits",
      }));
      toast.success(
        `Lesson unlocked for ${unlockCost} credits (+5 XP). Balance: ${data?.balance ?? balance - unlockCost}`
      );
      setTimeout(() => setJustUnlockedBanner(false), 3500);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Could not unlock lesson with credits."
      );
    } finally {
      setUnlocking(false);
    }
  };

  const handleRate = async (stars: number) => {
    const previous = userRating;
    setUserRating(stars);
    setSavingRating(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("video_ratings").upsert(
        {
          user_id: userId,
          video_id: video.id,
          rating: stars,
          created_at: new Date().toISOString(),
        },
        { onConflict: "user_id,video_id" }
      );
      if (error) throw error;

      const { data: freshStats } = await supabase
        .from("video_stats")
        .select("*")
        .eq("video_id", video.id)
        .maybeSingle();

      if (freshStats) {
        setVideo((prev) => ({
          ...prev,
          stats: {
            video_id: video.id,
            avg_rating: Number(freshStats.avg_rating ?? 0),
            rating_count: Number(freshStats.rating_count ?? 0),
            credibility_score: Number(freshStats.credibility_score ?? 0),
          },
        }));
      }
      toast.success(
        previous
          ? `Updated rating to ${stars} ${stars === 1 ? "star" : "stars"}`
          : `Rated ${stars} ${stars === 1 ? "star" : "stars"} (+2 XP)`
      );
    } catch (err) {
      setUserRating(previous);
      toast.error(
        err instanceof Error ? err.message : "Could not save your rating."
      );
    } finally {
      setSavingRating(false);
    }
  };

  const handleTogglePlaylist = async (playlist: PlaylistWithCount) => {
    const exists = playlist.video_ids.includes(video.id);
    setPlaylists((prev) =>
      prev.map((p) =>
        p.id === playlist.id
          ? {
              ...p,
              video_ids: exists
                ? p.video_ids.filter((id) => id !== video.id)
                : [...p.video_ids, video.id],
            }
          : p
      )
    );

    try {
      const supabase = createClient();
      if (exists) {
        const { error } = await supabase
          .from("playlist_items")
          .delete()
          .eq("playlist_id", playlist.id)
          .eq("video_id", video.id);
        if (error) throw error;
        toast.success(`Removed from "${playlist.name}"`);
      } else {
        const { error } = await supabase.from("playlist_items").insert({
          playlist_id: playlist.id,
          video_id: video.id,
        });
        if (error) throw error;
        toast.success(`Saved to "${playlist.name}"`);
      }
    } catch (err) {
      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === playlist.id
            ? {
                ...p,
                video_ids: exists
                  ? [...p.video_ids, video.id]
                  : p.video_ids.filter((id) => id !== video.id),
              }
            : p
        )
      );
      toast.error(
        err instanceof Error ? err.message : "Could not update playlist."
      );
    }
  };

  const handleQuickCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPlaylistName.trim();
    if (!trimmed) return;
    setCreatingPlaylist(true);
    try {
      const supabase = createClient();
      const { data: created, error } = await supabase
        .from("playlists")
        .insert({ user_id: userId, name: trimmed })
        .select("*")
        .single();
      if (error || !created) throw error || new Error("Creation failed");

      const { error: itemErr } = await supabase.from("playlist_items").insert({
        playlist_id: created.id,
        video_id: video.id,
      });
      if (itemErr) throw itemErr;

      setPlaylists((prev) => [
        { ...created, video_ids: [video.id] },
        ...prev,
      ]);
      setNewPlaylistName("");
      toast.success(`Created "${trimmed}" and saved video`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to create playlist."
      );
    } finally {
      setCreatingPlaylist(false);
    }
  };

  const cred = getCredibilityMeta(
    video.stats.credibility_score,
    video.stats.rating_count
  );

  const savedInCount = playlists.filter((p) =>
    p.video_ids.includes(video.id)
  ).length;

  const ratingProgressPct = Math.min(
    100,
    Math.round((video.stats.rating_count / Math.max(1, releaseMinCount)) * 100)
  );

  return (
    <PageMotion className="space-y-8">
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link href="/library">
            <ArrowLeft className="h-4 w-4" />
            {t("video.backToLibrary")}
          </Link>
        </Button>
      </div>

      {/* Contributor Held -> Released Progress Banner */}
      {isOwner && ownerUploadReward && (
        <Card
          className={cn(
            ownerUploadReward.status === "released"
              ? "border-emerald-500/30 bg-emerald-500/5"
              : "border-amber-500/30 bg-amber-500/5"
          )}
        >
          <CardContent className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {ownerUploadReward.status === "released" ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                ) : (
                  <Hourglass className="h-4 w-4 text-amber-500" />
                )}
                <p className="text-sm font-semibold">
                  {ownerUploadReward.status === "released"
                    ? `Upload reward released (+${ownerUploadReward.amount} credits)`
                    : `Held upload reward (+${ownerUploadReward.amount} credits)`}
                </p>
              </div>
              <Badge
                tone={
                  ownerUploadReward.status === "released"
                    ? "success"
                    : "warning"
                }
              >
                {video.stats.rating_count}/{releaseMinCount} ratings · avg{" "}
                {video.stats.avg_rating.toFixed(1)} (min {releaseMinAvg}★)
              </Badge>
            </div>
            {ownerUploadReward.status === "held" && (
              <ProgressBar value={ratingProgressPct} />
            )}
          </CardContent>
        </Card>
      )}

      {justUnlockedBanner && (
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-600 dark:text-emerald-300"
        >
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          Unlocked permanently! Enjoy your lesson.
        </motion.div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_340px]">
        {/* Left Main Column */}
        <div className="space-y-6">
          {/* Video Player / Access Gate */}
          <div className="overflow-hidden rounded-2xl border border-border/80 bg-slate-950 shadow-xl">
            {hasAccess ? (
              <div className="space-y-0">
                <div className="relative aspect-video w-full bg-black">
                  {loadingUrl ? (
                    <Skeleton className="h-full w-full rounded-none" />
                  ) : urlError ? (
                    <div className="flex h-full items-center justify-center p-6">
                      <ErrorState
                        title="Playback error"
                        message={urlError}
                        onRetry={fetchPlayUrl}
                        className="border-none bg-transparent"
                      />
                    </div>
                  ) : playUrl ? (
                    <video
                      ref={videoRef}
                      src={playUrl}
                      poster={video.thumbnail_url || undefined}
                      controls
                      controlsList="nodownload"
                      playsInline
                      onPlay={handleVideoPlay}
                      onPause={() => stopHeartbeatLoop(true)}
                      onEnded={() => stopHeartbeatLoop(true)}
                      className="h-full w-full"
                    />
                  ) : null}
                </div>

                {/* Speed Controls Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-slate-900/90 px-4 py-2.5 text-xs text-slate-300">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    <span>
                      Unlocked{" "}
                      {video.access_via === "trial"
                        ? "via Free Trial"
                        : video.access_via === "credits"
                          ? "via Credits"
                          : "(Creator Preview)"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Gauge className="h-3.5 w-3.5 text-indigo-400" />
                    <span className="text-slate-400 mr-1">{t("video.speed")}:</span>
                    {PLAYBACK_SPEEDS.map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => setPlaybackSpeed(spd)}
                        className={cn(
                          "rounded-lg px-2 py-1 text-xs font-medium transition-colors cursor-pointer",
                          playbackSpeed === spd
                            ? "brand-gradient text-white"
                            : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                        )}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              /* Blurred Access Gate Overlay */
              <div className="relative aspect-video w-full overflow-hidden">
                {video.thumbnail_url && (
                  <img
                    src={video.thumbnail_url}
                    alt=""
                    aria-hidden
                    className="h-full w-full scale-110 object-cover blur-md brightness-50"
                  />
                )}
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/65 p-6 text-center backdrop-blur-sm">
                  <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-md">
                    {canUseTrial ? (
                      <Play className="h-6 w-6" />
                    ) : (
                      <Lock className="h-6 w-6" />
                    )}
                  </span>

                  <h2 className="text-lg font-bold text-white sm:text-xl">
                    {canUseTrial
                      ? "Unlock this lesson with your free trial"
                      : `Unlock this lesson for ${unlockCost} credits`}
                  </h2>
                  <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-300 sm:text-sm">
                    {canUseTrial
                      ? `This video matches one of your chosen trial topics. You have ${trialsLeft} of 2 free trial unlocks left.`
                      : canAfford
                        ? `Your current wallet balance is ${balance} credits. Unlocking gives permanent access and directly rewards the teacher.`
                        : `You need ${unlockCost} credits to unlock this lesson (current balance: ${balance}). Earn credits by passing a skill test or grab a demo pack.`}
                  </p>

                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    {canUseTrial && (
                      <Button
                        size="lg"
                        loading={unlocking}
                        onClick={handleUseTrial}
                      >
                        <Play className="h-4 w-4" />
                        {t("video.useFreeTrial", { left: trialsLeft })}
                      </Button>
                    )}

                    {canAfford ? (
                      <Button
                        size="lg"
                        variant={canUseTrial ? "secondary" : "primary"}
                        onClick={() => setCreditConfirmOpen(true)}
                      >
                        <Coins className="h-4 w-4" />
                        {t("video.unlockFor", { cost: unlockCost })}
                      </Button>
                    ) : (
                      <Button
                        size="lg"
                        variant={canUseTrial ? "secondary" : "primary"}
                        asChild
                      >
                        <Link href="/wallet">
                          <Wallet className="h-4 w-4" />
                          Buy credits (balance: {balance})
                        </Link>
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Metadata & Actions */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {video.root && <Badge tone="brand">{video.root.name}</Badge>}
              {video.subject && (
                <Badge tone="outline">{video.subject.name}</Badge>
              )}
              {video.category && (
                <Badge tone="outline">{video.category.name}</Badge>
              )}
              <Badge tone="default" className="gap-1">
                <Globe className="h-3 w-3" />
                {video.language}
              </Badge>
              <Badge tone="default" className="gap-1">
                <Clock className="h-3 w-3" />
                {formatDuration(video.duration_sec)}
              </Badge>
            </div>

            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                {video.title}
              </h1>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    openWithContext({
                      prefill: `Explain the core concepts and give a practice example for: ${video.title}`,
                      videoContext: {
                        id: video.id,
                        title: video.title,
                        category: [
                          video.root?.name,
                          video.subject?.name,
                          video.category?.name,
                        ]
                          .filter(Boolean)
                          .join(" · "),
                        description: video.description,
                      },
                    })
                  }
                  title="Answers questions about this academic topic (based on lesson metadata, not video audio)"
                >
                  <MessageSquare className="h-4 w-4 text-primary" />
                  Ask study assistant
                </Button>

                {/* Save to Playlist Popover */}
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" size="sm" className="shrink-0">
                      <BookmarkPlus className="h-4 w-4 text-indigo-500" />
                      {savedInCount > 0
                        ? `Saved (${savedInCount})`
                        : "Save to playlist"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-80 space-y-4">
                    <div>
                      <p className="text-sm font-semibold">Save to playlist</p>
                      <p className="text-xs text-muted-foreground">
                        Organize lessons for quick exam revision.
                      </p>
                    </div>

                    <div className="max-h-48 space-y-1.5 overflow-y-auto">
                      {playlists.length === 0 ? (
                        <p className="py-3 text-center text-xs text-muted-foreground">
                          No playlists yet. Create one below!
                        </p>
                      ) : (
                        playlists.map((pl) => {
                          const checked = pl.video_ids.includes(video.id);
                          return (
                            <button
                              key={pl.id}
                              type="button"
                              onClick={() => handleTogglePlaylist(pl)}
                              className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-secondary cursor-pointer transition-colors"
                            >
                              <span className="truncate font-medium">
                                {pl.name}
                              </span>
                              <span
                                className={cn(
                                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border",
                                  checked
                                    ? "border-transparent brand-gradient text-white"
                                    : "border-border"
                                )}
                              >
                                {checked && <Check className="h-3.5 w-3.5" />}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>

                    <form
                      onSubmit={handleQuickCreatePlaylist}
                      className="flex items-center gap-2 border-t border-border pt-3"
                    >
                      <Input
                        value={newPlaylistName}
                        onChange={(e) => setNewPlaylistName(e.target.value)}
                        placeholder="New playlist name..."
                        className="h-9 text-xs"
                      />
                      <Button
                        type="submit"
                        size="sm"
                        loading={creatingPlaylist}
                        disabled={!newPlaylistName.trim()}
                        aria-label="Create playlist"
                      >
                        {!creatingPlaylist && <Plus className="h-4 w-4" />}
                      </Button>
                    </form>
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-muted-foreground">
              {video.description}
            </p>
          </div>

          {/* Rating & Credibility Card */}
          <Card>
            <CardContent className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  Rate this explanation
                </p>
                <p className="text-xs text-muted-foreground">
                  Recent ratings (last 90 days) carry 2× weight in credibility.
                </p>
                <div
                  className="flex items-center gap-1 pt-2"
                  role="radiogroup"
                  aria-label="Rate video from 1 to 5 stars"
                  onMouseLeave={() => setHoverRating(0)}
                >
                  {[1, 2, 3, 4, 5].map((star) => {
                    const active = (hoverRating || userRating || 0) >= star;
                    return (
                      <button
                        key={star}
                        type="button"
                        disabled={savingRating}
                        aria-label={`Rate ${star} stars`}
                        aria-checked={userRating === star}
                        role="radio"
                        onMouseEnter={() => setHoverRating(star)}
                        onClick={() => handleRate(star)}
                        className="rounded-lg p-1 transition-transform hover:scale-110 active:scale-95 cursor-pointer disabled:opacity-60"
                      >
                        <Star
                          className={cn(
                            "h-6 w-6 transition-colors",
                            active
                              ? "fill-amber-400 text-amber-400"
                              : "text-muted-foreground/40"
                          )}
                        />
                      </button>
                    );
                  })}
                  {userRating && (
                    <span className="ml-2 text-xs font-medium text-indigo-500">
                      Your rating: {userRating}/5 (click to edit)
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-4 border-t border-border pt-4 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
                <div>
                  <p className="text-xs text-muted-foreground">Weighted avg</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xl font-bold">
                    <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                    {video.stats.rating_count > 0
                      ? video.stats.avg_rating.toFixed(2)
                      : "—"}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {video.stats.rating_count}{" "}
                    {video.stats.rating_count === 1 ? "rating" : "ratings"}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-muted-foreground">Credibility</p>
                  <span
                    className={cn(
                      "mt-1 inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold",
                      cred.badgeClass
                    )}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {cred.label}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Sidebar: Uploader Card + Quick Links */}
        <aside className="space-y-6">
          <Card>
            <CardContent className="p-6 space-y-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Contributor
              </p>
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl brand-gradient text-sm font-bold text-white shadow-md">
                  {getInitials(video.uploader?.full_name || "Contributor")}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold text-foreground">
                    {video.uploader?.full_name || "Verified Contributor"}
                  </p>
                  <Badge tone="brand" className="mt-1">
                    {ROLE_LABELS[video.uploader?.role || "contributor"]}
                  </Badge>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="rounded-xl bg-secondary/50 p-3">
                  <p className="text-[11px] text-muted-foreground">
                    Credibility
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-foreground">
                    {video.uploader?.uploader_credibility
                      ? `${video.uploader.uploader_credibility}/100`
                      : "New"}
                  </p>
                </div>
                <div className="rounded-xl bg-secondary/50 p-3">
                  <p className="text-[11px] text-muted-foreground">
                    Approved lessons
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-foreground">
                    {video.uploader?.approved_video_count ?? 1}
                  </p>
                </div>
              </div>

              {video.uploader_id !== userId && (
                <div className="pt-1 space-y-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={async () => {
                      if (
                        !window.confirm(
                          "Unlock a 30-day direct chat pass with this contributor (100 credits held in escrow; full refund if unreplied in 72h)?"
                        )
                      ) {
                        return;
                      }
                      const supabase = createClient();
                      const { data, error } = await supabase.rpc("unlock_chat", {
                        p_contributor_id: video.uploader_id,
                      });
                      if (error) {
                        if (/already have an active chat pass/i.test(error.message)) {
                          router.push("/messages");
                        } else {
                          toast.error(error.message);
                        }
                        return;
                      }
                      toast.success("Chat pass unlocked!");
                      router.push(
                        data?.thread_id
                          ? `/messages?thread=${data.thread_id}`
                          : "/messages"
                      );
                    }}
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Chat with contributor
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Quick Links
              </p>
              <Button
                variant="outline"
                size="sm"
                asChild
                className="w-full justify-start"
              >
                <Link href="/playlists">
                  <ListPlus className="h-4 w-4 text-indigo-500" />
                  Manage all playlists
                </Link>
              </Button>
              <Button
                variant="outline"
                size="sm"
                asChild
                className="w-full justify-start"
              >
                <Link href="/wallet">
                  <Wallet className="h-4 w-4 text-indigo-500" />
                  Wallet balance: {balance} credits
                </Link>
              </Button>
              {video.category && (
                <Button
                  variant="outline"
                  size="sm"
                  asChild
                  className="w-full justify-start"
                >
                  <Link href={`/library?category=${video.category.id}`}>
                    <BookOpen className="h-4 w-4 text-primary" />
                    More in {video.category.name}
                  </Link>
                </Button>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>

      {/* Related Videos */}
      {relatedVideos.length > 0 && (
        <section className="space-y-4 border-t border-border/60 pt-8">
          <h2 className="text-lg font-semibold tracking-tight">
            Related lessons
          </h2>
          <StaggerGrid className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {relatedVideos.map((rv) => (
              <VideoCard key={rv.id} video={rv} />
            ))}
          </StaggerGrid>
        </section>
      )}

      {/* Credit Unlock Confirmation Dialog */}
      <Dialog open={creditConfirmOpen} onOpenChange={setCreditConfirmOpen}>
        <DialogContent>
          <DialogTitle>Unlock lesson for {unlockCost} credits?</DialogTitle>
          <DialogDescription>
            You will gain permanent access to &ldquo;{video.title}&rdquo;.
          </DialogDescription>
          <div className="mt-4 space-y-2 rounded-2xl border border-border bg-secondary/35 p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Current balance</span>
              <span className="font-semibold">{balance} credits</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Lesson unlock cost</span>
              <span className="font-semibold text-rose-500">
                -{unlockCost} credits
              </span>
            </div>
            <div className="flex justify-between border-t border-border pt-2">
              <span className="font-medium">Balance after unlock</span>
              <span className="font-bold text-indigo-500">
                {balance - unlockCost} credits
              </span>
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={unlocking}
              onClick={() => setCreditConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              loading={unlocking}
              onClick={handleUnlockWithCredits}
            >
              <Coins className="h-4 w-4" />
              Confirm unlock
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </PageMotion>
  );
}
