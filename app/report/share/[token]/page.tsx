import Link from "next/link";
import type { Metadata } from "next";
import { ShieldAlert } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ProgressReportView,
  type ProgressReportData,
} from "@/components/report/progress-report-view";

export const metadata: Metadata = {
  title: "Shared Progress Report",
  robots: { index: false, follow: false },
};

export default async function SharedProgressReportPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const supabase = await createClient();

  const { data } = await supabase.rpc("get_shared_progress_report", {
    p_token: token,
  });

  if (!data || !data.valid || !data.report) {
    const reason = data?.reason || "not_found";
    const msg =
      reason === "revoked"
        ? "This shared progress report link has been revoked by the learner."
        : reason === "expired"
          ? "This shared progress report link has expired."
          : "This shared progress report link could not be found.";

    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-4 py-12">
        <div className="mb-6">
          <BrandLogo />
        </div>
        <Card className="w-full">
          <CardContent className="space-y-4 p-8 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
              <ShieldAlert className="h-6 w-6" />
            </span>
            <h1 className="text-xl font-bold">Report Unavailable</h1>
            <p className="text-sm text-muted-foreground">{msg}</p>
            <Button size="sm" variant="outline" asChild>
              <Link href="/">Go to SkillExchange</Link>
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border/60 px-4 py-3 sm:px-8">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <BrandLogo />
          <span className="text-xs text-muted-foreground">
            Read-only · Expires{" "}
            {new Date(data.expires_at).toLocaleDateString("en-IN")}
          </span>
        </div>
      </header>
      <main className="px-4 py-8 sm:px-8">
        <ProgressReportView
          report={data.report as ProgressReportData}
          readOnly
        />
      </main>
    </div>
  );
}
