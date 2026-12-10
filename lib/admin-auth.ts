export const ADMIN_COOKIE_NAME = "se_admin_session";
export const ADMIN_SESSION_TTL_SEC = 8 * 60 * 60; // 8 hours

const encoder = new TextEncoder();

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Constant-time string comparison (Edge + Node safe, no timing leak).
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const bufA = encoder.encode(a);
  const bufB = encoder.encode(b);
  const maxLen = Math.max(bufA.length, bufB.length);
  let diff = bufA.length ^ bufB.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (bufA[i] ?? 0) ^ (bufB[i] ?? 0);
  }
  return diff === 0;
}

async function hmacSha256Hex(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return toHex(new Uint8Array(sig));
}

export async function signAdminSession(userId: string): Promise<string> {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret) {
    throw new Error("ADMIN_SESSION_SECRET is not configured");
  }
  const expiresAt = Date.now() + ADMIN_SESSION_TTL_SEC * 1000;
  const payload = `${userId}.${expiresAt}`;
  const sig = await hmacSha256Hex(payload, secret);
  return `${payload}.${sig}`;
}

export async function verifyAdminSession(
  token: string | undefined,
  expectedUserId: string
): Promise<boolean> {
  if (!token || !expectedUserId) return false;
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret) return false;

  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [userId, expiresStr, providedSig] = parts;
  if (!userId || !expiresStr || !providedSig) return false;

  if (!constantTimeEqual(userId, expectedUserId)) return false;

  const expiresAt = Number(expiresStr);
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return false;

  const expectedSig = await hmacSha256Hex(`${userId}.${expiresStr}`, secret);
  return constantTimeEqual(providedSig, expectedSig);
}

export function verifyAccessKey(submittedKey: string): boolean {
  const expectedKey = process.env.ADMIN_ACCESS_KEY;
  if (!expectedKey || !submittedKey) return false;
  return constantTimeEqual(submittedKey, expectedKey);
}

export function getAdminCookieOptions(maxAge = ADMIN_SESSION_TTL_SEC) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

// ============================================================================
// In-memory sliding-window rate limiters (5 failed logins / 15 min per email+IP)
// ============================================================================
interface RateBucket {
  count: number;
  resetAt: number;
}

const globalForRateLimit = globalThis as unknown as {
  __seLoginLimiter?: Map<string, RateBucket>;
  __seResendLimiter?: Map<string, RateBucket>;
};

const loginBuckets =
  globalForRateLimit.__seLoginLimiter ?? new Map<string, RateBucket>();
globalForRateLimit.__seLoginLimiter = loginBuckets;

const resendBuckets =
  globalForRateLimit.__seResendLimiter ?? new Map<string, RateBucket>();
globalForRateLimit.__seResendLimiter = resendBuckets;

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;

const RESEND_WINDOW_MS = 15 * 60 * 1000;
const RESEND_MAX_ATTEMPTS = 3;

export function checkLoginRateLimit(key: string): {
  allowed: boolean;
  retryAfterSec: number;
} {
  const now = Date.now();
  const bucket = loginBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    return { allowed: true, retryAfterSec: 0 };
  }
  if (bucket.count >= LOGIN_MAX_FAILURES) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordFailedLogin(key: string): void {
  const now = Date.now();
  const bucket = loginBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    loginBuckets.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    bucket.count += 1;
  }
}

export function clearFailedLogin(key: string): void {
  loginBuckets.delete(key);
}

export function consumeResendRateLimit(email: string): {
  allowed: boolean;
  retryAfterSec: number;
} {
  const key = email.trim().toLowerCase();
  const now = Date.now();
  const bucket = resendBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    resendBuckets.set(key, { count: 1, resetAt: now + RESEND_WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (bucket.count >= RESEND_MAX_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }
  bucket.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}
