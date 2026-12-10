"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Mail, Send } from "lucide-react";
import { toast } from "sonner";
import { BrandLogo, ThemeToggle } from "@/components/shared/brand-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

export default function ConfirmErrorPage() {
  const [email, setEmail] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [sentMessage, setSentMessage] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSentMessage(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMessage("Please enter a valid email address.");
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/auth/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || "Could not resend confirmation email.");
        toast.error(data.error || "Could not resend confirmation email.");
        return;
      }
      setSentMessage(
        data.message || "Confirmation email sent. Please check your inbox."
      );
      toast.success("Confirmation email sent.");
    } catch {
      setErrorMessage("Network error. Please try again.");
      toast.error("Network error. Please try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link href="/" aria-label="SkillExchange Home">
            <BrandLogo />
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 items-center px-4 py-12">
        <Card className="w-full">
          <CardContent className="p-6 sm:p-8 space-y-5">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400">
              <AlertCircle className="h-6 w-6" />
            </div>

            <div className="space-y-1.5">
              <h1 className="text-xl font-bold tracking-tight">
                This confirmation link has expired or was already used
              </h1>
              <p className="text-sm text-muted-foreground">
                Request a fresh confirmation link below, or return to sign in if
                your account is already confirmed.
              </p>
            </div>

            {sentMessage && (
              <div
                role="status"
                className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300"
              >
                {sentMessage}
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300"
              >
                {errorMessage}
              </div>
            )}

            <form onSubmit={handleResend} noValidate className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="resend-email">Email address</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="resend-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="pl-10"
                  />
                </div>
              </div>

              <Button type="submit" loading={sending} className="w-full">
                {!sending && <Send className="h-4 w-4" />}
                Resend confirmation email
              </Button>
            </form>

            <div className="border-t border-border pt-4">
              <Button variant="ghost" size="sm" asChild className="w-full">
                <Link href="/login">
                  <ArrowLeft className="h-4 w-4" />
                  Back to login
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
