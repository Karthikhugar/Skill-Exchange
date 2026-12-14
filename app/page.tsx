"use client";

import * as React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Coins,
  Globe,
  MessageSquare,
  Play,
  PlayCircle,
  ShieldCheck,
  Star,
  Trophy,
  UploadCloud,
  Users,
} from "lucide-react";
import { BrandLogo, ThemeToggle } from "@/components/shared/brand-logo";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { useT } from "@/components/providers/i18n-provider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ProgressBar } from "@/components/ui/popover";

const STEPS = [
  {
    step: "01",
    title: "Learn",
    icon: BookOpen,
    desc: "Pick 2 free trial topics across CBSE, ICSE, State boards, or university streams in English, Hindi, or Kannada.",
  },
  {
    step: "02",
    title: "Test",
    icon: Award,
    desc: "Prove mastery with timed MCQs (50 pts) plus a 1–3 minute recorded explanation clip (50 pts).",
  },
  {
    step: "03",
    title: "Teach",
    icon: UploadCloud,
    desc: "Unlock Contributor Studio automatically on pass and publish crisp lessons in the subjects you master.",
  },
  {
    step: "04",
    title: "Earn",
    icon: Coins,
    desc: "Earn +50 test credits, +30 upload rewards when rated ≥ 3.5★, and 70% royalties on every unlock.",
  },
];

const STREAMS = [
  "CBSE",
  "ICSE",
  "State Boards",
  "10th – 12th",
  "Science",
  "Commerce",
  "Arts",
  "B.A",
  "B.Com",
  "M.Com",
  "Law",
  "Engineering",
];

const PILLARS = [
  {
    icon: ShieldCheck,
    title: "Recency-Weighted Credibility",
    desc: "Ratings from the last 90 days count 2× so clear, up-to-date peer explanations rise to the top.",
  },
  {
    icon: Globe,
    title: "English, Hindi & Kannada",
    desc: "Learn tough board and degree concepts in the language you think in, with zero paywall friction.",
  },
  {
    icon: MessageSquare,
    title: "Built-in Study assistant",
    desc: "Get grounded topic help and personalized next-lesson picks matched to your curriculum track.",
  },
  {
    icon: Trophy,
    title: "Fair Creator Economy",
    desc: "Contributors earn platform credits as students unlock and rate their verified lessons.",
  },
];

const TESTIMONIALS = [
  {
    name: "Ananya S.",
    role: "B.Tech Engineering · Contributor",
    initials: "AS",
    quote:
      "Passing the Dynamic Programming assessment took 15 minutes and let me start teaching juniors while earning credits for Law electives.",
  },
  {
    name: "Rohan K.",
    role: "CBSE & 12th Physics · Kannada",
    initials: "RK",
    quote:
      "Explaining Gauss Law and ray diagrams in Kannada helped 5+ classmates right away—and my held upload reward released automatically.",
  },
  {
    name: "Priya D.",
    role: "B.Com Honours · Hindi",
    initials: "PD",
    quote:
      "The 2 free trial topics let me verify the GST Input Tax Credit lessons before spending a single credit. Clean, fast, and focused.",
  },
];

