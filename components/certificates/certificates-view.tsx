"use client";

import * as React from "react";
import Link from "next/link";
import QRCode from "qrcode";
import {
  Award,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileBadge2,
  QrCode,
  ShieldCheck,
  ShieldX,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { CertificateRecord } from "@/lib/types";
import { useT } from "@/components/providers/i18n-provider";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageMotion, StaggerCard, StaggerGrid } from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";

export interface UnissuedAttemptItem {
  attempt_id: string;
  test_id: string;
  test_title: string;
  score: number;
  created_at: string;
}

export function CertificatesView({
  initialCertificates,
  initialUnissued,
  siteUrl,
}: {
  initialCertificates: CertificateRecord[];
  initialUnissued: UnissuedAttemptItem[];
  siteUrl: string;
}) {
  const [certificates, setCertificates] =
    React.useState<CertificateRecord[]>(initialCertificates);
  const [unissued, setUnissued] =
    React.useState<UnissuedAttemptItem[]>(initialUnissued);
  const [issuingId, setIssuingId] = React.useState<string | null>(null);
  const [copiedCode, setCopiedCode] = React.useState<string | null>(null);

  const [qrCert, setQrCert] = React.useState<CertificateRecord | null>(null);
  const [qrDataUrl, setQrDataUrl] = React.useState<string | null>(null);
  const { t } = useT();

  const getVerifyUrl = React.useCallback(
    (code: string) => `${siteUrl.replace(/\/$/, "")}/verify/${code}`,
    [siteUrl]
  );

  React.useEffect(() => {
    if (!qrCert) {
      setQrDataUrl(null);
      return;
    }
    let active = true;
    QRCode.toDataURL(getVerifyUrl(qrCert.code), {
      width: 260,
      margin: 2,
      color: { dark: "#1E1B4B", light: "#FFFFFF" },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) toast.error("Could not generate QR code");
      });
    return () => {
      active = false;
    };
  }, [qrCert, getVerifyUrl]);

  const handleCopyLink = async (code: string) => {
    try {
      await navigator.clipboard.writeText(getVerifyUrl(code));
      setCopiedCode(code);
      toast.success("Verification link copied");
      setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 2000);
    } catch {
      toast.error("Could not copy link");
    }
  };

  const handleIssue = async (item: UnissuedAttemptItem) => {
    setIssuingId(item.attempt_id);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("issue_certificate", {
        p_attempt_id: item.attempt_id,
      });
      if (error) throw error;
      if (data) {
        const newCert: CertificateRecord = {
          ...data,
          score: Number(data.score),
          test_title: item.test_title,
        };
        setCertificates((prev) => [newCert, ...prev]);
        setUnissued((prev) =>
          prev.filter((u) => u.attempt_id !== item.attempt_id)
        );
        toast.success(`Certificate issued (${newCert.code})`);
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not issue certificate"
      );
    } finally {
      setIssuingId(null);
    }
  };

  return (
    <PageMotion className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-500">
            {t("certificates.eyebrow")}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            {t("certificates.title")}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            {t("certificates.subtitle")}
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link href="/tests">
            <Award className="h-4 w-4" />
            {t("certificates.takeTest")}
          </Link>
        </Button>
      </div>

      {/* Unissued passed attempts ready to claim */}
      {unissued.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            {t("certificates.readyToClaim")} ({unissued.length})
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {unissued.map((item) => (
              <Card
                key={item.attempt_id}
                className="border-indigo-500/30 bg-indigo-50/40 dark:bg-indigo-500/5"
              >
                <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
                  <div className="min-w-0">
                    <Badge tone="success" className="mb-1.5">
                      Passed · {Math.round(item.score)}/100
                    </Badge>
                    <h3 className="font-semibold text-foreground">
                      {item.test_title}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Completed{" "}
                      {new Date(item.created_at).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => handleIssue(item)}
                    loading={issuingId === item.attempt_id}
                  >
                    <FileBadge2 className="h-4 w-4" />
                    {t("certificates.issueBtn")}
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* Issued certificates */}
      {certificates.length === 0 && unissued.length === 0 ? (
        <EmptyState
          icon={<FileBadge2 className="h-6 w-6" />}
          title={t("certificates.emptyTitle")}
          description={t("certificates.emptyDesc")}
          action={
            <Button asChild>
              <Link href="/tests">{t("certificates.takeTest")}</Link>
            </Button>
          }
        />
      ) : certificates.length > 0 ? (
        <StaggerGrid className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {certificates.map((cert) => {
            const verifyUrl = getVerifyUrl(cert.code);
            return (
              <StaggerCard key={cert.id}>
                <Card className="h-full border-border transition-colors hover:border-indigo-500/40">
                  <CardContent className="flex h-full flex-col p-6">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600/10 text-indigo-600 dark:text-indigo-400">
                          <FileBadge2 className="h-5 w-5" />
                        </span>
                        <div>
                          <p className="font-mono text-xs font-semibold tracking-wider text-muted-foreground">
                            {cert.code}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Issued{" "}
                            {new Date(cert.issued_at).toLocaleDateString(
                              "en-IN",
                              {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              }
                            )}
                          </p>
                        </div>
                      </div>
                      {cert.revoked ? (
                        <Badge tone="danger" className="gap-1">
                          <ShieldX className="h-3 w-3" />
                          {t("certificates.revoked")}
                        </Badge>
                      ) : (
                        <Badge tone="success" className="gap-1">
                          <ShieldCheck className="h-3 w-3" />
                          {t("certificates.valid")}
                        </Badge>
                      )}
                    </div>

                    <div className="mt-4">
                      <h2 className="text-lg font-bold tracking-tight text-foreground">
                        {cert.test_title || "Skill Assessment"}
                      </h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Assessment score:{" "}
                        <strong className="text-foreground">
                          {Number(cert.score).toFixed(1)} / 100
                        </strong>
                      </p>
                      {cert.revoked && cert.revoked_reason && (
                        <p className="mt-2 rounded-lg border border-rose-500/30 bg-rose-500/5 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
                          Reason: {cert.revoked_reason}
                        </p>
                      )}
                    </div>

                    <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
                      {!cert.revoked && (
                        <Button size="sm" asChild>
                          <a
                            href={`/api/certificates/${cert.code}/pdf`}
                            download={`SkillExchange-Certificate-${cert.code}.pdf`}
                          >
                            <Download className="h-3.5 w-3.5" />
                            {t("certificates.downloadPdf")}
                          </a>
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleCopyLink(cert.code)}
                      >
                        {copiedCode === cert.code ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {t("certificates.copyLink")}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setQrCert(cert)}
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        {t("certificates.showQr")}
                      </Button>
                      <Button size="sm" variant="ghost" asChild>
                        <Link
                          href={verifyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open public verification page for ${cert.code}`}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </StaggerCard>
            );
          })}
        </StaggerGrid>
      ) : null}

      {/* QR Code Dialog */}
      <Dialog open={Boolean(qrCert)} onOpenChange={(o) => !o && setQrCert(null)}>
        <DialogContent className="max-w-sm text-center">
          <DialogTitle>Verification QR Code</DialogTitle>
          <DialogDescription>
            Anyone can scan this QR code to verify your SkillExchange credential
            without signing in.
          </DialogDescription>
          {qrCert && (
            <div className="mt-4 flex flex-col items-center gap-4">
              <div className="flex h-60 w-60 items-center justify-center rounded-2xl border border-border bg-white p-3">
                {qrDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={qrDataUrl}
                    alt={`QR code for certificate ${qrCert.code}`}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <span className="text-xs text-slate-500">Generating QR...</span>
                )}
              </div>
              <div className="w-full rounded-xl bg-secondary/50 px-3 py-2 text-xs">
                <p className="font-mono font-semibold text-foreground">
                  {qrCert.code}
                </p>
                <p className="mt-0.5 truncate text-muted-foreground">
                  {getVerifyUrl(qrCert.code)}
                </p>
              </div>
              <div className="flex w-full gap-2">
                <Button
                  className="flex-1"
                  variant="outline"
                  onClick={() => handleCopyLink(qrCert.code)}
                >
                  <Copy className="h-4 w-4" />
                  Copy link
                </Button>
                <Button className="flex-1" asChild>
                  <Link
                    href={`/verify/${qrCert.code}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Open page
                  </Link>
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </PageMotion>
  );
}
