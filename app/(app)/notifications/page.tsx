import { redirect } from "next/navigation";
import {
  getCachedServerClient,
  getCachedUser,
} from "@/lib/supabase/request-cache";
import type { AppNotification } from "@/lib/types";
import { NotificationsView } from "@/components/notifications/notifications-view";

export const metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const [supabase, user] = await Promise.all([
    getCachedServerClient(),
    getCachedUser(),
  ]);
  if (!user) redirect("/login");

  const { data } = await supabase
    .from("notifications")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(60);

  return (
    <NotificationsView
      userId={user.id}
      initialItems={(data ?? []) as AppNotification[]}
    />
  );
}
