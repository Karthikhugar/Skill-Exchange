"use client";

import * as React from "react";
import Link from "next/link";
import {
  ExternalLink,
  FileBadge2,
  Search,
  ShieldCheck,
  ShieldX,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { CertificateRecord } from "@/lib/types";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageMotion } from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";

export function AdminCertificatesView({
  initialCertificates,
}: {
  initialCertificates: CertificateRecord[];
}) {
  const [certs, setCerts] =
    React.useState<CertificateRecord[]>(initialCertificates);
  const [query, setQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<
    "all" | "valid" | "revoked"
  >("all");

  const [revokingCert, setRevokingCert] =
    React.useState<CertificateRecord | null>(null);
  const [reason, setReason] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return certs.filter((c) => {
      if (statusFilter === "valid" && c.revoked) return false;
      if (statusFilter === "revoked" && !c.revoked) return false;
      if (!q) return true;
      return (
        c.code.toLowerCase().includes(q) ||
        (c.recipient_name ?? "").toLowerCase().includes(q) ||
        (c.test_title ?? "").toLowerCase().includes(q)
      );
    });
  }, [certs, query, statusFilter]);

  const handleRevoke = async () => {
    if (!revokingCert) return;
    if (!reason.trim()) {
      toast.error("Enter a revocation reason");
      return;
    }
    setSubmitting(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("revoke_certificate", {
        p_code: revokingCert.code,
        p_reason: reason.trim(),
      });
      if (error) throw error;
      setCerts((prev) =>
        prev.map((c) =>
          c.id === revokingCert.id
            ? {
                ...c,
                revoked: true,
                revoked_reason: data?.revoked_reason ?? reason.trim(),
                revoked_at: data?.revoked_at ?? new Date().toISOString(),
              }
            : c
        )
      );
      toast.success(`Certificate ${revokingCert.code} revoked`);
      setRevokingCert(null);
      setReason("");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not revoke certificate"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const validCount = certs.filter((c) => !c.revoked).length;
  const revokedCount = certs.length - validCount;

  return (
    <PageMotion className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight">
            Issued Certificates
          </h2>
          <p className="text-sm text-muted-foreground">
            Audit serial credentials and revoke compromised certificates.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <Badge tone="success">{validCount} valid</Badge>
          <Badge tone="danger">{revokedCount} revoked</Badge>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by code, learner, or assessment..."
            aria-label="Search certificates"
            className="pl-9"
          />
        </div>
        <div className="flex gap-1.5">
          {(["all", "valid", "revoked"] as const).map((st) => (
            <Button
              key={st}
              size="sm"
              variant={statusFilter === st ? "primary" : "outline"}
              onClick={() => setStatusFilter(st)}
              className="capitalize"
            >
              {st}
            </Button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<FileBadge2 className="h-6 w-6" />}
          title="No certificates match your filter"
          description="Issued certificates appear here once learners claim credentials for passed assessments."
        />
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="border-b border-border bg-secondary/40 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Serial</th>
                  <th className="px-4 py-3 font-semibold">Recipient</th>
                  <th className="px-4 py-3 font-semibold">Assessment</th>
                  <th className="px-4 py-3 font-semibold">Score</th>
                  <th className="px-4 py-3 font-semibold">Issued</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((cert) => (
                  <tr
                    key={cert.id}
                    className="transition-colors hover:bg-secondary/20"
                  >
                    <td className="px-4 py-3 font-mono text-xs font-semibold">
                      {cert.code}
                    </td>
                    <td className="px-4 py-3 font-medium text-foreground">
                      {cert.recipient_name || "Learner"}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {cert.test_title || "Skill Assessment"}
                    </td>
                    <td className="px-4 py-3 font-medium">
                      {Number(cert.score).toFixed(1)}/100
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {new Date(cert.issued_at).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </td>
                    <td className="px-4 py-3">
                      {cert.revoked ? (
                        <div>
                          <Badge tone="danger" className="gap-1">
                            <ShieldX className="h-3 w-3" />
                            Revoked
                          </Badge>
                          {cert.revoked_reason && (
                            <p className="mt-1 max-w-[200px] truncate text-[11px] text-muted-foreground">
                              {cert.revoked_reason}
                            </p>
                          )}
                        </div>
                      ) : (
                        <Badge tone="success" className="gap-1">
                          <ShieldCheck className="h-3 w-3" />
                          Valid
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button size="sm" variant="ghost" asChild>
                          <Link
                            href={`/verify/${cert.code}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Verify ${cert.code}`}
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                        </Button>
                        {!cert.revoked && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setRevokingCert(cert);
                              setReason("");
                            }}
                            className="border-rose-500/30 text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
                          >
                            Revoke
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Revoke confirmation dialog */}
      <Dialog
        open={Boolean(revokingCert)}
        onOpenChange={(o) => !o && !submitting && setRevokingCert(null)}
      >
        <DialogContent className="max-w-md">
          <DialogTitle>Revoke Certificate</DialogTitle>
          <DialogDescription>
            Revoking serial{" "}
            <strong className="font-mono text-foreground">
              {revokingCert?.code}
            </strong>{" "}
            immediately marks the public verification page as REVOKED and blocks
            PDF downloads.
          </DialogDescription>
          <div className="mt-4 space-y-2">
            <Label htmlFor="revoke-reason">Revocation reason</Label>
            <Textarea
              id="revoke-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Confirmed assessment policy violation"
            />
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setRevokingCert(null)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={handleRevoke}
              loading={submitting}
            >
              Confirm revoke
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </PageMotion>
  );
}
