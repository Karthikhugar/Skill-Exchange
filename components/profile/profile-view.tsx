"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  Check,
  Flame,
  Globe,
  GraduationCap,
  LogOut,
  Mail,
  Medal,
  Save,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Category, Profile, UserStats } from "@/lib/types";
import {
  cn,
  getInitials,
  getLevelProgress,
  ROLE_LABELS,
  SUPPORTED_LANGUAGES,
} from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input, Label } from "@/components/ui/input";
import { ProgressBar } from "@/components/ui/popover";
import { PageMotion } from "@/components/shared/motion";

export function ProfileView({
  profile,
  email,
  topics,
  stats,
}: {
  profile: Profile;
  email: string;
  topics: {
    topic: Category;
    subject: Category | null;
    root: Category | null;
  }[];
  stats: UserStats;
}) {
  const lvl = getLevelProgress(stats.xp);
  const router = useRouter();
  const [fullName, setFullName] = React.useState(profile.full_name || "");
  const [languagePref, setLanguagePref] = React.useState(
    profile.language_pref || "English"
  );
  const [saving, setSaving] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);

  const hasChanges =
    fullName.trim() !== (profile.full_name || "") ||
    languagePref !== profile.language_pref;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      toast.error("Name must be at least 2 characters.");
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("profiles")
        .update({
          full_name: fullName.trim(),
          language_pref: languagePref,
        })
        .eq("id", profile.id);
      if (error) throw error;
      toast.success("Profile updated");
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not update profile."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      toast.success("Signed out");
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Sign out failed");
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <PageMotion className="mx-auto max-w-3xl space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-500">
          Account
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
          Your profile
        </h1>
      </div>

      {/* Identity Header Card */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl brand-gradient text-lg font-bold text-white shadow-md">
              {getInitials(fullName || profile.full_name)}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-bold">
                  {fullName || "Learner"}
                </h2>
                <Badge tone={profile.role === "learner" ? "brand" : "success"}>
                  <ShieldCheck className="h-3 w-3" />
                  {ROLE_LABELS[profile.role]}
                </Badge>
              </div>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Mail className="h-3.5 w-3.5" />
                {email}
              </p>
              {profile.education_level && (
                <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <GraduationCap className="h-3.5 w-3.5" />
                  Track: {profile.education_level}
                </p>
              )}
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            loading={signingOut}
            onClick={handleSignOut}
          >
            {!signingOut && <LogOut className="h-4 w-4" />}
            Sign out
          </Button>
        </CardContent>
      </Card>

      {/* XP, Level & Streak Card */}
      <Card>
        <CardContent className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Badge tone="brand" className="px-3 py-1 text-xs font-bold">
                Level {lvl.level}
              </Badge>
              <span className="text-sm font-semibold text-foreground">
                {stats.xp.toLocaleString()} XP
              </span>
              <span className="text-xs text-muted-foreground">
                ({lvl.xpIntoLevel}/{lvl.xpForLevel} to Lv {lvl.level + 1})
              </span>
            </div>

            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                <Flame className="h-4 w-4" />
                {stats.current_streak}-day streak (best {stats.longest_streak}d)
              </span>
              <Button variant="outline" size="sm" asChild>
                <Link href="/achievements">
                  <Medal className="h-3.5 w-3.5" />
                  Achievements
                </Link>
              </Button>
            </div>
          </div>
          <ProgressBar value={lvl.progressPct} />
        </CardContent>
      </Card>

      {/* Edit Preferences Form */}
      <Card>
        <CardHeader>
          <CardTitle>Personal details & language</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-5">
            <div className="space-y-1.5">
              <Label htmlFor="profile-name">Full name</Label>
              <Input
                id="profile-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
              />
            </div>

            <div className="space-y-2">
              <Label className="flex items-center gap-1.5">
                <Globe className="h-4 w-4 text-indigo-500" />
                Preferred learning language
              </Label>
              <div
                role="radiogroup"
                aria-label="Preferred learning language"
                className="flex flex-wrap gap-2.5"
              >
                {SUPPORTED_LANGUAGES.map((lang) => {
                  const selected = languagePref === lang;
                  return (
                    <button
                      key={lang}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setLanguagePref(lang)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-sm font-medium transition-all cursor-pointer",
                        selected
                          ? "border-indigo-500 brand-gradient text-white shadow-sm"
                          : "border-border bg-secondary/40 text-foreground hover:border-indigo-500/40"
                      )}
                    >
                      {selected && <Check className="h-3.5 w-3.5" />}
                      {lang}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button type="submit" loading={saving} disabled={!hasChanges}>
                {!saving && <Save className="h-4 w-4" />}
                Save changes
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Selected Trial Topics */}
      <Card>
        <CardHeader>
          <CardTitle>Your 2 trial topics</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {topics.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No trial topics selected yet.
            </p>
          ) : (
            topics.map(({ topic, subject, root }) => (
              <Link
                key={topic.id}
                href={`/library?category=${topic.id}`}
                className="group flex items-center justify-between gap-3 rounded-2xl border border-border/70 bg-secondary/25 p-4 transition-colors hover:border-indigo-500/40"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-500">
                    <BookOpen className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground group-hover:text-indigo-500">
                      {topic.name}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {root?.name}
                      {subject ? ` · ${subject.name}` : ""}
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:translate-x-0.5 group-hover:text-indigo-500" />
              </Link>
            ))
          )}
        </CardContent>
      </Card>
    </PageMotion>
  );
}
