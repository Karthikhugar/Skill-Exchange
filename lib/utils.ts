import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return "0:00";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  }
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function getCredibilityMeta(score: number, ratingCount: number): {
  label: string;
  tier: "unrated" | "low" | "medium" | "high" | "elite";
  badgeClass: string;
} {
  if (ratingCount < 3 || score <= 0) {
    return {
      label: "New",
      tier: "unrated",
      badgeClass:
        "bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/25",
    };
  }
  if (score >= 85) {
    return {
      label: `${score} · Verified`,
      tier: "elite",
      badgeClass:
        "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    };
  }
  if (score >= 70) {
    return {
      label: `${score} · Trusted`,
      tier: "high",
      badgeClass:
        "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30",
    };
  }
  if (score >= 50) {
    return {
      label: `${score} · Fair`,
      tier: "medium",
      badgeClass:
        "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    };
  }
  return {
    label: `${score} · Low`,
    tier: "low",
    badgeClass:
      "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
  };
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "SE";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const SUPPORTED_LANGUAGES = ["English", "Hindi", "Kannada"] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const ROLE_LABELS: Record<"learner" | "contributor" | "admin", string> = {
  learner: "Learner",
  contributor: "Contributor",
  admin: "Admin",
};

export function getLevelProgress(xp: number): {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  xpIntoLevel: number;
  xpForLevel: number;
  progressPct: number;
} {
  const safeXp = Math.max(0, Math.floor(xp || 0));
  const level = Math.floor(Math.sqrt(safeXp / 50)) + 1;
  const currentLevelXp = 50 * (level - 1) * (level - 1);
  const nextLevelXp = 50 * level * level;
  const xpIntoLevel = safeXp - currentLevelXp;
  const xpForLevel = Math.max(1, nextLevelXp - currentLevelXp);
  const progressPct = Math.min(100, Math.round((xpIntoLevel / xpForLevel) * 100));
  return {
    level,
    currentLevelXp,
    nextLevelXp,
    xpIntoLevel,
    xpForLevel,
    progressPct,
  };
}

export function timeAgo(iso: string): string {
  const diffSec = Math.max(
    0,
    Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  );
  if (diffSec < 60) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
