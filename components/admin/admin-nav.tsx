"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import {
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  ClipboardCheck,
  Coins,
  FileBadge2,
  Flag,
  Gift,
  HelpCircle,
  Shield,
  ShieldAlert,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

export function AdminNav({
  pendingCount,
  openFraudCount = 0,
}: {
  pendingCount: number;
  openFraudCount?: number;
}) {
  const pathname = usePathname();
  const tabs = [
    { label: "Overview", href: "/admin", icon: BarChart3, exact: true },
    {
      label: "Review Queue",
      href: "/admin/review",
      icon: ClipboardCheck,
      badge: pendingCount > 0 ? pendingCount : undefined,
    },
    { label: "Tests", href: "/admin/tests", icon: Award },
    { label: "Curriculum", href: "/admin/curriculum", icon: BookOpen },
    { label: "Users", href: "/admin/users", icon: Users },
    { label: "Credits", href: "/admin/credits", icon: Coins },
    { label: "Doubts", href: "/admin/doubts", icon: HelpCircle },
    { label: "Sessions", href: "/admin/sessions", icon: Calendar },
    { label: "Chat Reports", href: "/admin/chat-reports", icon: Flag },
    { label: "Referrals", href: "/admin/referrals", icon: Gift },
    { label: "Certificates", href: "/admin/certificates", icon: FileBadge2 },
    {
      label: "Fraud",
      href: "/admin/fraud",
      icon: ShieldAlert,
      badge: openFraudCount > 0 ? openFraudCount : undefined,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl brand-gradient text-white shadow-md">
            <Shield className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-500">
              Admin Control Centre
            </p>
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              Platform Operations
            </h1>
          </div>
        </div>
        {pendingCount > 0 && (
          <Badge tone="warning" className="px-3 py-1">
            {pendingCount} pending review{pendingCount === 1 ? "" : "s"}
          </Badge>
        )}
      </div>

      <nav
        aria-label="Admin sections"
        className="glass-panel flex gap-1.5 overflow-x-auto rounded-2xl border p-1.5"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = tab.exact
            ? pathname === tab.href
            : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium whitespace-nowrap transition-colors duration-150",
                active
                  ? "text-white"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              )}
            >
              {active && (
                <motion.span
                  layoutId="admin-tab-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-xl brand-gradient shadow-sm"
                />
              )}
              <Icon className="relative z-10 h-4 w-4 shrink-0" />
              <span className="relative z-10">{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={cn(
                    "relative z-10 rounded-full px-1.5 py-0.2 text-[11px] font-bold",
                    active
                      ? "bg-white/20 text-white"
                      : "bg-amber-500/20 text-amber-500"
                  )}
                >
                  {tab.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
