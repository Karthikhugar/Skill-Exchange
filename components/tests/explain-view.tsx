"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Circle,
  Clock,
  Hourglass,
  RotateCcw,
  Square,
  UploadCloud,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { AttemptRecord, Category, Profile, TestRecord } from "@/lib/types";
import { cn, formatDuration } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ProgressBar } from "@/components/ui/popover";
import { PageMotion } from "@/components/shared/motion";

function uploadBlobWithProgress(params: {
  url: string;
  blob: Blob;
  contentType: string;
  token: string;
  anonKey: string;
  onProgress: (pct: number) => void;
}): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", params.url, true);
    xhr.setRequestHeader("Authorization", `Bearer ${params.token}`);
    xhr.setRequestHeader("apikey", params.anonKey);
    xhr.setRequestHeader("Content-Type", params.contentType);
    xhr.setRequestHeader("x-upsert", "true");
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        params.onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        params.onProgress(100);
        resolve();
      } else {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error("Network error uploading video"));
    xhr.send(params.blob);
  });
}

export function ExplainView({
  profile,
  test,
  topic,
  attempt: initialAttempt,
}: {
  profile: Profile;
  test: TestRecord;
  topic: Category | null;
  attempt: AttemptRecord;
}) {
  const [attempt, setAttempt] = React.useState(initialAttempt);
  const [mode, setMode] = React.useState<"record" | "upload">("record");

  // Recording state
  const liveVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = React.useRef<MediaStream | null>(null);
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const chunksRef = React.useRef<BlobPart[]>([]);

  const [cameraReady, setCameraReady] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [countdown, setCountdown] = React.useState<number | null>(null);
  const [recording, setRecording] = React.useState(false);
  const [elapsedSec, setElapsedSec] = React.useState(0);

  // Selected / Recorded video blob
  const [videoBlob, setVideoBlob] = React.useState<Blob | null>(null);
  const [videoMime, setVideoMime] = React.useState<string>("video/webm");
  const [videoPreviewUrl, setVideoPreviewUrl] = React.useState<string | null>(
    null
  );
  const [durationSec, setDurationSec] = React.useState<number>(0);

  // Upload state
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [uploadPct, setUploadPct] = React.useState(0);

  const stopCamera = React.useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setCameraReady(false);
  }, []);

  React.useEffect(() => {
    return () => {
      stopCamera();
      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    };
  }, [stopCamera, videoPreviewUrl]);

  const startCamera = async () => {
    setCameraError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          "Your browser does not support webcam recording. Switch to the Upload tab."
        );
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true,
      });
      mediaStreamRef.current = stream;
      if (liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
      }
      setCameraReady(true);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Camera/microphone permission denied.";
      setCameraError(msg);
      toast.error(msg);
    }
  };

  const stopRecording = React.useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    setRecording(false);
  }, []);

  // Recording timer (auto-stop at 3 min = 180s)
  React.useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => {
      setElapsedSec((prev) => {
        if (prev + 1 >= 180) {
          stopRecording();
          toast.info("Reached 3-minute max recording length.");
          return 180;
        }
        return prev + 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [recording, stopRecording]);

  const beginCountdownAndRecord = () => {
    if (!mediaStreamRef.current) {
      toast.error("Enable your camera first.");
      return;
    }
    setCountdown(3);
    let c = 3;
    const timer = setInterval(() => {
      c -= 1;
      if (c > 0) {
        setCountdown(c);
      } else {
        clearInterval(timer);
        setCountdown(null);
        chunksRef.current = [];
        const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
          ? "video/webm;codecs=vp9,opus"
          : MediaRecorder.isTypeSupported("video/webm")
            ? "video/webm"
            : "video/mp4";
        const recorder = new MediaRecorder(mediaStreamRef.current!, {
          mimeType: mime,
        });
        recorderRef.current = recorder;
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };
        recorder.onstop = () => {
          const cleanMime = mime.split(";")[0];
          const blob = new Blob(chunksRef.current, { type: cleanMime });
          setVideoBlob(blob);
          setVideoMime(cleanMime);
          setVideoPreviewUrl(URL.createObjectURL(blob));
          stopCamera();
        };
        setElapsedSec(0);
        setRecording(true);
        recorder.start(500);
      }
    }, 1000);
  };

  const handleRetake = () => {
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    setVideoBlob(null);
    setVideoPreviewUrl(null);
    setElapsedSec(0);
    setDurationSec(0);
    if (mode === "record") {
      startCamera();
    }
  };

  const handleFileChange = (file: File) => {
    if (!file.type.startsWith("video/")) {
      toast.error("Please select an MP4, WebM, or MOV video.");
      return;
    }
    if (file.size > 250 * 1024 * 1024) {
      toast.error("Explanation video must be under 250 MB.");
      return;
    }
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    setVideoBlob(file);
    setVideoMime(file.type || "video/mp4");
    setVideoPreviewUrl(URL.createObjectURL(file));
    toast.success(`Selected "${file.name}"`);
  };

  const handleSubmitExplanation = async () => {
    if (!videoBlob) {
      toast.error("Please record or upload your explanation video first.");
      return;
    }
    setSubmitting(true);
    setUploadPct(5);
    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error("Session expired. Please sign in again.");

      const ext = videoMime.includes("webm") ? "webm" : "mp4";
      const storagePath = `${profile.id}/explanations/${attempt.id}-${Date.now()}.${ext}`;

      await uploadBlobWithProgress({
        url: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/videos/${storagePath}`,
        blob: videoBlob,
        contentType: videoMime,
        token: session.access_token,
        anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        onProgress: (p) => setUploadPct(Math.min(92, Math.max(5, Math.round(p * 0.92)))),
      });

      const { data: createdVideo, error: vidErr } = await supabase
        .from("videos")
        .insert({
          uploader_id: profile.id,
          category_id: test.category_id,
          title: `Explanation: ${test.title}`,
          description: `Skill assessment explanation submitted by ${profile.full_name}`,
          language: profile.language_pref || "English",
          storage_path: storagePath,
          duration_sec: Math.round(durationSec || elapsedSec),
          status: "pending",
          kind: "explanation",
        })
        .select("id")
        .single();

      if (vidErr || !createdVideo) {
        throw vidErr || new Error("Could not register explanation video.");
      }

      const { data: updatedAttempt, error: rpcErr } = await supabase.rpc(
        "submit_explanation",
        {
          p_attempt_id: attempt.id,
          p_video_id: createdVideo.id,
        }
      );
      if (rpcErr) throw rpcErr;

      setUploadPct(100);
      setAttempt(updatedAttempt as AttemptRecord);
      toast.success("Explanation submitted! Now pending admin review.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to submit explanation."
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Pending review or already scored timeline view
  if (attempt.status !== "in_progress") {
    const isFinal =
      attempt.status === "passed" || attempt.status === "failed";
    const steps = [
      {
        label: "MCQ Completed",
        detail: `Scored ${Number(attempt.mcq_score).toFixed(1)} / 50`,
        done: true,
        active: false,
      },
      {
        label: "Explanation Video Submitted",
        detail: "Stored privately for reviewer evaluation",
        done: true,
        active: false,
      },
      {
        label: "Under Admin Review",
        detail: isFinal
          ? "Reviewer evaluation completed"
          : "An admin will score your explanation (0–50 pts)",
        done: isFinal,
        active: !isFinal,
      },
      {
        label: "Final Result & Role Upgrade",
        detail:
          attempt.status === "passed"
            ? `Passed (${Number(attempt.total).toFixed(1)}/100) — Contributor unlocked!`
            : attempt.status === "failed"
              ? `Total ${Number(attempt.total).toFixed(1)}/100 — Retake available`
              : "Credits & contributor status awarded automatically on pass",
        done: isFinal,
        active: false,
      },
    ];

    return (
      <PageMotion className="mx-auto max-w-2xl space-y-6">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link href="/tests">
            <ArrowLeft className="h-4 w-4" />
            All skill tests
          </Link>
        </Button>

        <Card className="overflow-hidden border-amber-500/30">
          <div className="h-2 brand-gradient" />
          <CardContent className="p-6 sm:p-8 space-y-6">
            <div className="text-center">
              <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500">
                <Hourglass className="h-7 w-7" />
              </span>
              <Badge
                tone={
                  attempt.status === "passed"
                    ? "success"
                    : attempt.status === "failed"
                      ? "danger"
                      : "warning"
                }
              >
                {attempt.status === "pending_review"
                  ? "Pending admin review"
                  : attempt.status}
              </Badge>
              <h1 className="mt-3 text-2xl font-bold tracking-tight">
                {attempt.status === "pending_review"
                  ? "Your explanation is in the review queue"
                  : `Assessment ${attempt.status}`}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">{test.title}</p>
            </div>

            <ol className="space-y-4">
              {steps.map((s, idx) => (
                <li key={s.label} className="flex items-start gap-3.5">
                  <div className="flex flex-col items-center">
                    {s.done ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />
                    ) : s.active ? (
                      <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-indigo-500 bg-indigo-500/20">
                        <span className="h-2 w-2 rounded-full bg-indigo-500 animate-pulse" />
                      </span>
                    ) : (
                      <Circle className="h-5 w-5 text-muted-foreground/40 shrink-0" />
                    )}
                    {idx < steps.length - 1 && (
                      <span className="mt-1 h-7 w-px bg-border" />
                    )}
                  </div>
                  <div className="-mt-0.5">
                    <p className="text-sm font-semibold text-foreground">
                      {s.label}
                    </p>
                    <p className="text-xs text-muted-foreground">{s.detail}</p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Button asChild>
                <Link href="/dashboard">Back to dashboard</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href={`/tests/${test.id}`}>View assessment details</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </PageMotion>
    );
  }

  return (
    <PageMotion className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link href={`/tests/${test.id}`}>
            <ArrowLeft className="h-4 w-4" />
            Back to MCQ summary
          </Link>
        </Button>
        <Badge tone="brand">
          MCQ Score: {Number(attempt.mcq_score).toFixed(1)}/50
        </Badge>
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-500">
          Step 2 of 2 · Explanation Video (50 pts)
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
          Explain {topic?.name || test.title}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Record a clear 1–3 minute explanation teaching the core concepts and
          one concrete example, or upload a pre-recorded clip. Only you and
          reviewers can view this video.
        </p>
      </div>

      {/* Mode Switch Tabs */}
      <div className="flex gap-2 rounded-2xl border border-border bg-card p-1.5 w-fit">
        <button
          type="button"
          onClick={() => {
            setMode("record");
          }}
          className={cn(
            "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-all cursor-pointer",
            mode === "record"
              ? "brand-gradient text-white shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <Camera className="h-4 w-4" />
          Record in browser
        </button>
        <button
          type="button"
          onClick={() => {
            stopCamera();
            setMode("upload");
          }}
          className={cn(
            "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-all cursor-pointer",
            mode === "upload"
              ? "brand-gradient text-white shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <UploadCloud className="h-4 w-4" />
          Upload video file
        </button>
      </div>

      <Card>
        <CardContent className="p-6 space-y-5">
          {videoPreviewUrl ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Badge tone="success">Recording ready for submission</Badge>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={submitting}
                  onClick={handleRetake}
                >
                  <RotateCcw className="h-4 w-4" />
                  Retake / choose another
                </Button>
              </div>
              <video
                src={videoPreviewUrl}
                controls
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  if (Number.isFinite(d) && d > 0) setDurationSec(Math.round(d));
                }}
                className="aspect-video w-full rounded-2xl bg-black"
              />
            </div>
          ) : mode === "record" ? (
            <div className="space-y-4">
              <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-slate-950 border border-border">
                <video
                  ref={liveVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className={cn(
                    "h-full w-full object-cover",
                    !cameraReady && "hidden"
                  )}
                />
                {!cameraReady && (
                  <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                    <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-400">
                      <Video className="h-6 w-6" />
                    </span>
                    <p className="text-sm font-semibold text-white">
                      Webcam &amp; Microphone Recorder
                    </p>
                    <p className="mt-1 max-w-sm text-xs text-slate-400">
                      Target 1–3 minutes. Your stream stays local until you
                      click submit.
                    </p>
                    {cameraError && (
                      <p className="mt-2 text-xs text-rose-400">{cameraError}</p>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      onClick={startCamera}
                      className="mt-4"
                    >
                      <Camera className="h-4 w-4" />
                      Enable camera &amp; mic
                    </Button>
                  </div>
                )}

                {countdown !== null && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs">
                    <span className="text-7xl font-black text-white">
                      {countdown}
                    </span>
                  </div>
                )}

                {recording && (
                  <div className="absolute left-4 top-4 flex items-center gap-2 rounded-full bg-rose-600/90 px-3 py-1 text-xs font-semibold text-white shadow">
                    <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
                    REC · {formatDuration(elapsedSec)} / 3:00
                  </div>
                )}
              </div>

              {cameraReady && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Clock className="h-4 w-4 text-indigo-500" />
                    <span>
                      Recommended: 1:00–3:00{" "}
                      {elapsedSec > 0 && `· Current: ${formatDuration(elapsedSec)}`}
                    </span>
                  </div>
                  {!recording ? (
                    <Button
                      type="button"
                      disabled={countdown !== null}
                      onClick={beginCountdownAndRecord}
                    >
                      <Video className="h-4 w-4" />
                      Start recording (3s countdown)
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="danger"
                      onClick={stopRecording}
                    >
                      <Square className="h-4 w-4 fill-current" />
                      Stop &amp; preview
                    </Button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-secondary/25 p-10 text-center">
              <input
                ref={fileInputRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileChange(f);
                }}
              />
              <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-500">
                <UploadCloud className="h-6 w-6" />
              </span>
              <p className="text-sm font-semibold">
                Choose a 1–3 minute explanation clip
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                MP4, WebM, or MOV up to 250 MB
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                className="mt-4"
              >
                Select video file
              </Button>
            </div>
          )}

          {submitting && (
            <div className="space-y-2 rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-4">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>Uploading private explanation video...</span>
                <span>{uploadPct}%</span>
              </div>
              <ProgressBar value={uploadPct} />
            </div>
          )}

          <div className="flex justify-end border-t border-border/60 pt-4">
            <Button
              type="button"
              size="lg"
              loading={submitting}
              disabled={!videoBlob || recording}
              onClick={handleSubmitExplanation}
            >
              <UploadCloud className="h-4 w-4" />
              Submit for admin review
            </Button>
          </div>
        </CardContent>
      </Card>
    </PageMotion>
  );
}
