"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Globe,
  GraduationCap,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Category, Profile } from "@/lib/types";
import { getCategoryAncestry, indexCategories } from "@/lib/categories";
import { cn, SUPPORTED_LANGUAGES } from "@/lib/utils";
import { BrandLogo, ThemeToggle } from "@/components/shared/brand-logo";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { useT } from "@/components/providers/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { ProgressBar } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";

const LANGUAGE_META: Record<
  (typeof SUPPORTED_LANGUAGES)[number],
  { native: string; subtitle: string }
> = {
  English: { native: "English", subtitle: "Clear global & NCERT terminology" },
  Hindi: { native: "हिन्दी", subtitle: "Concept explanations in Hindi" },
  Kannada: { native: "ಕನ್ನಡ", subtitle: "Concept explanations in Kannada" },
};

export function OnboardingWizard({
  profile,
  categories,
}: {
  profile: Profile;
  categories: Category[];
}) {
  const router = useRouter();
  const prefersReduced = useReducedMotion();
  const { t } = useT();

  const [step, setStep] = React.useState<1 | 2 | 3>(1);
  const [fullName, setFullName] = React.useState(profile.full_name || "");
  const [educationLevel, setEducationLevel] = React.useState(
    profile.education_level || ""
  );
  const [languagePref, setLanguagePref] = React.useState(
    profile.language_pref || "English"
  );
  const [selectedTopicIds, setSelectedTopicIds] = React.useState<string[]>([]);
  const [topicSearch, setTopicSearch] = React.useState("");
  const [onlyMyLevel, setOnlyMyLevel] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [celebrating, setCelebrating] = React.useState(false);

  const catMap = React.useMemo(() => indexCategories(categories), [categories]);

  const rootCategories = React.useMemo(
    () =>
      categories
        .filter((c) => c.type === "board" || c.type === "level")
        .sort((a, b) => a.name.localeCompare(b.name)),
    [categories]
  );

  const enrichedTopics = React.useMemo(() => {
    return categories
      .filter((c) => c.type === "topic")
      .map((t) => {
        const { subject, root } = getCategoryAncestry(t.id, catMap);
        return {
          topic: t,
          subject,
          root,
          matchesLevel:
            Boolean(educationLevel) && root?.name === educationLevel,
        };
      })
      .sort((a, b) => {
        if (a.matchesLevel !== b.matchesLevel) return a.matchesLevel ? -1 : 1;
        return a.topic.name.localeCompare(b.topic.name);
      });
  }, [categories, catMap, educationLevel]);

  const filteredTopics = React.useMemo(() => {
    const q = topicSearch.trim().toLowerCase();
    return enrichedTopics.filter((item) => {
      if (onlyMyLevel && !item.matchesLevel) return false;
      if (!q) return true;
      return (
        item.topic.name.toLowerCase().includes(q) ||
        (item.subject?.name.toLowerCase().includes(q) ?? false) ||
        (item.root?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [enrichedTopics, topicSearch, onlyMyLevel]);

  const toggleTopic = (id: string) => {
    setSelectedTopicIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= 2) {
        toast.info("You can pick exactly 2 trial topics. Deselect one to swap.");
        return prev;
      }
      return [...prev, id];
    });
  };

  const handleStep1Next = () => {
    if (fullName.trim().length < 2) {
      toast.error("Please enter your full name.");
      return;
    }
    if (!educationLevel) {
      toast.error("Please choose your board or education level.");
      return;
    }
    setStep(2);
  };

  const handleFinish = async () => {
    if (selectedTopicIds.length !== 2) {
      toast.error("Please select exactly 2 trial topics to continue.");
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();

      const { error: delErr } = await supabase
        .from("user_topics")
        .delete()
        .eq("user_id", profile.id);
      if (delErr) throw delErr;

      const { error: insErr } = await supabase.from("user_topics").insert(
        selectedTopicIds.map((category_id) => ({
          user_id: profile.id,
          category_id,
        }))
      );
      if (insErr) throw insErr;

      const { error: profErr } = await supabase
        .from("profiles")
        .update({
          full_name: fullName.trim(),
          education_level: educationLevel,
          language_pref: languagePref,
          onboarded: true,
        })
        .eq("id", profile.id);
      if (profErr) throw profErr;

      setCelebrating(true);
      toast.success("You're all set! Welcome to SkillExchange.");
      setTimeout(() => {
        router.push("/dashboard");
        router.refresh();
      }, 1500);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not save onboarding.";
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const progress = celebrating ? 100 : (step / 3) * 100;

  return (
    <div className="min-h-screen text-foreground brand-surface">
      <header className="glass-chrome border-b">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <BrandLogo />
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-muted-foreground">
              {t("onboarding.stepOf", { step })}
            </span>
            <LanguageSwitcher compact />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-8 space-y-3">
          <ProgressBar value={progress} />
          <div className="flex justify-between text-xs font-medium text-muted-foreground">
            <span className={cn(step >= 1 && "text-indigo-500")}>
              1. Background
            </span>
            <span className={cn(step >= 2 && "text-indigo-500")}>
              2. Language
            </span>
            <span className={cn(step >= 3 && "text-indigo-500")}>
              3. Trial Topics
            </span>
          </div>
        </div>

        {celebrating ? (
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            className="rounded-3xl border border-indigo-500/30 bg-card p-10 text-center shadow-xl"
          >
            <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              You&apos;re ready to learn, {fullName.split(" ")[0]}!
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Your 2 free trial topics are unlocked and your personalized
              library is ready. Taking you to your dashboard...
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {selectedTopicIds.map((id) => (
                <Badge key={id} tone="brand" className="px-3 py-1">
                  <Check className="h-3 w-3" />
                  {catMap.get(id)?.name}
                </Badge>
              ))}
            </div>
          </motion.div>
        ) : (
          <div className="overflow-hidden rounded-3xl border border-border/80 bg-card p-6 shadow-sm sm:p-8">
            <AnimatePresence mode="wait">
              {step === 1 && (
                <motion.div
                  key="step-1"
                  initial={prefersReduced ? false : { opacity: 0, x: 18 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={prefersReduced ? undefined : { opacity: 0, x: -18 }}
                  transition={{ duration: 0.22 }}
                  className="space-y-6"
                >
                  <div>
                    <div className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-500">
                      <GraduationCap className="h-4 w-4" />
                      Step 1 · About you
                    </div>
                    <h1 className="text-2xl font-bold tracking-tight">
                      {t("onboarding.step1Title")}
                    </h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {t("onboarding.step1Desc")}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="onboarding-name">{t("auth.fullName")}</Label>
                    <Input
                      id="onboarding-name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Enter your name"
                    />
                  </div>

                  <div className="space-y-3">
                    <Label>Select your board or education level</Label>
                    <div
                      role="radiogroup"
                      aria-label="Education level or board"
                      className="flex flex-wrap gap-2.5"
                    >
                      {rootCategories.map((cat) => {
                        const selected = educationLevel === cat.name;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => setEducationLevel(cat.name)}
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-medium transition-all cursor-pointer active:scale-95",
                              selected
                                ? "border-indigo-500 brand-gradient text-white shadow-sm shadow-indigo-500/25"
                                : "border-border bg-secondary/40 text-foreground hover:border-indigo-500/40 hover:bg-secondary"
                            )}
                          >
                            {selected && <Check className="h-3.5 w-3.5" />}
                            {cat.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex justify-end pt-2">
                    <Button size="lg" onClick={handleStep1Next}>
                      {t("common.next")}
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                </motion.div>
              )}

              {step === 2 && (
                <motion.div
                  key="step-2"
                  initial={prefersReduced ? false : { opacity: 0, x: 18 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={prefersReduced ? undefined : { opacity: 0, x: -18 }}
                  transition={{ duration: 0.22 }}
                  className="space-y-6"
                >
                  <div>
                    <div className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-500">
                      <Globe className="h-4 w-4" />
                      Step 2 · Preferred language
                    </div>
                    <h1 className="text-2xl font-bold tracking-tight">
                      Which language do you learn best in?
                    </h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                      You can still watch lessons in any language anytime.
                    </p>
                  </div>

                  <div
                    role="radiogroup"
                    aria-label="Language preference"
                    className="grid grid-cols-1 gap-3 sm:grid-cols-3"
                  >
                    {SUPPORTED_LANGUAGES.map((lang) => {
                      const selected = languagePref === lang;
                      const meta = LANGUAGE_META[lang];
                      return (
                        <button
                          key={lang}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setLanguagePref(lang)}
                          className={cn(
                            "flex flex-col items-start rounded-2xl border p-5 text-left transition-all cursor-pointer active:scale-[0.98]",
                            selected
                              ? "border-indigo-500 bg-indigo-500/10 ring-2 ring-indigo-500/30"
                              : "border-border bg-secondary/30 hover:border-indigo-500/40"
                          )}
                        >
                          <div className="flex w-full items-center justify-between">
                            <span className="text-lg font-bold text-foreground">
                              {meta.native}
                            </span>
                            {selected && (
                              <span className="flex h-6 w-6 items-center justify-center rounded-full brand-gradient text-white">
                                <Check className="h-3.5 w-3.5" />
                              </span>
                            )}
                          </div>
                          <span className="mt-1 text-xs font-medium text-indigo-500">
                            {lang}
                          </span>
                          <p className="mt-2 text-xs text-muted-foreground">
                            {meta.subtitle}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <Button
                      variant="outline"
                      size="lg"
                      onClick={() => setStep(1)}
                    >
                      <ArrowLeft className="h-4 w-4" />
                      Back
                    </Button>
                    <Button size="lg" onClick={() => setStep(3)}>
                      Continue
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                </motion.div>
              )}

              {step === 3 && (
                <motion.div
                  key="step-3"
                  initial={prefersReduced ? false : { opacity: 0, x: 18 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={prefersReduced ? undefined : { opacity: 0, x: -18 }}
                  transition={{ duration: 0.22 }}
                  className="space-y-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-500">
                        <BookOpen className="h-4 w-4" />
                        Step 3 · Free trial topics
                      </div>
                      <h1 className="text-2xl font-bold tracking-tight">
                        Pick exactly 2 trial topics
                      </h1>
                      <p className="mt-1 text-sm text-muted-foreground">
                        You get 2 free trial video unlocks restricted to these
                        topics.
                      </p>
                    </div>
                    <Badge
                      tone={
                        selectedTopicIds.length === 2 ? "success" : "brand"
                      }
                      className="px-3.5 py-1.5 text-sm font-semibold"
                    >
                      {selectedTopicIds.length}/2 selected
                    </Badge>
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={topicSearch}
                        onChange={(e) => setTopicSearch(e.target.value)}
                        placeholder="Search topics, subjects, or boards (e.g. Dynamic Programming, GST, CBSE)..."
                        className="pl-10"
                        aria-label="Search topics"
                      />
                    </div>
                    {educationLevel && (
                      <Button
                        type="button"
                        variant={onlyMyLevel ? "primary" : "outline"}
                        size="sm"
                        onClick={() => setOnlyMyLevel((v) => !v)}
                        className="shrink-0 h-11"
                      >
                        {onlyMyLevel
                          ? `Showing ${educationLevel}`
                          : `Filter: ${educationLevel}`}
                      </Button>
                    )}
                  </div>

                  {selectedTopicIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-secondary/50 px-3 py-2">
                      <span className="text-xs font-medium text-muted-foreground">
                        Selected:
                      </span>
                      {selectedTopicIds.map((id) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => toggleTopic(id)}
                          className="inline-flex items-center gap-1.5 rounded-full brand-gradient px-3 py-1 text-xs font-medium text-white cursor-pointer hover:brightness-110"
                        >
                          {catMap.get(id)?.name}
                          <span aria-hidden>×</span>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="grid max-h-[340px] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
                    {filteredTopics.map(({ topic, subject, root, matchesLevel }) => {
                      const selected = selectedTopicIds.includes(topic.id);
                      const disabled =
                        !selected && selectedTopicIds.length >= 2;
                      return (
                        <motion.button
                          key={topic.id}
                          type="button"
                          whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                          onClick={() => toggleTopic(topic.id)}
                          aria-pressed={selected}
                          className={cn(
                            "flex items-start justify-between gap-3 rounded-2xl border p-3.5 text-left transition-all cursor-pointer",
                            selected
                              ? "border-indigo-500 bg-indigo-500/12 ring-1 ring-indigo-500/40"
                              : disabled
                                ? "border-border/50 bg-secondary/20 opacity-55 hover:opacity-80"
                                : "border-border bg-secondary/25 hover:border-indigo-500/40 hover:bg-secondary/50"
                          )}
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground leading-snug">
                              {topic.name}
                            </p>
                            <p className="mt-1 truncate text-xs text-muted-foreground">
                              {root?.name}
                              {subject ? ` · ${subject.name}` : ""}
                            </p>
                            {matchesLevel && (
                              <span className="mt-1.5 inline-block text-[10px] font-semibold uppercase tracking-wide text-indigo-500">
                                Matches your track
                              </span>
                            )}
                          </div>
                          <motion.span
                            initial={false}
                            animate={{
                              scale: selected ? 1 : 0.85,
                            }}
                            className={cn(
                              "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors",
                              selected
                                ? "border-transparent brand-gradient text-white"
                                : "border-border bg-background"
                            )}
                          >
                            {selected && <Check className="h-3.5 w-3.5" />}
                          </motion.span>
                        </motion.button>
                      );
                    })}
                    {filteredTopics.length === 0 && (
                      <p className="col-span-full py-10 text-center text-sm text-muted-foreground">
                        No topics match &ldquo;{topicSearch}&rdquo;. Try clearing
                        the filter.
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <Button
                      variant="outline"
                      size="lg"
                      onClick={() => setStep(2)}
                      disabled={saving}
                    >
                      <ArrowLeft className="h-4 w-4" />
                      Back
                    </Button>
                    <Button
                      size="lg"
                      loading={saving}
                      disabled={selectedTopicIds.length !== 2}
                      onClick={handleFinish}
                    >
                      Finish setup ({selectedTopicIds.length}/2)
                      {!saving && <Check className="h-4 w-4" />}
                    </Button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </main>
    </div>
  );
}
