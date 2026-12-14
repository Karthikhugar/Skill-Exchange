import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { buildSiteUrl } from "@/lib/site-url";
import { checkVerifyRateLimit } from "@/lib/verify-rate-limit";
import type { PublicCertificateVerification } from "@/lib/types";
import { VerifyCertificateView } from "@/components/certificates/verify-certificate-view";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return {
    title: `Verify Certificate ${code.toUpperCase()}`,
    description: "Public SkillExchange credential verification.",
  };
}

export default async function VerifyCertificatePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const cleanCode = (code || "").trim().toUpperCase();
  const h = await headers();
  const ip =
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip") ||
    "unknown";

  const rl = checkVerifyRateLimit(`verify:${ip}`);
  const verifyUrl = buildSiteUrl(`/verify/${encodeURIComponent(cleanCode)}`);

  if (!rl.allowed) {
    return (
      <VerifyCertificateView
        code={cleanCode}
        result={null}
        rateLimited
        retryAfterSec={rl.retryAfterSec}
        verifyUrl={verifyUrl}
      />
    );
  }

  const supabase = await createClient();
  const { data } = await supabase.rpc("verify_certificate", {
    p_code: cleanCode,
  });

  const result = (data as PublicCertificateVerification | null) ?? {
    status: "not_found",
  };

  return (
    <VerifyCertificateView
      code={cleanCode}
      result={result}
      verifyUrl={verifyUrl}
    />
  );
}
