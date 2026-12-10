"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowRight, ClipboardCheck, Coins, Film, Users } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/input";
import {
  CountUpNumber,
  PageMotion,
  StaggerCard,
  StaggerGrid,
} from "@/components/shared/motion";

const AdminOverviewCharts = dynamic(
  () => import("./admin-charts").then((m) => m.AdminOverviewCharts),
  {
    ssr: false,
    loading: () => (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-80 w-full rounded-2xl" />
        ))}
      </div>
    ),
  }
);

export interface AdminOverviewData {
  totalUsers: number;
  totalLessons: number;
  pendingReviews: number;
  creditsIssued: number;
  creditsSpent: number;
  signupsByDate: { date: string; signups: number }[];
  videosByStatus: { name: string; count: number }[];
  creditsByType: { name: string; issued: number; spent: number }[];
  testOutcomes: { name: string; value: number }[];
  passRatePct: number;
}

export function AdminOverviewView({ data }: { data: AdminOverviewData }) {
  return (
    <PageMotion className="space-y-6">
      <StaggerGrid className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StaggerCard>
          <Card className="h-full">
            <CardContent className="flex items-start justify-between p-5">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Total users
                </p>
                <p className="mt-2 text-3xl font-bold">
                  <CountUpNumber value={data.totalUsers} />
                </p>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-500">
                <Users className="h-5 w-5" />
              </span>
            </CardContent>
          </Card>
        </StaggerCard>

        <StaggerCard>
          <Card className="h-full">
            <CardContent className="flex items-start justify-between p-5">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Lesson videos
                </p>
                <p className="mt-2 text-3xl font-bold">
                  <CountUpNumber value={data.totalLessons} />
                </p>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 text-violet-500">
                <Film className="h-5 w-5" />
              </span>
            </CardContent>
          </Card>
        </StaggerCard>

        <StaggerCard>
          <Card className="h-full border-amber-500/25">
            <CardContent className="flex items-start justify-between p-5">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Pending reviews
                </p>
                <p className="mt-2 text-3xl font-bold text-amber-500">
                  <CountUpNumber value={data.pendingReviews} />
                </p>
                <Link
                  href="/admin/review"
                  className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-indigo-500 hover:underline"
                >
                  Open queue <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500">
                <ClipboardCheck className="h-5 w-5" />
              </span>
            </CardContent>
          </Card>
        </StaggerCard>

        <StaggerCard>
          <Card className="h-full">
            <CardContent className="flex items-start justify-between p-5">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Credits issued / spent
                </p>
                <p className="mt-2 text-2xl font-bold">
                  <span className="text-emerald-500">
                    +<CountUpNumber value={data.creditsIssued} />
                  </span>
                  <span className="mx-1.5 text-muted-foreground">/</span>
                  <span className="text-rose-500">
                    -<CountUpNumber value={data.creditsSpent} />
                  </span>
                </p>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500">
                <Coins className="h-5 w-5" />
              </span>
            </CardContent>
          </Card>
        </StaggerCard>
      </StaggerGrid>

      <AdminOverviewCharts data={data} />

      <div className="flex flex-wrap gap-3">
        <Button size="sm" asChild>
          <Link href="/admin/review">Process review queue</Link>
        </Button>
        <Button size="sm" variant="outline" asChild>
          <Link href="/admin/tests">Manage skill tests</Link>
        </Button>
        <Button size="sm" variant="outline" asChild>
          <Link href="/admin/credits">Tune credit rules</Link>
        </Button>
      </div>
    </PageMotion>
  );
}
