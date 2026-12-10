"use client";

import * as React from "react";
import Link from "next/link";
import {
  Check,
  Edit3,
  ListVideo,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { EnrichedVideo, PlaylistWithCount } from "@/lib/types";
import { cn, formatDuration } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageMotion } from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";

export function PlaylistsView({
  userId,
  initialPlaylists,
  allVideos,
}: {
  userId: string;
  initialPlaylists: PlaylistWithCount[];
  allVideos: EnrichedVideo[];
}) {
  const [playlists, setPlaylists] =
    React.useState<PlaylistWithCount[]>(initialPlaylists);
  const [activeId, setActiveId] = React.useState<string>(
    initialPlaylists[0]?.id ?? ""
  );

  const [createOpen, setCreateOpen] = React.useState(false);
  const [createName, setCreateName] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const [renameTarget, setRenameTarget] =
    React.useState<PlaylistWithCount | null>(null);
  const [renameValue, setRenameValue] = React.useState("");

  const [deleteTarget, setDeleteTarget] =
    React.useState<PlaylistWithCount | null>(null);

  const [addModalOpen, setAddModalOpen] = React.useState(false);
  const [videoSearch, setVideoSearch] = React.useState("");

  const videoMap = React.useMemo(() => {
    const m = new Map<string, EnrichedVideo>();
    allVideos.forEach((v) => m.set(v.id, v));
    return m;
  }, [allVideos]);

  const activePlaylist =
    playlists.find((p) => p.id === activeId) ?? playlists[0] ?? null;

  const activeVideos = React.useMemo(() => {
    if (!activePlaylist) return [];
    return activePlaylist.video_ids
      .map((id) => videoMap.get(id))
      .filter((v): v is EnrichedVideo => Boolean(v));
  }, [activePlaylist, videoMap]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = createName.trim();
    if (!trimmed) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("playlists")
        .insert({ user_id: userId, name: trimmed })
        .select("*")
        .single();
      if (error || !data) throw error || new Error("Creation failed");
      const created: PlaylistWithCount = { ...data, video_ids: [] };
      setPlaylists((prev) => [created, ...prev]);
      setActiveId(created.id);
      setCreateName("");
      setCreateOpen(false);
      toast.success(`Created playlist "${trimmed}"`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not create playlist."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget) return;
    const trimmed = renameValue.trim();
    if (!trimmed) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("playlists")
        .update({ name: trimmed })
        .eq("id", renameTarget.id);
      if (error) throw error;
      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === renameTarget.id ? { ...p, name: trimmed } : p
        )
      );
      setRenameTarget(null);
      toast.success("Playlist renamed");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not rename playlist."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("playlists")
        .delete()
        .eq("id", deleteTarget.id);
      if (error) throw error;
      const next = playlists.filter((p) => p.id !== deleteTarget.id);
      setPlaylists(next);
      if (activeId === deleteTarget.id) {
        setActiveId(next[0]?.id ?? "");
      }
      setDeleteTarget(null);
      toast.success(`Deleted "${deleteTarget.name}"`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not delete playlist."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleVideoInActive = async (videoId: string) => {
    if (!activePlaylist) return;
    const exists = activePlaylist.video_ids.includes(videoId);
    // Optimistic
    setPlaylists((prev) =>
      prev.map((p) =>
        p.id === activePlaylist.id
          ? {
              ...p,
              video_ids: exists
                ? p.video_ids.filter((id) => id !== videoId)
                : [...p.video_ids, videoId],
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
          .eq("playlist_id", activePlaylist.id)
          .eq("video_id", videoId);
        if (error) throw error;
        toast.success("Removed video from playlist");
      } else {
        const { error } = await supabase.from("playlist_items").insert({
          playlist_id: activePlaylist.id,
          video_id: videoId,
        });
        if (error) throw error;
        toast.success("Added video to playlist");
      }
    } catch (err) {
      // Revert
      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === activePlaylist.id
            ? {
                ...p,
                video_ids: exists
                  ? [...p.video_ids, videoId]
                  : p.video_ids.filter((id) => id !== videoId),
              }
            : p
        )
      );
      toast.error(
        err instanceof Error ? err.message : "Could not update playlist."
      );
    }
  };

  const filteredAddVideos = React.useMemo(() => {
    const q = videoSearch.trim().toLowerCase();
    if (!q) return allVideos;
    return allVideos.filter(
      (v) =>
        v.title.toLowerCase().includes(q) ||
        (v.category?.name.toLowerCase().includes(q) ?? false) ||
        v.language.toLowerCase().includes(q)
    );
  }, [allVideos, videoSearch]);

  return (
    <PageMotion className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-500">
            Study Collections
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            My playlists
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Group lessons by exam, chapter, or revision goal.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          New playlist
        </Button>
      </div>

      {playlists.length === 0 ? (
        <EmptyState
          icon={<ListVideo className="h-6 w-6" />}
          title="No playlists yet"
          description="Create your first study playlist to bookmark and organize lessons across topics."
          action={
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Create playlist
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[280px_1fr]">
          {/* Playlist List */}
          <div className="space-y-2">
            {playlists.map((pl) => {
              const selected = activePlaylist?.id === pl.id;
              return (
                <div
                  key={pl.id}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-2xl border p-3.5 transition-all",
                    selected
                      ? "border-indigo-500 bg-indigo-500/10"
                      : "border-border/80 bg-card hover:border-indigo-500/40"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setActiveId(pl.id)}
                    className="flex min-w-0 flex-1 flex-col text-left cursor-pointer"
                  >
                    <span className="truncate text-sm font-semibold text-foreground">
                      {pl.name}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {pl.video_ids.length}{" "}
                      {pl.video_ids.length === 1 ? "video" : "videos"}
                    </span>
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Rename ${pl.name}`}
                      onClick={() => {
                        setRenameTarget(pl);
                        setRenameValue(pl.name);
                      }}
                      className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${pl.name}`}
                      onClick={() => setDeleteTarget(pl)}
                      className="rounded-lg p-1.5 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Selected Playlist Contents */}
          {activePlaylist && (
            <Card>
              <CardContent className="p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-4">
                  <div>
                    <h2 className="text-xl font-bold">{activePlaylist.name}</h2>
                    <p className="text-xs text-muted-foreground">
                      {activeVideos.length}{" "}
                      {activeVideos.length === 1 ? "lesson" : "lessons"} saved
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setAddModalOpen(true)}
                  >
                    <Plus className="h-4 w-4" />
                    Add videos
                  </Button>
                </div>

                {activeVideos.length === 0 ? (
                  <EmptyState
                    icon={<ListVideo className="h-6 w-6" />}
                    title="This playlist is empty"
                    description="Add lessons from the Skill Library to build your study queue."
                    action={
                      <Button
                        size="sm"
                        onClick={() => setAddModalOpen(true)}
                      >
                        <Plus className="h-4 w-4" />
                        Add videos
                      </Button>
                    }
                  />
                ) : (
                  <div className="space-y-3">
                    {activeVideos.map((v) => (
                      <div
                        key={v.id}
                        className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-secondary/25 p-3 sm:flex-row sm:items-center"
                      >
                        <Link
                          href={`/video/${v.id}`}
                          className="relative aspect-video w-full shrink-0 overflow-hidden rounded-xl bg-slate-900 sm:w-40"
                        >
                          {v.thumbnail_url && (
                            <img
                              src={v.thumbnail_url}
                              alt={v.title}
                              className="h-full w-full object-cover"
                            />
                          )}
                          <span className="absolute bottom-1.5 right-1.5 rounded bg-slate-950/80 px-1.5 py-0.5 text-[10px] font-medium text-white">
                            {formatDuration(v.duration_sec)}
                          </span>
                        </Link>
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/video/${v.id}`}
                            className="line-clamp-2 text-sm font-semibold text-foreground hover:text-indigo-500"
                          >
                            {v.title}
                          </Link>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {v.uploader?.full_name || "Contributor"} ·{" "}
                            {v.language}
                            {v.category ? ` · ${v.category.name}` : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 self-end sm:self-center">
                          <Button variant="secondary" size="sm" asChild>
                            <Link href={`/video/${v.id}`}>
                              <Play className="h-3.5 w-3.5" />
                              Watch
                            </Link>
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove ${v.title}`}
                            onClick={() => handleToggleVideoInActive(v.id)}
                            className="text-muted-foreground hover:text-rose-500"
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Create Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogTitle>Create playlist</DialogTitle>
          <DialogDescription>
            Give your study collection a clear name.
          </DialogDescription>
          <form onSubmit={handleCreate} className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="new-pl-name">Playlist name</Label>
              <Input
                id="new-pl-name"
                autoFocus
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder="e.g. Finals Revision — DSA"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                loading={saving}
                disabled={!createName.trim()}
              >
                Create
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Rename Dialog */}
      <Dialog
        open={Boolean(renameTarget)}
        onOpenChange={(o) => !o && setRenameTarget(null)}
      >
        <DialogContent>
          <DialogTitle>Rename playlist</DialogTitle>
          <DialogDescription>
            Update the name of &ldquo;{renameTarget?.name}&rdquo;.
          </DialogDescription>
          <form onSubmit={handleRename} className="mt-4 space-y-4">
            <Input
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              placeholder="Playlist name"
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setRenameTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                loading={saving}
                disabled={!renameValue.trim()}
              >
                Save name
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
      >
        <DialogContent>
          <DialogTitle>Delete playlist?</DialogTitle>
          <DialogDescription>
            &ldquo;{deleteTarget?.name}&rdquo; will be permanently deleted. The
            videos themselves remain in the Skill Library.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={saving}
              onClick={handleDelete}
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Add Videos Picker Dialog */}
      <Dialog open={addModalOpen} onOpenChange={setAddModalOpen}>
        <DialogContent className="max-w-xl">
          <DialogTitle>Add videos to {activePlaylist?.name}</DialogTitle>
          <DialogDescription>
            Click any lesson below to add or remove it.
          </DialogDescription>
          <div className="mt-4 space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={videoSearch}
                onChange={(e) => setVideoSearch(e.target.value)}
                placeholder="Search approved lessons..."
                className="pl-10"
              />
            </div>
            <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
              {filteredAddVideos.map((v) => {
                const checked =
                  activePlaylist?.video_ids.includes(v.id) ?? false;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => handleToggleVideoInActive(v.id)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-border/60 bg-secondary/20 px-3 py-2.5 text-left hover:bg-secondary/60 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{v.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {v.language}
                        {v.category ? ` · ${v.category.name}` : ""}
                      </p>
                    </div>
                    <Badge tone={checked ? "brand" : "outline"} className="shrink-0">
                      {checked ? (
                        <>
                          <Check className="h-3 w-3" /> Added
                        </>
                      ) : (
                        "Add"
                      )}
                    </Badge>
                  </button>
                );
              })}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </PageMotion>
  );
}
