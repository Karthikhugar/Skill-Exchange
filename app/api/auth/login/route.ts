import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  ADMIN_COOKIE_NAME,
  checkLoginRateLimit,
  clearFailedLogin,
  getAdminCookieOptions,
  recordFailedLogin,
  signAdminSession,
  verifyAccessKey,
} from "@/lib/admin-auth";

const LoginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
  password: z.string().min(1, "Password is required."),
  accessKey: z.string().optional(),
  next: z.string().optional(),
});

function getClientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "local";
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const parsed = LoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid input." },
      { status: 400 }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const password = parsed.data.password;
  const accessKey = (parsed.data.accessKey ?? "").trim();
  const nextPath = parsed.data.next;
  const rateKey = `${email}|${getClientIp(request)}`;

  const rate = checkLoginRateLimit(rateKey);
  if (!rate.allowed) {
    const mins = Math.max(1, Math.ceil(rate.retryAfterSec / 60));
    return NextResponse.json(
      {
        error: `Too many failed sign-in attempts. Please wait ${mins} minute${mins === 1 ? "" : "s"} and try again.`,
      },
      { status: 429 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user) {
    const msg = error?.message || "";
    if (/email not confirmed/i.test(msg)) {
      return NextResponse.json(
        {
          error:
            "Your email address is not confirmed yet. Check your inbox or resend the confirmation email below.",
          unconfirmed: true,
        },
        { status: 403 }
      );
    }
    recordFailedLogin(rateKey);
    return NextResponse.json(
      { error: "Invalid credentials" },
      { status: 401 }
    );
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, onboarded")
    .eq("id", data.user.id)
    .maybeSingle();

  // If an access key was provided, enforce BOTH constant-time key match AND profiles.role = 'admin'
  if (accessKey.length > 0) {
    const keyValid = verifyAccessKey(accessKey);
    const isAdmin = profile?.role === "admin";

    if (!keyValid || !isAdmin) {
      // Do NOT leave the user logged in when a wrong/unauthorized key is supplied
      await supabase.auth.signOut();
      recordFailedLogin(rateKey);
      const res = NextResponse.json(
        { error: "Invalid credentials" },
        { status: 401 }
      );
      res.cookies.set(ADMIN_COOKIE_NAME, "", getAdminCookieOptions(0));
      return res;
    }

    clearFailedLogin(rateKey);
    const signed = await signAdminSession(data.user.id);
    const res = NextResponse.json({ redirectTo: "/admin" });
    res.cookies.set(ADMIN_COOKIE_NAME, signed, getAdminCookieOptions());
    return res;
  }

  // Normal login (no access key): clear any stale admin cookie and redirect normally
  clearFailedLogin(rateKey);
  const safeNext =
    nextPath &&
    nextPath.startsWith("/") &&
    !nextPath.startsWith("//") &&
    !nextPath.startsWith("/admin")
      ? nextPath
      : "/dashboard";

  const redirectTo = profile?.onboarded ? safeNext : "/onboarding";
  const res = NextResponse.json({ redirectTo });
  res.cookies.set(ADMIN_COOKIE_NAME, "", getAdminCookieOptions(0));
  return res;
}
