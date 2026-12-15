"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Send,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { buildSiteUrl } from "@/lib/site-url";
import { BrandLogo, ThemeToggle } from "@/components/shared/brand-logo";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { useT } from "@/components/providers/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { PageMotion } from "@/components/shared/motion";

export function AuthSplitForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next");
  const initialRef = (searchParams.get("ref") || "").trim().toUpperCase().slice(0, 8);
  const { t } = useT();

  const [fullName, setFullName] = React.useState("");
  const [referralCode, setReferralCode] = React.useState(initialRef);
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [showAccessKey, setShowAccessKey] = React.useState(false);
  const [accessKey, setAccessKey] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [resending, setResending] = React.useState(false);
  const [showResendBox, setShowResendBox] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [infoNotice, setInfoNotice] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<{
    fullName?: string;
    email?: string;
    password?: string;
  }>({});

  // Parse Supabase #error=... hash on /login cleanly and show a toast
  React.useEffect(() => {
    if (mode !== "login" || typeof window === "undefined") return;
    const hash = window.location.hash;
    if (!hash || !hash.includes("error")) return;

    const params = new URLSearchParams(hash.replace(/^#/, ""));
    const errCode = params.get("error_code") || params.get("error") || "";
    const errDesc = params.get("error_description") || "";

    const friendly = /otp_expired|access_denied|expired/i.test(
      `${errCode} ${errDesc}`
    )
      ? "This confirmation link has expired or was already used."
      : errDesc.replace(/\+/g, " ") || "Authentication link could not be verified.";

    toast.error(friendly);
    setFormError(friendly);
    setShowResendBox(true);

    // Strip raw error hash from address bar
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search
    );
  }, [mode]);

  const validate = () => {
    const errs: typeof fieldErrors = {};
    if (mode === "signup" && fullName.trim().length < 2) {
      errs.fullName = "Please enter your full name (at least 2 characters).";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errs.email = "Please enter a valid email address.";
    }
    if (password.length < 6) {
      errs.password = "Password must be at least 6 characters.";
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleResendConfirmation = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast.error("Enter your email address above first.");
      return;
    }
    setResending(true);
    try {
      const res = await fetch("/api/auth/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Could not resend confirmation email.");
        return;
      }
      setInfoNotice(data.message || "Confirmation email sent. Check your inbox.");
      setFormError(null);
      toast.success("Confirmation email sent.");
    } catch {
      toast.error("Could not resend confirmation email.");
    } finally {
      setResending(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setInfoNotice(null);
    setShowResendBox(false);
    if (!validate()) return;

    setLoading(true);
    try {
      if (mode === "login") {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: email.trim(),
            password,
            accessKey: showAccessKey ? accessKey : "",
            next: nextPath || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          const msg = data.error || "Invalid credentials";
          setFormError(msg);
          if (data.unconfirmed) setShowResendBox(true);
          toast.error(msg);
          return;
        }
        toast.success("Signed in");
        router.push(data.redirectTo || "/dashboard");
        router.refresh();
      } else {
        const cleanRef = referralCode.trim().toUpperCase();
        if (cleanRef && typeof window !== "undefined") {
          try {
            window.localStorage.setItem("skillexchange_pending_ref", cleanRef);
          } catch {
            // ignore storage errors
          }
        }
        const supabase = createClient();
        const fallbackOrigin =
          typeof window !== "undefined" ? window.location.origin : undefined;
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim(),
              ...(cleanRef ? { referral_code: cleanRef } : {}),
            },
            emailRedirectTo: buildSiteUrl("/auth/callback", fallbackOrigin),
          },
        });
        if (error) {
          setFormError(error.message);
          toast.error(error.message);
          return;
        }

        // Supabase returns an empty identities array (and sends no email) if the email is already registered
        if (
          data.user &&
          Array.isArray(data.user.identities) &&
          data.user.identities.length === 0
        ) {
          const msg =
            "An account with this email already exists. Please sign in instead, or use a new email address.";
          setFormError(msg);
          toast.error(msg);
          return;
        }

        if (data.session) {
          toast.success("Account created. Let's set up your topics.");
          router.push("/onboarding");
          router.refresh();
        } else {
          toast.success("Check your email to confirm your account.");
          setInfoNotice(
            "We sent a confirmation link to your email. Confirm your account, then sign in."
          );
          setShowResendBox(true);
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Authentication failed.";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="brand-surface grid min-h-screen grid-cols-1 gap-6 p-4 sm:p-6 lg:grid-cols-2">
      {/* Left Form Card */}
      <div className="glass-panel flex flex-col justify-between rounded-3xl border p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <Link href="/" aria-label="SkillExchange Home">
            <BrandLogo />
          </Link>
          <div className="flex items-center gap-2">
            <LanguageSwitcher compact />
            <ThemeToggle />
          </div>
        </div>

        <PageMotion className="mx-auto my-auto w-full max-w-md py-8">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {mode === "login" ? t("auth.welcomeBack") : t("auth.createAccount")}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {mode === "login" ? t("auth.signInDesc") : t("auth.signUpDesc")}
          </p>

          {infoNotice && (
            <div
              role="status"
              className="mt-5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300"
            >
              {infoNotice}
            </div>
          )}

          {formError && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300"
            >
              {formError}
            </div>
          )}

          {showResendBox && (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-border bg-secondary/50 px-4 py-2.5 text-xs">
              <span className="text-muted-foreground">
                Need a new confirmation link?
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={resending}
                onClick={handleResendConfirmation}
              >
                {!resending && <Send className="h-3.5 w-3.5" />}
                Resend email
              </Button>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
            {mode === "signup" && (
              <div className="space-y-1.5">
                <Label htmlFor="full-name">{t("auth.fullName")}</Label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="full-name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Aarav Verma"
                    autoComplete="name"
                    className="pl-10"
                    aria-invalid={Boolean(fieldErrors.fullName)}
                  />
                </div>
                {fieldErrors.fullName && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">
                    {fieldErrors.fullName}
                  </p>
                )}
              </div>
            )}

            {mode === "signup" && (
              <div className="space-y-1.5">
                <Label htmlFor="ref-code">Referral code (optional)</Label>
                <Input
                  id="ref-code"
                  value={referralCode}
                  onChange={(e) =>
                    setReferralCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))
                  }
                  placeholder="8-character invite code"
                  maxLength={8}
                  className="font-mono uppercase tracking-wider"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="email">{t("auth.email")}</Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  className="pl-10"
                  aria-invalid={Boolean(fieldErrors.email)}
                />
              </div>
              {fieldErrors.email && (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">{t("auth.password")}</Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  className="pl-10 pr-11"
                  aria-invalid={Boolean(fieldErrors.password)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {fieldErrors.password && (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {fieldErrors.password}
                </p>
              )}
            </div>

            {/* Collapsed neutral access-key input on Login only */}
            {mode === "login" && (
              <div className="pt-0.5">
                {!showAccessKey ? (
                  <button
                    type="button"
                    onClick={() => setShowAccessKey(true)}
                    className="text-xs font-medium text-muted-foreground hover:text-foreground underline-offset-4 hover:underline cursor-pointer"
                  >
                    {t("auth.accessKeyToggle")}
                  </button>
                ) : (
                  <div className="space-y-1.5 rounded-xl border border-border bg-secondary/35 p-3">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="access-key" className="text-xs">
                        {t("auth.accessKeyLabel")}
                      </Label>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAccessKey(false);
                          setAccessKey("");
                        }}
                        className="text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        Hide
                      </button>
                    </div>
                    <div className="relative">
                      <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="access-key"
                        type="password"
                        value={accessKey}
                        onChange={(e) => setAccessKey(e.target.value)}
                        placeholder="Enter access key"
                        autoComplete="off"
                        className="h-10 pl-9 text-sm"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            <Button
              type="submit"
              size="lg"
              loading={loading}
              className="mt-2 w-full"
            >
              {mode === "login" ? "Sign in" : "Create account"}
              {!loading && <ArrowRight className="h-4 w-4" />}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            {mode === "login" ? (
              <>
                New to SkillExchange?{" "}
                <Link
                  href="/signup"
                  className="font-semibold text-primary hover:underline"
                >
                  Create an account
                </Link>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <Link
                  href="/login"
                  className="font-semibold text-primary hover:underline"
                >
                  Sign in
                </Link>
              </>
            )}
          </p>
        </PageMotion>

        <p className="text-xs text-muted-foreground">
          Protected with PostgreSQL Row Level Security.
        </p>
      </div>

      {/* Right Clean Solid-Indigo Panel */}
      <div className="hidden rounded-2xl bg-indigo-600 p-12 text-white lg:flex lg:flex-col lg:justify-between dark:bg-indigo-950/90 dark:border dark:border-border">
        <div className="text-xs font-semibold uppercase tracking-wider text-indigo-200">
          Learn · Test · Teach · Earn
        </div>

        <div className="max-w-md space-y-6">
          <h2 className="text-3xl font-bold leading-tight tracking-tight">
            Peer explanations rated by real students, built for clarity.
          </h2>
          <ul className="space-y-3.5 text-sm text-indigo-100">
            {[
              "Structured curriculum tree across CBSE, ICSE, State, 10th–12th, Commerce, Science, Arts, Law & Engineering",
              "2 free trial lessons in your selected focus topics",
              "Pass skill assessments to earn +50 credits and unlock Contributor Studio",
            ].map((point) => (
              <li key={point} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-white/15 bg-white/10 p-5">
          <p className="text-sm font-medium">
            &ldquo;Explaining a concept clearly is the fastest way to prove you
            truly understand it.&rdquo;
          </p>
          <p className="mt-2 text-xs text-indigo-200">
            SkillExchange Community Principle
          </p>
        </div>
      </div>
    </div>
  );
}
