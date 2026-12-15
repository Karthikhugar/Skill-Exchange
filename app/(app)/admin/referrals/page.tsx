import { createClient } from "@/lib/supabase/server";
import { AdminReferralsView } from "@/components/admin/admin-referrals-view";

export const metadata = { title: "Admin Referrals" };

export default async function AdminReferralsPage() {
  const supabase = await createClient();

  const [{ data: referrals }, { data: profiles }] = await Promise.all([
    supabase
      .from("referrals")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(150),
    supabase.from("profiles").select("id, full_name"),
  ]);

  const names: Record<string, string> = {};
  (profiles ?? []).forEach((p) => {
    names[p.id] = p.full_name || "User";
  });

  return (
    <AdminReferralsView initialReferrals={referrals ?? []} userNames={names} />
  );
}
