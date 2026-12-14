import Link from "next/link";
import { redirect } from "next/navigation";
import { Award, BarChart3 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import type { ContributorAnalytics } from "@/lib/types";
import { StudioView } from "@/components/studio/studio-view";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const metadata = {
  title: "Contributor Studio",
};

export default async function StudioPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, language_pref")
    .eq("id", user.id)
    .maybeSingle();

  const canAccess =
    profile?.role === "contributor" || profile?.role === "admin";

  if (!canAccess) {
    const { t } = await getT(profile?.language_pref);
    return (
      <div className="mx-auto max-w-xl py-10">
        <Card>
          <CardContent className="p-8 text-center">
            <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
              <BarChart3 className="h-6 w-6" />
            </span>
            <h1 className="text-xl font-bold tracking-tight">
              {t("studio.eyebrow")}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {t("studio.gateDesc")}
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Button asChild>
                <Link href="/tests">
                  <Award className="h-4 w-4" />
                  {t("certificates.takeTest")}
                </Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href="/dashboard">{t("nav.dashboard")}</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { data } = await supabase.rpc("contributor_analytics", {
    p_user_id: user.id,
    p_days: 30,
  });

  const analytics: ContributorAnalytics = (data as ContributorAnalytics) ?? {
    days: 30,
    summary: {
      total_views: 0,
      period_views: 0,
      total_watch_seconds: 0,
      period_watch_seconds: 0,
      avg_rating: 0,
      total_ratings: 0,
      credits_earned: 0,
      credits_held: 0,
      total_videos: 0,
      approved_videos: 0,
    },
    views_by_day: [],
    rating_distribution: [1, 2, 3, 4, 5].map((star) => ({ star, count: 0 })),
    earnings_by_week: [],
    videos: [],
  };

  return <StudioView userId={user.id} initialAnalytics={analytics} />;
}
