"use client";

import * as React from "react";
import Link from "next/link";
import { Bell, Check, CheckCheck, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { AppNotification } from "@/lib/types";
import { cn, timeAgo } from "@/lib/utils";
import { useT } from "@/components/providers/i18n-provider";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageMotion } from "@/components/shared/motion";
import { EmptyState } from "@/components/shared/data-states";

export function NotificationsView({
  userId,
  initialItems,
}: {
  userId: string;
  initialItems: AppNotification[];
}) {
  const { t } = useT();
  const [items, setItems] = React.useState(initialItems);
  const [filter, setFilter] = React.useState<"all" | "unread">("all");
  const [markingAll, setMarkingAll] = React.useState(false);

  const unreadCount = items.filter((n) => !n.read_at).length;
  const visible = filter === "unread" ? items.filter((n) => !n.read_at) : items;

  const markSingle = async (id: string) => {
    const nowIso = new Date().toISOString();
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read_at: nowIso } : n))
    );
    const supabase = createClient();
    const { error } = await supabase
      .from("notifications")
      .update({ read_at: nowIso })
      .eq("id", id)
      .eq("user_id", userId);
    if (error) toast.error("Failed to update notification");
  };

  const handleMarkAll = async () => {
    if (unreadCount === 0) return;
    setMarkingAll(true);
    const nowIso = new Date().toISOString();
    setItems((prev) => prev.map((n) => ({ ...n, read_at: n.read_at ?? nowIso })));
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("mark_all_notifications_read");
      if (error) throw error;
      toast.success("All notifications marked as read");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to mark read");
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <PageMotion className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {t("nav.notifications")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Real-time updates for doubts, 1:1 sessions, chat passes, and rewards.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-border p-1 text-xs">
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={cn(
                "rounded-lg px-2.5 py-1 font-medium cursor-pointer",
                filter === "all"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              All ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter("unread")}
              className={cn(
                "rounded-lg px-2.5 py-1 font-medium cursor-pointer",
                filter === "unread"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Unread ({unreadCount})
            </button>
          </div>
          {unreadCount > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={markingAll}
              onClick={handleMarkAll}
            >
              <CheckCheck className="h-3.5 w-3.5" />
              {t("nav.markAllRead")}
            </Button>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-6 w-6" />}
          title={t("nav.noNotifications")}
          description="Activity updates will appear here in real time."
        />
      ) : (
        <div className="space-y-2.5">
          {visible.map((item) => (
            <Card
              key={item.id}
              className={cn(
                "transition-colors",
                !item.read_at && "border-indigo-500/35 bg-indigo-500/5"
              )}
            >
              <CardContent className="flex items-start justify-between gap-4 p-4">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <Badge tone={item.read_at ? "outline" : "brand"} className="text-[10px]">
                      {item.type.replace(/_/g, " ")}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {timeAgo(item.created_at)}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-foreground">
                    {item.title}
                  </p>
                  {item.body && (
                    <p className="text-xs text-muted-foreground">{item.body}</p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {item.link && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      asChild
                      onClick={() => {
                        if (!item.read_at) void markSingle(item.id);
                      }}
                    >
                      <Link href={item.link}>
                        Open
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    </Button>
                  )}
                  {!item.read_at && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Mark read"
                      onClick={() => void markSingle(item.id)}
                    >
                      <Check className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </PageMotion>
  );
}
