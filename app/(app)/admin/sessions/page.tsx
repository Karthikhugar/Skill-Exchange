import { createClient } from "@/lib/supabase/server";
import { AdminSessionsView } from "@/components/admin/admin-sessions-view";

export const metadata = { title: "Admin 1:1 Sessions & Disputes" };

export default async function AdminSessionsPage() {
  const supabase = await createClient();

  const [{ data: bookings }, { data: slots }, { data: profiles }] =
    await Promise.all([
      supabase
        .from("session_bookings")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100),
      supabase.from("session_slots").select("*").limit(200),
      supabase.from("profiles").select("id, full_name, contributor_cancellations"),
    ]);

  const slotMap = new Map((slots ?? []).map((s) => [s.id, s]));
  const names: Record<string, string> = {};
  (profiles ?? []).forEach((p) => {
    names[p.id] = p.full_name || "User";
  });

  const rows = (bookings ?? []).map((b) => {
    const s = slotMap.get(b.slot_id);
    return {
      ...b,
      start_at: s?.start_at ?? b.created_at,
      price_credits: s?.price_credits ?? 0,
      contributor_name: s ? names[s.contributor_id] ?? "Mentor" : "Mentor",
      learner_name: names[b.learner_id] ?? "Learner",
    };
  });

  return <AdminSessionsView initialBookings={rows} />;
}
