"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Calendar,
  Check,
  Clock,
  Copy,
  Download,
  FileQuestion,
  Search,
  ShieldCheck,
  ShieldX,
} from "lucide-react";
import { toast } from "sonner";
import type { PublicCertificateVerification } from "@/lib/types";
import { BrandLogo, ThemeToggle } from "@/components/shared/brand-logo";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageMotion } from "@/components/shared/motion";

export function VerifyCertificateView({
  code,
  result,
  rateLimited = false,
  retryAfterSec = 0,
  verifyUrl,
}: {
  code: string;
  result: PublicCertificateVerification | null;
  rateLimited?: boolean;
  retryAfterSec?: number;
  verifyUrl: string;
}) {
  const router = useRouter();
  const [lookup, setLookup] = React.useState("");
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(verifyUrl);
      setCopied(true);
      toast.success("Verification link copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy link");
    }
  };

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = lookup.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!cleaned) {
      toast.error("Enter a 10-character certificate serial code");
      return;
    }
    router.push(`/verify/${encodeURIComponent(cleaned)}`);
  };

  const status = rateLimited ? "rate_limited" : result?.status ?? "not_found";

  return (
    <div className="brand-surface min-h-screen text-foreground">
      <header className="glass-chrome border-b">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link href="/" aria-label="SkillExchange home">
            <BrandLogo />
          </Link>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link href="/login">Sign in</Link>
            </Button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
        <PageMotion className="space-y-6">
          <div className="text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-500">
              Public Credential Verification
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              Certificate Verification
            </h1>
          </div>

          {status === "rate_limited" ? (
            <Card className="border-amber-500/40">
              <CardContent className="p-8 text-center">
                <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                  <Clock className="h-7 w-7" />
                </span>
                <Badge tone="warning" className="mb-2">
                  RATE LIMITED
                </Badge>
                <h2 className="text-xl font-bold">Too many verification requests</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  Please wait {retryAfterSec} second{retryAfterSec === 1 ? "" : "s"}{" "}
                  and refresh this page to verify the credential.
                </p>
              </CardContent>
            </Card>
          ) : status === "valid" && result ? (
            <Card className="overflow-hidden border-emerald-500/40">
              <div className="flex items-center justify-between bg-emerald-600 px-6 py-4 text-white">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="h-6 w-6 shrink-0" />
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-100">
                      Status
                    </p>
                    <p className="text-lg font-bold tracking-wide">VALID</p>
                  </div>
                </div>
                <span className="rounded-lg bg-white/15 px-3 py-1 font-mono text-xs font-semibold tracking-wider">
                  {result.code}
                </span>
              </div>

              <CardContent className="space-y-6 p-6 sm:p-8">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Awarded to
                  </p>
                  <p className="mt-1 text-2xl font-bold tracking-tight text-foreground">
                    {result.recipient_name}
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-secondary/30 p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Verified Skill Assessment
                  </p>
                  <p className="mt-1 text-lg font-semibold text-foreground">
                    {result.skill_title}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-border p-4">
                    <p className="text-xs text-muted-foreground">Final Score</p>
                    <p className="mt-1 text-xl font-bold text-foreground">
                      {Number(result.score ?? 0).toFixed(1)} / 100
                    </p>
                  </div>
                  <div className="rounded-xl border border-border p-4">
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Calendar className="h-3.5 w-3.5" />
                      Issued On
                    </p>
                    <p className="mt-1 text-base font-semibold text-foreground">
                      {result.issued_at
                        ? new Date(result.issued_at).toLocaleDateString(
                            "en-IN",
                            {
                              day: "numeric",
                              month: "long",
                              year: "numeric",
                            }
                          )
                        : "—"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5 pt-2">
                  <Button asChild>
                    <a
                      href={`/api/certificates/${result.code}/pdf`}
                      download={`SkillExchange-Certificate-${result.code}.pdf`}
                    >
                      <Download className="h-4 w-4" />
                      Download PDF
                    </a>
                  </Button>
                  <Button variant="outline" onClick={handleCopy}>
                    {copied ? (
                      <Check className="h-4 w-4 text-emerald-500" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    Copy verification link
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : status === "revoked" && result ? (
            <Card className="overflow-hidden border-rose-500/40">
              <div className="flex items-center justify-between bg-rose-600 px-6 py-4 text-white">
                <div className="flex items-center gap-2.5">
                  <ShieldX className="h-6 w-6 shrink-0" />
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-rose-100">
                      Status
                    </p>
                    <p className="text-lg font-bold tracking-wide">REVOKED</p>
                  </div>
                </div>
                <span className="rounded-lg bg-white/15 px-3 py-1 font-mono text-xs font-semibold tracking-wider">
                  {result.code}
                </span>
              </div>

              <CardContent className="space-y-4 p-6 sm:p-8">
                <p className="text-sm text-muted-foreground">
                  This certificate was previously issued by SkillExchange and has
                  since been revoked. It is no longer valid as proof of
                  assessment completion.
                </p>
                <div className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-secondary/30 p-4 text-sm sm:grid-cols-2">
                  <div>
                    <p className="text-xs text-muted-foreground">Recipient</p>
                    <p className="font-semibold text-foreground">
                      {result.recipient_name}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Assessment</p>
                    <p className="font-semibold text-foreground">
                      {result.skill_title}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Original Score</p>
                    <p className="font-semibold text-foreground">
                      {Number(result.score ?? 0).toFixed(1)} / 100
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Issued On</p>
                    <p className="font-semibold text-foreground">
                      {result.issued_at
                        ? new Date(result.issued_at).toLocaleDateString(
                            "en-IN",
                            {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            }
                          )
                        : "—"}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card className="border-border">
              <CardContent className="p-8 text-center">
                <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
                  <FileQuestion className="h-7 w-7" />
                </span>
                <Badge tone="outline" className="mb-2 font-semibold">
                  NOT FOUND
                </Badge>
                <h2 className="text-xl font-bold">Certificate not found</h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                  No SkillExchange credential matches serial code{" "}
                  <span className="font-mono font-semibold text-foreground">
                    {code.toUpperCase()}
                  </span>
                  . Double-check the 10-character code on the document.
                </p>
              </CardContent>
            </Card>
          )}

          {/* Verify another code */}
          <Card>
            <CardContent className="p-5">
              <form
                onSubmit={handleLookup}
                className="flex flex-col gap-3 sm:flex-row"
              >
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={lookup}
                    onChange={(e) => setLookup(e.target.value.toUpperCase())}
                    placeholder="Check another 10-character serial code..."
                    aria-label="Certificate serial code"
                    maxLength={12}
                    className="pl-9 font-mono uppercase"
                  />
                </div>
                <Button type="submit">
                  Verify
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            </CardContent>
          </Card>
        </PageMotion>
      </main>
    </div>
  );
}
