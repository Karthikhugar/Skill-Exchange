"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Camera,
  CheckCircle2,
  Clock,
  Compass,
  Eye,
  Film,
  Image as ImageIcon,
  Lock,
  UploadCloud,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Category, Profile, VideoRecord } from "@/lib/types";
import { cn, formatDuration, SUPPORTED_LANGUAGES } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Textarea } from "@/components/ui/input";
import { ProgressBar } from "@/components/ui/popover";
import { PageMotion } from "@/components/shared/motion";

function uploadWithProgress(params: {
  url: string;
  file: Blob;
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
        reject(
          new Error(`Upload failed (${xhr.status}): ${xhr.responseText || "Storage error"}`)
        );
      }
    };
    xhr.onerror = () => reject(new Error("Network error while uploading file."));
    xhr.send(params.file);
  });
}

export function UploadView({
  profile,
  categories,
  initialMyVideos,
}: {
  profile: Profile;
  categories: Category[];
  initialMyVideos: VideoRecord[];
}) {
  const isAllowed =
    profile.role === "contributor" || profile.role === "admin";

  const [step, setStep] = React.useState<"compose" | "preview" | "done">(
    "compose"
  );
  const [dragging, setDragging] = React.useState(false);
  const [videoFile, setVideoFile] = React.useState<File | null>(null);
  const [videoObjectUrl, setVideoObjectUrl] = React.useState<string | null>(
    null
  );
  const [durationSec, setDurationSec] = React.useState<number>(0);

  const [thumbBlob, setThumbBlob] = React.useState<Blob | null>(null);
  const [thumbPreviewUrl, setThumbPreviewUrl] = React.useState<string | null>(
    null
  );

  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [language, setLanguage] = React.useState(
    profile.language_pref || "English"
  );
  const [rootId, setRootId] = React.useState("");
  const [subjectId, setSubjectId] = React.useState("");
  const [topicId, setTopicId] = React.useState("");

  const [uploading, setUploading] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState(0);
  const [myVideos, setMyVideos] = React.useState<VideoRecord[]>(initialMyVideos);

  const previewVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const thumbInputRef = React.useRef<HTMLInputElement | null>(null);

  // Clean up object URLs on unmount/replace
  React.useEffect(() => {
    return () => {
      if (videoObjectUrl) URL.revokeObjectURL(videoObjectUrl);
    };
  }, [videoObjectUrl]);

  React.useEffect(() => {
    return () => {
      if (thumbPreviewUrl && thumbPreviewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(thumbPreviewUrl);
      }
    };
  }, [thumbPreviewUrl]);

  const roots = React.useMemo(
    () =>
      categories
        .filter((c) => c.type === "board" || c.type === "level")
        .sort((a, b) => a.name.localeCompare(b.name)),
    [categories]
  );

  const subjects = React.useMemo(
    () =>
      categories
        .filter((c) => c.type === "subject" && c.parent_id === rootId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [categories, rootId]
  );

  const topics = React.useMemo(
    () =>
      categories
        .filter((c) => c.type === "topic" && c.parent_id === subjectId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [categories, subjectId]
  );

  if (!isAllowed) {
    return (
      <PageMotion className="mx-auto max-w-2xl py-8">
        <Card className="overflow-hidden border-indigo-500/25">
          <div className="h-2 brand-gradient" />
          <CardContent className="p-8 text-center sm:p-10">
            <span className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-500">
              <Lock className="h-8 w-8" />
            </span>
            <Badge tone="brand" className="mb-3">
              Contributor access required
            </Badge>
            <h1 className="text-2xl font-bold tracking-tight">
              Pass a skill test to become a contributor
            </h1>
            <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
              Only verified contributors and admins can publish lessons to
              SkillExchange. Pass any topic skill test (MCQ + short explanation
              video) to become a Contributor and earn +50 credits.
            </p>
            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
              <Button asChild>
                <Link href="/tests">
                  <Award className="h-4 w-4" />
                  Take a skill test
                </Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href="/library">
                  <Compass className="h-4 w-4" />
                  Explore skill library
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </PageMotion>
    );
  }

  const handleVideoSelected = (file: File) => {
    if (!file.type.startsWith("video/")) {
      toast.error("Please select a valid video file (MP4, WebM, or MOV).");
      return;
    }
    if (file.size > 500 * 1024 * 1024) {
      toast.error("Video file must be under 500 MB.");
      return;
    }
    if (videoObjectUrl) URL.revokeObjectURL(videoObjectUrl);
    const url = URL.createObjectURL(file);
    setVideoFile(file);
    setVideoObjectUrl(url);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
    }
    toast.success(`Selected "${file.name}"`);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleVideoSelected(file);
  };

  const handleCaptureThumbnail = () => {
    const vid = previewVideoRef.current;
    if (!vid || vid.videoWidth === 0) {
      toast.error("Wait for the video frame to load before capturing.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = Math.round((vid.videoHeight / vid.videoWidth) * 640) || 360;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        setThumbBlob(blob);
        setThumbPreviewUrl(URL.createObjectURL(blob));
        toast.success("Captured thumbnail from current video frame");
      },
      "image/jpeg",
      0.86
    );
  };

  const handleThumbUpload = (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file (JPG, PNG, or WebP).");
      return;
    }
    setThumbBlob(file);
    setThumbPreviewUrl(URL.createObjectURL(file));
    toast.success("Thumbnail image ready");
  };

  const validateCompose = () => {
    if (!videoFile) {
      toast.error("Please drop or choose a video file.");
      return false;
    }
    if (title.trim().length < 3) {
      toast.error("Title must be at least 3 characters.");
      return false;
    }
    if (!topicId) {
      toast.error("Please choose Board/Level, Subject, and Topic.");
      return false;
    }
    return true;
  };

  const handleSubmit = async () => {
    if (!videoFile || !topicId) return;
    setUploading(true);
    setUploadProgress(5);
    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error("Your session expired. Please sign in again.");

      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
      const timestamp = Date.now();
      const ext = (videoFile.name.split(".").pop() || "mp4").toLowerCase();
      const videoPath = `${profile.id}/${timestamp}.${ext}`;

      // 1) Upload video to private bucket with real progress bar
      await uploadWithProgress({
        url: `${supabaseUrl}/storage/v1/object/videos/${videoPath}`,
        file: videoFile,
        contentType: videoFile.type || "video/mp4",
        token: session.access_token,
        anonKey,
        onProgress: (pct) => setUploadProgress(Math.min(90, Math.max(5, Math.round(pct * 0.9)))),
      });

      // 2) Upload optional thumbnail to public bucket
      let publicThumbUrl: string | null = null;
      if (thumbBlob) {
        const thumbPath = `${profile.id}/${timestamp}.jpg`;
        const { error: thumbErr } = await supabase.storage
          .from("thumbnails")
          .upload(thumbPath, thumbBlob, {
            contentType: thumbBlob.type || "image/jpeg",
            upsert: true,
          });
        if (thumbErr) throw thumbErr;
        const { data: pub } = supabase.storage
          .from("thumbnails")
          .getPublicUrl(thumbPath);
        publicThumbUrl = pub.publicUrl;
      }
      setUploadProgress(96);

      // 3) Create pending video metadata row
      const { data: inserted, error: dbErr } = await supabase
        .from("videos")
        .insert({
          uploader_id: profile.id,
          category_id: topicId,
          title: title.trim(),
          description: description.trim(),
          language,
          storage_path: videoPath,
          thumbnail_url: publicThumbUrl,
          duration_sec: Math.round(durationSec),
          status: "pending",
          kind: "lesson",
        })
        .select("*")
        .single();

      if (dbErr || !inserted) throw dbErr || new Error("Could not save video.");

      setUploadProgress(100);
      setMyVideos((prev) => [inserted as VideoRecord, ...prev]);
      setStep("done");
      toast.success("Lesson submitted for review (status: pending)!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const resetForm = () => {
    setVideoFile(null);
    setVideoObjectUrl(null);
    setThumbBlob(null);
    setThumbPreviewUrl(null);
    setTitle("");
    setDescription("");
    setRootId("");
    setSubjectId("");
    setTopicId("");
    setDurationSec(0);
    setUploadProgress(0);
    setStep("compose");
  };

  const selectedRootName = roots.find((r) => r.id === rootId)?.name;
  const selectedSubjectName = subjects.find((s) => s.id === subjectId)?.name;
  const selectedTopicName = topics.find((t) => t.id === topicId)?.name;

  return (
    <PageMotion className="space-y-8">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-500">
            Contributor Studio
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            Upload a skill lesson
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Uploads are stored privately and reviewed before entering the public
            Skill Library.
          </p>
        </div>
        <Badge tone="brand">
          Step {step === "compose" ? "1" : step === "preview" ? "2" : "3"} of 2
        </Badge>
      </div>

      {step === "done" ? (
        <Card className="border-emerald-500/30">
          <CardContent className="p-10 text-center">
            <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-500">
              <CheckCircle2 className="h-8 w-8" />
            </span>
            <h2 className="text-2xl font-bold">Submitted for review!</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              Your lesson is now in <strong className="text-foreground">pending</strong>{" "}
              status. Once an admin approves it, learners will be able to watch
              and rate it.
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Button onClick={resetForm}>Upload another lesson</Button>
              <Button variant="outline" asChild>
                <Link href="/dashboard">Back to dashboard</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : step === "preview" ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Eye className="h-5 w-5 text-indigo-500" />
              Preview before submitting
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Video preview
                </p>
                {videoObjectUrl && (
                  <video
                    src={videoObjectUrl}
                    poster={thumbPreviewUrl || undefined}
                    controls
                    className="aspect-video w-full rounded-2xl bg-black"
                  />
                )}
              </div>

              <div className="space-y-4 rounded-2xl border border-border bg-secondary/30 p-5">
                {thumbPreviewUrl && (
                  <img
                    src={thumbPreviewUrl}
                    alt="Selected thumbnail"
                    className="aspect-video w-48 rounded-xl object-cover border border-border"
                  />
                )}
                <div>
                  <p className="text-xs text-muted-foreground">Category</p>
                  <p className="text-sm font-medium text-indigo-500">
                    {selectedRootName} · {selectedSubjectName} ·{" "}
                    {selectedTopicName}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Title</p>
                  <p className="text-base font-semibold text-foreground">
                    {title}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Description</p>
                  <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                    {description || "No description provided."}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Badge tone="brand">{language}</Badge>
                  <Badge tone="outline">
                    <Clock className="h-3 w-3" />
                    {formatDuration(durationSec)}
                  </Badge>
                  <Badge tone="warning">Will submit as Pending</Badge>
                </div>
              </div>
            </div>

            {uploading && (
              <div className="space-y-2 rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-4">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>Uploading lesson to private storage...</span>
                  <span>{uploadProgress}%</span>
                </div>
                <ProgressBar value={uploadProgress} />
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={uploading}
                onClick={() => setStep("compose")}
              >
                <ArrowLeft className="h-4 w-4" />
                Edit details
              </Button>
              <Button
                type="button"
                size="lg"
                loading={uploading}
                onClick={handleSubmit}
              >
                <UploadCloud className="h-4 w-4" />
                Submit lesson
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Left: Drag-drop video + thumbnail capture/upload */}
          <Card>
            <CardHeader>
              <CardTitle>1. Video & Thumbnail</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
                className={cn(
                  "flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-colors",
                  dragging
                    ? "border-indigo-500 bg-indigo-500/10"
                    : "border-border bg-secondary/25 hover:border-indigo-500/40"
                )}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleVideoSelected(f);
                  }}
                />
                <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-500">
                  <UploadCloud className="h-6 w-6" />
                </span>
                <p className="text-sm font-semibold">
                  {videoFile ? videoFile.name : "Drag & drop your video here"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  MP4, WebM, or MOV up to 500 MB
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4"
                >
                  {videoFile ? "Choose different video" : "Browse files"}
                </Button>
              </div>

              {videoObjectUrl && (
                <div className="space-y-3">
                  <video
                    ref={previewVideoRef}
                    src={videoObjectUrl}
                    controls
                    onLoadedMetadata={(e) => {
                      const d = e.currentTarget.duration;
                      if (Number.isFinite(d)) setDurationSec(Math.round(d));
                    }}
                    className="aspect-video w-full rounded-2xl bg-black"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={handleCaptureThumbnail}
                    >
                      <Camera className="h-4 w-4" />
                      Capture frame as thumbnail
                    </Button>
                    <input
                      ref={thumbInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleThumbUpload(f);
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => thumbInputRef.current?.click()}
                    >
                      <ImageIcon className="h-4 w-4" />
                      Upload thumbnail
                    </Button>
                  </div>
                </div>
              )}

              {thumbPreviewUrl && (
                <div className="relative inline-block">
                  <img
                    src={thumbPreviewUrl}
                    alt="Thumbnail preview"
                    className="h-28 aspect-video rounded-xl border border-border object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setThumbBlob(null);
                      setThumbPreviewUrl(null);
                    }}
                    aria-label="Remove thumbnail"
                    className="absolute -right-2 -top-2 rounded-full bg-slate-900 p-1 text-white shadow cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Right: Metadata & Cascading Category Selects */}
          <Card>
            <CardHeader>
              <CardTitle>2. Lesson Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="video-title">Title</Label>
                <Input
                  id="video-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Dynamic Programming Patterns Made Simple"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="video-desc">Description</Label>
                <Textarea
                  id="video-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Summarize key concepts, formulas, or exam problems covered..."
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cat-root">Board / Level</Label>
                  <select
                    id="cat-root"
                    value={rootId}
                    onChange={(e) => {
                      setRootId(e.target.value);
                      setSubjectId("");
                      setTopicId("");
                    }}
                    className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
                  >
                    <option value="">Select...</option>
                    {roots.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="cat-subject">Subject</Label>
                  <select
                    id="cat-subject"
                    value={subjectId}
                    disabled={!rootId}
                    onChange={(e) => {
                      setSubjectId(e.target.value);
                      setTopicId("");
                    }}
                    className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm disabled:opacity-50"
                  >
                    <option value="">Select...</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="cat-topic">Topic</Label>
                  <select
                    id="cat-topic"
                    value={topicId}
                    disabled={!subjectId}
                    onChange={(e) => setTopicId(e.target.value)}
                    className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm disabled:opacity-50"
                  >
                    <option value="">Select...</option>
                    {topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="video-lang">Language</Label>
                <select
                  id="video-lang"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end pt-4">
                <Button
                  type="button"
                  size="lg"
                  onClick={() => {
                    if (validateCompose()) setStep("preview");
                  }}
                >
                  Preview submission
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Recent Uploads by this Contributor */}
      {myVideos.length > 0 && (
        <section className="space-y-3 border-t border-border/60 pt-6">
          <h2 className="text-lg font-semibold">Your submissions</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {myVideos.map((v) => (
              <div
                key={v.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-indigo-500">
                    <Film className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <Link
                      href={`/video/${v.id}`}
                      className="block truncate text-sm font-semibold hover:text-indigo-500"
                    >
                      {v.title}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {v.language} · {formatDuration(v.duration_sec)}
                    </p>
                  </div>
                </div>
                <Badge
                  tone={
                    v.status === "approved"
                      ? "success"
                      : v.status === "rejected"
                        ? "danger"
                        : "warning"
                  }
                >
                  {v.status}
                </Badge>
              </div>
            ))}
          </div>
        </section>
      )}
    </PageMotion>
  );
}
