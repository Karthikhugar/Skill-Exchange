"use client";

import Link from "next/link";
import { RefreshCw, WifiOff } from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function OfflinePage() {
  return (
    <div className="brand-surface flex min-h-screen flex-col items-center justify-center px-4 text-foreground">
      <div className="mb-6">
        <BrandLogo />
      </div>
      <Card className="w-full max-w-md">
        <CardContent className="p-8 text-center">
          <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
            <WifiOff className="h-7 w-7" />
          </span>
          <h1 className="text-xl font-bold tracking-tight">
            You&apos;re offline
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            SkillExchange needs an internet connection to load lessons,
            assessments, and live verification data. Reconnect and try again.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button onClick={() => window.location.reload()}>
              <RefreshCw className="h-4 w-4" />
              Try again
            </Button>
            <Button variant="outline" asChild>
              <Link href="/dashboard">Go to dashboard</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
