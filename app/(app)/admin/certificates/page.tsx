import { createClient } from "@/lib/supabase/server";
import type { CertificateRecord } from "@/lib/types";
import { AdminCertificatesView } from "@/components/admin/admin-certificates-view";

export const metadata = {
  title: "Admin · Certificates",
};

export default async function AdminCertificatesPage() {
  const supabase = await createClient();

  const [{ data: certRows }, { data: profiles }, { data: tests }] =
    await Promise.all([
      supabase
        .from("certificates")
        .select("*")
        .order("issued_at", { ascending: false })
        .limit(200),
      supabase.from("profiles").select("id, full_name"),
      supabase.from("tests").select("id, title"),
    ]);

  const nameMap = new Map<string, string>(
    (profiles ?? []).map((p) => [p.id as string, (p.full_name as string) || "Learner"])
  );
  const testMap = new Map<string, string>(
    (tests ?? []).map((t) => [t.id as string, t.title as string])
  );

  const certificates: CertificateRecord[] = (certRows ?? []).map((c) => ({
    ...(c as CertificateRecord),
    score: Number(c.score),
    recipient_name: nameMap.get(c.user_id as string) ?? "Learner",
    test_title: testMap.get(c.test_id as string) ?? "Skill Assessment",
  }));

  return <AdminCertificatesView initialCertificates={certificates} />;
}
