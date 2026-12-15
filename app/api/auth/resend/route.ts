import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { consumeResendRateLimit } from "@/lib/admin-auth";
import { buildSiteUrl } from "@/lib/site-url";

const ResendSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const parsed = ResendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid email." },
      { status: 400 }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const limit = consumeResendRateLimit(email);
  if (!limit.allowed) {
    const mins = Math.max(1, Math.ceil(limit.retryAfterSec / 60));
    return NextResponse.json(
      {
        error: `Confirmation email already sent recently. Try again in ${mins} minute${mins === 1 ? "" : "s"}.`,
      },
      { status: 429 }
    );
  }

  const supabase = await createClient();
  const origin = new URL(request.url).origin;
  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: {
      emailRedirectTo: buildSiteUrl("/auth/callback", origin),
    },
  });

  if (error) {
    return NextResponse.json(
      { error: error.message || "Could not resend confirmation email." },
      { status: 400 }
    );
  }

  return NextResponse.json({
    ok: true,
    message: "Confirmation email sent. Please check your inbox.",
  });
}