export default function LandingPage() {
  const prefersReduced = useReducedMotion();
  const { t } = useT();

  const translatedSteps = [
    { ...STEPS[0], title: t("landing.step1Title"), desc: t("landing.step1Desc") },
    { ...STEPS[1], title: t("landing.step2Title"), desc: t("landing.step2Desc") },
    { ...STEPS[2], title: t("landing.step3Title"), desc: t("landing.step3Desc") },
    { ...STEPS[3], title: t("landing.step4Title"), desc: t("landing.step4Desc") },
  ];

  return (
    <div className="min-h-screen text-foreground brand-surface">
      {/* Floating Glass Header */}
      <header className="glass-chrome sticky top-3 z-30 mx-3 mt-3 rounded-2xl border sm:mx-6 lg:mx-auto lg:max-w-7xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" aria-label="SkillExchange Home">
            <BrandLogo />
          </Link>

          <nav
            aria-label="Landing sections"
            className="hidden items-center gap-6 text-sm font-medium text-muted-foreground md:flex"
          >
            <a href="#tracks" className="hover:text-foreground transition-colors">
              Tracks
            </a>
            <a
              href="#how-it-works"
              className="hover:text-foreground transition-colors"
            >
              How it works
            </a>
            <a
              href="#why-skillexchange"
              className="hover:text-foreground transition-colors"
            >
              Why us
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <LanguageSwitcher compact />
            <ThemeToggle />
            <Button
              variant="ghost"
              size="sm"
              asChild
              className="hidden sm:inline-flex"
            >
              <Link href="/login">{t("landing.signIn")}</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/signup">
                {t("landing.getStarted")}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Split 2-Column Hero */}
      <section className="pt-14 pb-16 sm:pt-20 sm:pb-24">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:px-8">
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="space-y-6 text-center lg:text-left"
          >
            <Badge tone="brand" className="px-3 py-1 text-xs">
              {t("landing.badge")}
            </Badge>

            <h1 className="text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl lg:text-[54px] lg:leading-[1.08]">
              {t("landing.heroTitle")}
            </h1>

            <p className="mx-auto max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg lg:mx-0">
              {t("landing.heroDesc")}
            </p>

            <div className="flex flex-col items-center justify-center gap-3 sm:flex-row lg:justify-start">
              <Button size="lg" asChild className="w-full sm:w-auto">
                <Link href="/signup">
                  {t("landing.getStarted")}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button
                variant="outline"
                size="lg"
                asChild
                className="w-full sm:w-auto"
              >
                <Link href="/login">
                  <PlayCircle className="h-4 w-4 text-primary" />
                  {t("landing.signIn")}
                </Link>
              </Button>
            </div>

            <div className="grid max-w-lg grid-cols-3 gap-3 pt-2 mx-auto lg:mx-0">
              {[
                { value: "114+", label: "Curriculum nodes" },
                { value: "3", label: "Indian languages" },
                { value: "2 Free", label: "Trial unlocks" },
              ].map((m) => (
                <div
                  key={m.label}
                  className="glass-panel rounded-xl border p-3 text-center"
                >
                  <p className="font-[family-name:var(--font-nunito)] text-xl font-extrabold text-foreground">
                    {m.value}
                  </p>
                  <p className="text-[11px] font-medium text-muted-foreground">
                    {m.label}
                  </p>
                </div>
              ))}
            </div>
          </motion.div>

          {/* Right Course Preview Card */}
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.35, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto w-full max-w-md lg:max-w-none"
          >
            <div className="animate-float-subtle glass-panel rounded-3xl border p-4 transition-shadow duration-300 hover:shadow-xl sm:p-5">
              <div className="relative aspect-video overflow-hidden rounded-xl bg-indigo-600 p-5 text-white flex flex-col justify-between dark:bg-indigo-950">
                <div className="flex items-center justify-between">
                  <span className="rounded-md bg-white/15 px-2.5 py-1 text-xs font-semibold">
                    Engineering · DSA
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-950/50 px-2.5 py-1 text-xs font-medium">
                    <Clock className="h-3 w-3" />
                    14:05
                  </span>
                </div>

                <div className="flex items-center justify-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-indigo-600 shadow-md">
                    <Play className="h-5 w-5 fill-current ml-0.5" />
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-[family-name:var(--font-nunito)] text-lg font-bold leading-tight">
                      Dynamic Programming Patterns
                    </p>
                    <p className="text-xs text-indigo-100">
                      By Ananya Sharma · English
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-xs font-bold text-slate-900">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                    4.9
                  </span>
                </div>
              </div>

              <div className="mt-4 space-y-3 px-1">
                <div className="flex items-center justify-between text-xs font-medium">
                  <span className="text-muted-foreground">
                    Skill Path Progress
                  </span>
                  <span className="font-semibold text-primary">
                    78% Complete
                  </span>
                </div>
                <ProgressBar value={78} />

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <Badge tone="success">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Credibility 93/100
                  </Badge>
                  <Badge tone="brand">
                    <Users className="h-3.5 w-3.5" />
                    Peer-Verified
                  </Badge>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Category Tracks */}
      <section id="tracks" className="py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
            <div className="mb-5 flex flex-col items-center justify-between gap-3 text-center sm:flex-row sm:text-left">
              <div>
                <Badge tone="brand" className="mb-2">
                  Structured Syllabus Tree
                </Badge>
                <h2 className="text-xl font-bold sm:text-2xl">
                  14 Indian boards, streams &amp; university tracks
                </h2>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link href="/signup">
                  Pick your 2 free topics
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>

            <div className="flex flex-wrap gap-2">
              {STREAMS.map((name) => (
                <Link
                  key={name}
                  href="/signup"
                  className="rounded-xl border border-border bg-secondary/50 px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary"
                >
                  {name}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 4-Step How It Works */}
      <section id="how-it-works" className="py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <Badge tone="outline" className="mb-3">
              How it works
            </Badge>
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              {t("landing.howItWorksTitle")}
            </h2>
            <p className="mt-3 text-sm text-muted-foreground sm:text-base">
              {t("landing.howItWorksEyebrow")}
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {translatedSteps.map((item, idx) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.title}
                  initial={prefersReduced ? false : { opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  whileHover={prefersReduced ? undefined : { y: -5 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{
                    duration: 0.28,
                    delay: idx * 0.05,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="glass-panel flex flex-col rounded-2xl border p-6 transition-[border-color,box-shadow] duration-200 hover:border-primary/40 hover:shadow-lg"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="text-xs font-bold text-muted-foreground">
                      Step {item.step}
                    </span>
                  </div>
                  <h3 className="mt-5 text-lg font-bold text-foreground">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {item.desc}
                  </p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Why SkillExchange + Student Voices */}
      <section id="why-skillexchange" className="py-16 border-t border-border">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-14">
          <div>
            <div className="mx-auto max-w-2xl text-center">
              <Badge tone="brand" className="mb-3">
                Why SkillExchange
              </Badge>
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
                {t("landing.pillarsTitle")}
              </h2>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {PILLARS.map((p) => {
                const Icon = p.icon;
                return (
                  <motion.div
                    key={p.title}
                    initial={prefersReduced ? false : { opacity: 0, y: 14 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    whileHover={prefersReduced ? undefined : { y: -4 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    className="glass-panel rounded-2xl border p-6 transition-[border-color,box-shadow] duration-200 hover:border-primary/40 hover:shadow-lg"
                  >
                    <span className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                      <Icon className="h-5 w-5" />
                    </span>
                    <h3 className="text-base font-bold text-foreground">
                      {p.title}
                    </h3>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {p.desc}
                    </p>
                  </motion.div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {TESTIMONIALS.map((t) => (
              <div
                key={t.name}
                className="glass-panel flex flex-col justify-between rounded-2xl border p-6"
              >
                <div>
                  <div className="mb-3 flex items-center gap-0.5">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <Star
                        key={i}
                        className="h-4 w-4 fill-amber-400 text-amber-400"
                      />
                    ))}
                  </div>
                  <p className="text-sm leading-relaxed text-foreground/90">
                    &ldquo;{t.quote}&rdquo;
                  </p>
                </div>
                <div className="mt-5 flex items-center gap-3 border-t border-border pt-4">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-xs font-bold text-foreground">
                    {t.initials}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {t.name}
                    </p>
                    <p className="text-xs text-muted-foreground">{t.role}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="py-14 pb-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl bg-indigo-600 p-8 text-center text-white sm:p-14 dark:bg-indigo-950 dark:border dark:border-border">
            <h2 className="text-2xl font-bold tracking-tight sm:text-4xl">
              {t("landing.ctaTitle")}
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-indigo-100 sm:text-base">
              {t("landing.ctaDesc")}
            </p>
            <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button
                variant="secondary"
                size="lg"
                asChild
                className="w-full bg-white text-indigo-700 hover:bg-indigo-50 border-transparent sm:w-auto"
              >
                <Link href="/signup">
                  {t("landing.ctaButton")}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button
                variant="outline"
                size="lg"
                asChild
                className="w-full border-white/30 bg-transparent text-white hover:bg-white/10 sm:w-auto"
              >
                <Link href="/login">
                  <CheckCircle2 className="h-4 w-4" />
                  {t("landing.signIn")}
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="glass-chrome border-t py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-muted-foreground sm:flex-row sm:px-6 lg:px-8">
          <BrandLogo />
          <p>
            © {new Date().getFullYear()} SkillExchange. Built for learners who
            teach.
          </p>
          <div className="flex items-center gap-4 font-medium">
            <Link href="/login" className="hover:text-foreground">
              Sign in
            </Link>
            <Link href="/signup" className="hover:text-foreground">
              Sign up
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
