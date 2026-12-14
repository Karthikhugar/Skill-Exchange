import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ADMIN_COOKIE_NAME, verifyAdminSession } from "@/lib/admin-auth";
import { getServerLocale } from "@/lib/i18n/server";
import type { Profile, UserStats } from "@/lib/types";
import { AppShell } from "@/components/layout/app-shell";
import { LocaleSync } from "@/components/providers/i18n-provider";

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [{ data: profile }, { data: stats }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("user_stats").select("*").eq("user_id", user.id).maybeSingle(),
  ]);

  if (!profile || !profile.onboarded) {
    redirect("/onboarding");
  }

  const cookieStore = await cookies();
  const adminCookie = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  const isAdminSession =
    profile.role === "admin" &&
    (await verifyAdminSession(adminCookie, user.id));

  const fallbackStats: UserStats = (stats as UserStats) ?? {
    user_id: user.id,
    xp: 0,
    level: 1,
    current_streak: 0,
    longest_streak: 0,
    last_active_date: null,
  };

  const initialLocale = await getServerLocale(profile.language_pref);

  return (
    <>
      <LocaleSync locale={initialLocale} />
      <AppShell
        profile={profile as Profile}
        initialStats={fallbackStats}
        isAdminSession={isAdminSession}
      >
        {children}
      </AppShell>
    </>
  );
}
