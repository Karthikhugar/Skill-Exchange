import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ADMIN_COOKIE_NAME, verifyAdminSession } from "@/lib/admin-auth";
import { AdminNav } from "@/components/admin/admin-nav";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  const cookieStore = await cookies();
  const adminCookie = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  const hasValidCookie =
    profile?.role === "admin" &&
    (await verifyAdminSession(adminCookie, user.id));

  if (!hasValidCookie) {
    redirect("/dashboard");
  }

  const [
    { count: pendingVideos },
    { count: pendingExplanations },
    { count: openFraud },
  ] = await Promise.all([
    supabase
      .from("videos")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending")
      .eq("kind", "lesson"),
    supabase
      .from("attempts")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending_review"),
    supabase
      .from("fraud_flags")
      .select("id", { count: "exact", head: true })
      .eq("status", "open"),
  ]);

  return (
    <div className="space-y-6">
      <AdminNav
        pendingCount={(pendingVideos ?? 0) + (pendingExplanations ?? 0)}
        openFraudCount={openFraud ?? 0}
      />
      {children}
    </div>
  );
}
