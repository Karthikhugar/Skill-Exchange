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
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!supabaseUrl || !supabaseKey) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="glass-panel max-w-md rounded-2xl border p-8 text-center">
          <h1 className="text-lg font-bold text-foreground">
            Configuration Required
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Set <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in
            your deployment environment variables and redeploy.
          </p>
        </div>
      </div>
    );
  }

  let user = null;
  let profile: Profile | null = null;
  let stats: UserStats | null = null;
  let isAdminSession = false;

  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    user = data.user;

    if (user) {
      const [{ data: profRow }, { data: statsRow }] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
        supabase
          .from("user_stats")
          .select("*")
          .eq("user_id", user.id)
          .maybeSingle(),
      ]);
      profile = (profRow as Profile | null) ?? null;
      stats = (statsRow as UserStats | null) ?? null;

      if (profile?.role === "admin") {
        const cookieStore = await cookies();
        const adminCookie = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
        isAdminSession = await verifyAdminSession(adminCookie, user.id).catch(
          () => false
        );
      }
    }
  } catch {
    user = null;
  }

  if (!user) {
    redirect("/login");
  }

  if (!profile || !profile.onboarded) {
    redirect("/onboarding");
  }

  const fallbackStats: UserStats = stats ?? {
    user_id: user.id,
    xp: 0,
    level: 1,
    current_streak: 0,
    longest_streak: 0,
    last_active_date: null,
  };

  const initialLocale = await getServerLocale(profile.language_pref).catch(
    () => "en" as const
  );

  return (
    <>
      <LocaleSync locale={initialLocale} />
      <AppShell
        profile={profile}
        initialStats={fallbackStats}
        isAdminSession={isAdminSession}
      >
        {children}
      </AppShell>
    </>
  );
}
