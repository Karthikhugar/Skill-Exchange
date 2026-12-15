"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { ArrowRight, BookOpen, Film, Search, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Category } from "@/lib/types";
import { Badge } from "@/components/ui/badge";

interface PaletteVideo {
  id: string;
  title: string;
  language: string;
}

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [videos, setVideos] = React.useState<PaletteVideo[]>([]);
  const [topics, setTopics] = React.useState<Category[]>([]);
  const [query, setQuery] = React.useState("");
  const [loaded, setLoaded] = React.useState(false);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      } else if (e.key === "Escape" && open) {
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  React.useEffect(() => {
    if (!open || loaded) return;
    const supabase = createClient();
    Promise.all([
      supabase
        .from("videos")
        .select("id, title, language")
        .eq("status", "approved")
        .eq("kind", "lesson")
        .order("created_at", { ascending: false })
        .limit(30),
      fetch("/api/categories/children").then((r) => (r.ok ? r.json() : { items: [] })),
    ]).then(([vidRes, rootJson]) => {
      if (vidRes.data) setVideos(vidRes.data);
      if (rootJson?.items) setTopics(rootJson.items as Category[]);
      setLoaded(true);
    });
  }, [open, loaded]);

  React.useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/categories/search?q=${encodeURIComponent(q)}&limit=15`
        );
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled && Array.isArray(json.items)) {
          setTopics(json.items as Category[]);
        }
      } catch {
        // ignore transient search errors
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, query]);

  if (!open) return null;

  const navigate = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/45 px-4 pt-[12vh] backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Global search palette"
      onClick={() => onOpenChange(false)}
    >
      <div
        className="glass-overlay w-full max-w-xl overflow-hidden rounded-3xl border"
        onClick={(e) => e.stopPropagation()}
      >
        <Command label="Search videos and topics" className="w-full">
          <div className="flex items-center gap-3 border-b border-border px-4">
            <Search className="h-4 w-4 text-muted-foreground shrink-0" />
            <Command.Input
              autoFocus
              value={query}
              onValueChange={setQuery}
              placeholder="Search videos, VTU codes (BCS303), topics, or jump to a page..."
              className="h-13 w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Close search"
              className="rounded-lg p-1 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <Command.List className="max-h-[380px] overflow-y-auto p-2">
            <Command.Empty className="py-10 text-center text-sm text-muted-foreground">
              No matching videos or topics found.
            </Command.Empty>

            <Command.Group
              heading="Videos"
              className="px-2 py-1.5 text-xs font-medium text-muted-foreground"
            >
              {videos.map((v) => (
                <Command.Item
                  key={v.id}
                  value={`${v.title} ${v.language}`}
                  onSelect={() => navigate(`/video/${v.id}`)}
                  className="mt-1 flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm text-foreground aria-selected:bg-indigo-500/15 aria-selected:text-indigo-400"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Film className="h-4 w-4 shrink-0 text-indigo-400" />
                    <span className="truncate font-medium">{v.title}</span>
                  </div>
                  <Badge tone="outline" className="shrink-0">
                    {v.language}
                  </Badge>
                </Command.Item>
              ))}
            </Command.Group>

            <Command.Group
              heading="Topics"
              className="mt-2 px-2 py-1.5 text-xs font-medium text-muted-foreground"
            >
              {topics.map((t) => (
                <Command.Item
                  key={t.id}
                  value={t.name}
                  onSelect={() => navigate(`/library?category=${t.id}`)}
                  className="mt-1 flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-foreground aria-selected:bg-indigo-500/15 aria-selected:text-indigo-400"
                >
                  <BookOpen className="h-4 w-4 shrink-0 text-violet-400" />
                  <span className="truncate">{t.name}</span>
                </Command.Item>
              ))}
            </Command.Group>

            <Command.Group
              heading="Quick Navigation"
              className="mt-2 px-2 py-1.5 text-xs font-medium text-muted-foreground"
            >
              {[
                { label: "Dashboard", href: "/dashboard" },
                { label: "Skill Library", href: "/library" },
                { label: "Skill Tests", href: "/tests" },
                { label: "Credit Wallet", href: "/wallet" },
                { label: "Achievements", href: "/achievements" },
                { label: "My Certificates", href: "/certificates" },
                { label: "Leaderboard", href: "/leaderboard" },
                { label: "Contributor Studio", href: "/studio" },
                { label: "Study assistant", href: "/assistant" },
                { label: "My Playlists", href: "/playlists" },
                { label: "Upload Lesson", href: "/upload" },
                { label: "Profile Settings", href: "/profile" },
              ].map((item) => (
                <Command.Item
                  key={item.href}
                  value={item.label}
                  onSelect={() => navigate(item.href)}
                  className="mt-1 flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-foreground aria-selected:bg-indigo-500/15 aria-selected:text-indigo-500"
                >
                  <ArrowRight className="h-4 w-4 shrink-0 text-primary" />
                  <span>{item.label}</span>
                </Command.Item>
              ))}
            </Command.Group>
          </Command.List>
          <div className="flex items-center justify-between border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
            <span>Use ↑ ↓ to navigate, Enter to open</span>
            <span>ESC to close</span>
          </div>
        </Command>
      </div>
    </div>
  );
}
