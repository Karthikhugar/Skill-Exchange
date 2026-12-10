"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Award,
  ChevronLeft,
  ChevronRight,
  Compass,
  LayoutDashboard,
  ListVideo,
  LogOut,
  MessageSquare,
  Search,
  Shield,
  Upload,
  User,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import type { Profile } from "@/lib/types";
import { cn, getInitials, ROLE_LABELS } from "@/lib/utils";
import { BrandLogo, ThemeToggle } from "@/components/shared/brand-logo";
import { CommandPalette } from "@/components/shared/command-palette";
import { AssistantDrawerProvider } from "@/components/assistant/assistant-context";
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
  isAdminSession = false,
  children,
}: {
  profile: Profile;
  isAdminSession?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);

  const canUpload =
    profile.role === "contributor" || profile.role === "admin";
  const showAdminNav = profile.role === "admin" && isAdminSession;

  const navItems: NavItem[] = React.useMemo(() => {
    const base: NavItem[] = [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { label: "Library", href: "/library", icon: Compass },
      { label: "Tests", href: "/tests", icon: Award },
      { label: "Wallet", href: "/wallet", icon: Wallet },
      { label: "Study assistant", href: "/assistant", icon: MessageSquare },
      { label: "Playlists", href: "/playlists", icon: ListVideo },
    ];
    if (canUpload) {
      base.push({ label: "Upload", href: "/upload", icon: Upload });
    } else {
      base.push({
        label: "Teach",
        href: "/upload",
        icon: Upload,
        badge: "Test",
      });
    }
    if (showAdminNav) {
      base.push({ label: "Admin", href: "/admin", icon: Shield });
    }
    base.push({ label: "Profile", href: "/profile", icon: User });
    return base;
  }, [canUpload, showAdminNav]);

  const mobileNavItems: NavItem[] = React.useMemo(() => {
    const items: NavItem[] = [
      { label: "Home", href: "/dashboard", icon: LayoutDashboard },
      { label: "Library", href: "/library", icon: Compass },
      { label: "Tests", href: "/tests", icon: Award },
      { label: "Wallet", href: "/wallet", icon: Wallet },
    ];
    if (showAdminNav) {
      items.push({ label: "Admin", href: "/admin", icon: Shield });
    } else {
      items.push({ label: "Profile", href: "/profile", icon: User });
    }
    return items;
  }, [showAdminNav]);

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
      <div className="min-h-screen bg-background text-foreground brand-surface">
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
        <AssistantDrawer />

        {/* Desktop Sidebar */}
        <aside
          aria-label="Primary navigation"
          className={cn(
            "fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-border bg-card transition-[width] duration-200 ease-out md:flex",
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
                    "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                    collapsed && "justify-center px-2"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!collapsed && (
                    <span className="flex flex-1 items-center justify-between">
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
              <div className="flex items-center gap-3 rounded-xl bg-secondary/60 p-2.5">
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
            "flex min-h-screen flex-col transition-[padding] duration-200 ease-out pb-20 md:pb-6",
            collapsed ? "md:pl-20" : "md:pl-64"
          )}
        >
          {/* Top Bar */}
          <header className="sticky top-0 z-20 border-b border-border bg-card">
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
                className="flex h-10 flex-1 max-w-md items-center justify-between gap-2 rounded-xl border border-input bg-background px-3.5 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-foreground cursor-pointer"
              >
                <span className="flex items-center gap-2 truncate">
                  <Search className="h-4 w-4 shrink-0" />
                  <span className="truncate">Search lessons &amp; topics...</span>
                </span>
                <kbd className="hidden rounded-md border border-border bg-secondary px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground sm:inline-block">
                  ⌘K
                </kbd>
              </button>

              <div className="flex items-center gap-2">
                <Badge tone="brand" className="hidden sm:inline-flex">
                  {ROLE_LABELS[profile.role]}
                </Badge>
                <ThemeToggle />
              </div>
            </div>
          </header>

          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
            {children}
          </main>
        </div>

        {/* Mobile Bottom Tab Bar */}
        <nav
          aria-label="Mobile navigation"
          className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-border bg-card px-2 py-2 md:hidden"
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
                  "flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[11px] font-medium transition-colors",
                  active
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </AssistantDrawerProvider>
  );
}
