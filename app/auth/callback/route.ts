import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

const VALID_OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

function sameOriginRedirect(request: Request, targetPath: string) {
  const url = new URL(targetPath, request.url);
  if (url.hostname === "0.0.0.0") url.hostname = "localhost";
  return NextResponse.redirect(url);
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const rawType = searchParams.get("type");
  const errorParam = searchParams.get("error") || searchParams.get("error_code");

  if (errorParam) {
    return sameOriginRedirect(request, "/auth/confirm-error");
  }

  const supabase = await createClient();
  let authOk = false;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    authOk = !error;
  } else if (
    tokenHash &&
    rawType &&
    VALID_OTP_TYPES.has(rawType as EmailOtpType)
  ) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: rawType as EmailOtpType,
    });
    authOk = !error;
  }

  if (!authOk) {
    return sameOriginRedirect(request, "/auth/confirm-error");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return sameOriginRedirect(request, "/auth/confirm-error");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("onboarded")
    .eq("id", user.id)
    .maybeSingle();

  const target = profile?.onboarded ? "/dashboard" : "/onboarding";
  return sameOriginRedirect(request, target);
}
