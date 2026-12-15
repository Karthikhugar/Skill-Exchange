import { redirect } from "next/navigation";
import {
  getCachedServerClient,
  getCachedUser,
} from "@/lib/supabase/request-cache";
import { getSiteUrl } from "@/lib/site-url";
import type { CertificateRecord } from "@/lib/types";
import {
  CertificatesView,
  type UnissuedAttemptItem,
} from "@/components/certificates/certificates-view";

export const metadata = {
  title: "My Certificates",
};

export default async function CertificatesPage() {
  const [supabase, user] = await Promise.all([
    getCachedServerClient(),
    getCachedUser(),
  ]);
  if (!user) redirect("/login");

  const [{ data: certRows }, { data: passedAttempts }, { data: tests }] =
    await Promise.all([
      supabase
        .from("certificates")
        .select("*")
        .eq("user_id", user.id)
        .order("issued_at", { ascending: false }),
      supabase
        .from("attempts")
        .select("id, test_id, total, created_at")
        .eq("user_id", user.id)
        .eq("passed", true)
        .eq("status", "passed")
        .order("created_at", { ascending: false }),
      supabase.from("tests").select("id, title"),
    ]);

  const testTitleMap = new Map<string, string>(
    (tests ?? []).map((t) => [t.id as string, t.title as string])
  );

  const certificates: CertificateRecord[] = (certRows ?? []).map((c) => ({
    ...(c as CertificateRecord),
    score: Number(c.score),
    test_title: testTitleMap.get(c.test_id as string) ?? "Skill Assessment",
  }));

  const issuedAttemptIds = new Set(certificates.map((c) => c.attempt_id));
  const unissued: UnissuedAttemptItem[] = (passedAttempts ?? [])
    .filter((a) => !issuedAttemptIds.has(a.id as string))
    .map((a) => ({
      attempt_id: a.id as string,
      test_id: a.test_id as string,
      test_title: testTitleMap.get(a.test_id as string) ?? "Skill Assessment",
      score: Number(a.total),
      created_at: a.created_at as string,
    }));

  return (
    <CertificatesView
      initialCertificates={certificates}
      initialUnissued={unissued}
      siteUrl={getSiteUrl()}
    />
  );
}
