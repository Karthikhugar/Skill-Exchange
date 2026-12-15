"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  Award,
  BarChart3,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  FileBadge2,
  FileBarChart2,
  Flame,
  Gift,
  HelpCircle,
  LayoutDashboard,
  ListVideo,
  LogOut,
  Mail,
  Medal,
  Menu,
  MessageSquare,
  Search,
  Shield,
  Trophy,
  Upload,
  User,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Profile, UserStats } from "@/lib/types";
import { cn, getInitials, getLevelProgress, ROLE_LABELS } from "@/lib/utils";
import { BrandLogo, ThemeToggle } from "@/components/shared/brand-logo";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { CommandPalette } from "@/components/shared/command-palette";
import { NotificationBell } from "@/components/layout/notification-bell";
import { AssistantDrawerProvider } from "@/components/assistant/assistant-context";
import { usePwaInstall } from "@/components/pwa/pwa-provider";
import { useT } from "@/components/providers/i18n-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const AssistantDrawer = dynamic(
  () =>
    import("@/components/assistant/assistant-drawer").then(
      (m) => m.AssistantDrawer
    ),
  { ssr: false }
);

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}

export function AppShell({
  profile,
  initialStats,
  isAdminSession = false,
  children,
}: {
  profile: Profile;
  initialStats: UserStats;
  isAdminSession?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);
  const [stats, setStats] = React.useState<UserStats>(initialStats);
  const [unreadDmCount, setUnreadDmCount] = React.useState(0);
  const { canInstall, installing, promptInstall } = usePwaInstall();
  const { t } = useT();

  React.useEffect(() => {
    setStats(initialStats);
  }, [initialStats]);

  // Daily activity check-in (idempotent per day in Postgres)
  React.useEffect(() => {
    let active = true;
    const supabase = createClient();
    supabase.rpc("touch_activity").then(({ data }) => {
      if (!active || !data) return;
      if (typeof data.total_xp === "number") {
        setStats((prev) => ({
          ...prev,
          xp: data.total_xp,
          level: data.level ?? prev.level,
          current_streak: data.current_streak ?? prev.current_streak,
          longest_streak: data.longest_streak ?? prev.longest_streak,
        }));
      }
      if (data.awarded && data.xp_gained > 0) {
        toast.success(
          `+${data.xp_gained} XP · Daily check-in (${data.current_streak}-day streak)`
        );
      }
      if (Array.isArray(data.new_badges) && data.new_badges.length > 0) {
        data.new_badges.forEach((b: string) => {
          toast.success(`Badge unlocked: ${b}`);
        });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Track unread DM messages count for nav badge (updates live from any page)
  React.useEffect(() => {
    let mounted = true;
    const supabase = createClient();
    const fetchUnread = async () => {
      const { count } = await supabase
        .from("dm_messages")
        .select("id", { count: "exact", head: true })
        .neq("sender_id", profile.id)
        .is("read_at", null);
      if (mounted && typeof count === "number") setUnreadDmCount(count);
    };
    void fetchUnread();
    const ch = supabase
      .channel(`nav_dm_unread_${profile.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "dm_messages" },
        () => void fetchUnread()
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${profile.id}`,
        },
        (payload) => {
          if ((payload.new as { type?: string })?.type === "dm_message") {
            void fetchUnread();
          }
        }
      )
      .subscribe();
    return () => {
      mounted = false;
      void supabase.removeChannel(ch);
    };
  }, [profile.id, pathname]);

  const lvl = getLevelProgress(stats.xp);

  const canUpload =
    profile.role === "contributor" || profile.role === "admin";
  const showAdminNav = profile.role === "admin" && isAdminSession;

  const navItems: NavItem[] = React.useMemo(() => {
    const base: NavItem[] = [
      { label: t("nav.dashboard"), href: "/dashboard", icon: LayoutDashboard },
      { label: t("nav.library"), href: "/library", icon: Compass },
      { label: t("nav.doubts"), href: "/doubts", icon: HelpCircle },
      { label: t("nav.sessions"), href: "/sessions", icon: Calendar },
      {
        label: t("nav.messages"),
        href: "/messages",
        icon: Mail,
        badge: unreadDmCount > 0 ? String(unreadDmCount) : undefined,
      },
      { label: t("nav.tests"), href: "/tests", icon: Award },
      { label: t("nav.wallet"), href: "/wallet", icon: Wallet },
      { label: t("nav.referrals"), href: "/referrals", icon: Gift },
      { label: t("nav.report"), href: "/report", icon: FileBarChart2 },
      { label: t("nav.achievements"), href: "/achievements", icon: Medal },
      { label: t("nav.certificates"), href: "/certificates", icon: FileBadge2 },
      { label: t("nav.leaderboard"), href: "/leaderboard", icon: Trophy },
      { label: t("nav.assistant"), href: "/assistant", icon: MessageSquare },
      { label: t("nav.playlists"), href: "/playlists", icon: ListVideo },
    ];
    if (canUpload) {
      base.push({ label: t("nav.studio"), href: "/studio", icon: BarChart3 });
      base.push({ label: t("nav.upload"), href: "/upload", icon: Upload });
    } else {
      base.push({
        label: t("nav.teach"),
        href: "/upload",
        icon: Upload,
        badge: t("nav.tests"),
      });
    }
    if (showAdminNav) {
      base.push({ label: t("nav.admin"), href: "/admin", icon: Shield });
    }
    base.push({ label: t("nav.profile"), href: "/profile", icon: User });
    return base;
  }, [canUpload, showAdminNav, t, unreadDmCount]);

  const mobileNavItems: NavItem[] = React.useMemo(
    () => [
      { label: t("nav.home"), href: "/dashboard", icon: LayoutDashboard },
      { label: t("nav.library"), href: "/library", icon: Compass },
      { label: t("nav.doubts"), href: "/doubts", icon: HelpCircle },
      { label: t("nav.sessions"), href: "/sessions", icon: Calendar },
    ],
    [t]
  );

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      toast.success("Signed out safely");
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Failed to sign out");
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <AssistantDrawerProvider>
      <div className="min-h-screen text-foreground brand-surface">
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
        <AssistantDrawer />

        {/* Desktop Floating Glass Sidebar */}
        <aside
          aria-label="Primary navigation"
          className={cn(
            "glass-chrome fixed inset-y-3 left-3 z-30 hidden flex-col rounded-3xl border transition-[width] duration-200 ease-out md:flex",
            collapsed ? "w-20" : "w-64"
          )}
        >
          <div className="flex h-16 items-center justify-between border-b border-border px-4">
            <Link href="/dashboard" aria-label="SkillExchange Dashboard">
              <BrandLogo compact={collapsed} />
            </Link>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors cursor-pointer"
            >
              {collapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </button>
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active =
                pathname === item.href ||
                (item.href !== "/dashboard" &&
                  pathname.startsWith(`${item.href}/`));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors duration-150",
                    active
                      ? "text-primary-foreground"
                      : "text-muted-foreground hover:bg-secondary/80 hover:text-foreground",
                    collapsed && "justify-center px-2"
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="sidebar-active-pill"
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 32,
                      }}
                      className="absolute inset-0 rounded-xl bg-primary shadow-xs"
                    />
                  )}
                  <Icon className="relative z-10 h-4 w-4 shrink-0" />
                  {!collapsed && (
                    <span className="relative z-10 flex flex-1 items-center justify-between">
                      <span>{item.label}</span>
                      {item.badge && !active && (
                        <Badge
                          tone="outline"
                          className="text-[10px] px-1.5 py-0"
                        >
                          {item.badge}
                        </Badge>
                      )}
                    </span>
                  )}
                </Link>
              );
            })}

            {showAdminNav && !collapsed && (
              <Link
                href="/admin"
                className="mt-4 block rounded-xl border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                  <Shield className="h-3.5 w-3.5" />
                  Admin Control Centre
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Review queue, tests, users &amp; credits.
                </p>
              </Link>
            )}
          </nav>

          <div className="border-t border-border p-3">
            {!collapsed ? (
              <div className="glass-pill flex items-center gap-3 rounded-xl border p-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
                  {getInitials(profile.full_name)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-foreground">
                    {profile.full_name || "Learner"}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {ROLE_LABELS[profile.role]}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={handleSignOut}
                  loading={signingOut}
                  aria-label="Sign out"
                  className="h-8 w-8 shrink-0 text-muted-foreground hover:text-rose-600"
                >
                  {!signingOut && <LogOut className="h-4 w-4" />}
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleSignOut}
                loading={signingOut}
                aria-label="Sign out"
                className="w-full text-muted-foreground hover:text-rose-600"
              >
                {!signingOut && <LogOut className="h-4 w-4" />}
              </Button>
            )}
          </div>
        </aside>

        {/* Main Column */}
        <div
          className={cn(
            "flex min-h-screen flex-col transition-[padding] duration-200 ease-out pb-24 md:pb-6",
            collapsed ? "md:pl-[104px]" : "md:pl-[280px]"
          )}
        >
          {/* Floating Glass Top Bar */}
          <header className="sticky top-3 z-20 mx-3 mt-3 rounded-2xl border glass-chrome sm:mx-6">
            <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
              <div className="flex items-center gap-2 md:hidden">
                <Link href="/dashboard" aria-label="SkillExchange">
                  <BrandLogo compact />
                </Link>
              </div>

              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-label="Open quick search"
                className="glass-pill flex h-10 flex-1 max-w-md items-center justify-between gap-2 rounded-xl border px-3.5 text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground cursor-pointer"
              >
                <span className="flex items-center gap-2 truncate">
                  <Search className="h-4 w-4 shrink-0" />
                  <span className="truncate">{t("nav.searchPlaceholder")}</span>
                </span>
                <kbd className="hidden rounded-md border border-border bg-secondary px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground sm:inline-block">
                  ⌘K
                </kbd>
              </button>

              <div className="flex items-center gap-2.5">
                <Link
                  href="/achievements"
                  title={`Level ${lvl.level} · ${stats.xp} XP (${lvl.xpIntoLevel}/${lvl.xpForLevel} to next level)`}
                  className="glass-pill hidden items-center gap-2.5 rounded-xl border px-2.5 py-1.5 transition-colors hover:border-primary/50 sm:flex"
                >
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
                    <Flame className="h-3.5 w-3.5" />
                    {stats.current_streak}d
                  </span>
                  <span className="h-3.5 w-px bg-border" />
                  <span className="text-xs font-bold text-primary">
                    Lv {lvl.level}
                  </span>
                  <div className="h-1.5 w-14 overflow-hidden rounded-full bg-secondary">
                    <motion.div
                      className="h-full rounded-full bg-primary"
                      initial={false}
                      animate={{ width: `${lvl.progressPct}%` }}
                      transition={{ type: "spring", stiffness: 200, damping: 24 }}
                    />
                  </div>
                </Link>
                <Badge tone="brand" className="hidden lg:inline-flex">
                  {ROLE_LABELS[profile.role]}
                </Badge>
                {canInstall && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={promptInstall}
                    loading={installing}
                    aria-label={t("nav.installApp")}
                    className="h-9 gap-1.5 px-2.5 text-xs"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{t("nav.installApp")}</span>
                  </Button>
                )}
                <NotificationBell userId={profile.id} />
                <LanguageSwitcher compact />
                <ThemeToggle />
              </div>
            </div>
          </header>

          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
            {children}
          </main>
        </div>

        {/* Floating Glass Mobile Bottom Dock */}
        <nav
          aria-label="Mobile navigation"
          className="glass-chrome fixed inset-x-3 bottom-3 z-30 flex items-center justify-around rounded-2xl border px-2 py-2 md:hidden"
        >
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href ||
              (item.href !== "/dashboard" &&
                pathname.startsWith(`${item.href}/`));
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[11px] font-medium transition-colors",
                  active
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-active-dot"
                    transition={{ type: "spring", stiffness: 450, damping: 32 }}
                    className="absolute -top-2 h-0.5 w-6 rounded-full bg-primary"
                  />
                )}
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="More pages"
            className={cn(
              "relative flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[11px] font-medium transition-colors cursor-pointer",
              mobileMenuOpen
                ? "text-primary"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {unreadDmCount > 0 && (
              <span className="absolute right-2 top-1 h-2 w-2 rounded-full bg-indigo-500" />
            )}
            {mobileMenuOpen ? (
              <X className="h-4 w-4" />
            ) : (
              <Menu className="h-4 w-4" />
            )}
            <span>More</span>
          </button>
        </nav>

        {/* Mobile All-Features Sheet */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-sm md:hidden"
            onClick={() => setMobileMenuOpen(false)}
          >
            <div
              className="glass-overlay fixed inset-x-3 bottom-20 max-h-[70vh] overflow-y-auto rounded-3xl border p-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  All Features
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close menu"
                  className="rounded-lg p-1 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active =
                    pathname === item.href ||
                    (item.href !== "/dashboard" &&
                      pathname.startsWith(`${item.href}/`));
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors",
                        active
                          ? "border-primary/40 bg-primary/10 text-primary"
                          : "border-border/60 bg-background/50 text-foreground"
                      )}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge && (
                        <span className="rounded-full bg-indigo-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </AssistantDrawerProvider>
  );
}
