"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award,
  BarChart3,
  ClipboardCheck,
  Coins,
  Shield,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

export function AdminNav({ pendingCount }: { pendingCount: number }) {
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
    { label: "Users", href: "/admin/users", icon: Users },
    { label: "Credits", href: "/admin/credits", icon: Coins },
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
        className="flex gap-1.5 overflow-x-auto rounded-2xl border border-border/80 bg-card p-1.5"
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
                "inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium whitespace-nowrap transition-all",
                active
                  ? "brand-gradient text-white shadow-sm"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.2 text-[11px] font-bold",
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
