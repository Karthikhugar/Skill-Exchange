const LOCAL_HOST_RE = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i;

export function normalizeSiteUrl(raw: string): string {
  const trimmed = (raw || "")
    .trim()
    .replace(/^['"]|['"]$/g, "")
    .replace(/\/+$/, "");
  if (!trimmed) return "";
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return withProto
    .replace(/\/\/0\.0\.0\.0(?=[:/]|$)/g, "//localhost")
    .replace(/\/\/127\.0\.0\.1(?=[:/]|$)/g, "//localhost");
}

/**
 * Resolves the canonical public origin for absolute URLs ONLY
 * (email redirects, certificate QR codes, share links, referral links).
 * Priority: NEXT_PUBLIC_SITE_URL -> VERCEL_PROJECT_PRODUCTION_URL -> VERCEL_URL -> requestOrigin.
 * In production, fails loudly if it resolves to localhost.
 */
export function getSiteUrl(requestOrigin?: string | null): string {
  const candidates = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
    requestOrigin,
  ];

  let resolved = "";
  for (const c of candidates) {
    const norm = normalizeSiteUrl(c || "");
    if (norm) {
      resolved = norm;
      break;
    }
  }

  if (!resolved) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "Site URL is not configured in production. Set NEXT_PUBLIC_SITE_URL (or deploy on Vercel)."
      );
    }
    return "http://localhost:3000";
  }

  if (
    process.env.NODE_ENV === "production" &&
    process.env.VERCEL === "1" &&
    LOCAL_HOST_RE.test(resolved)
  ) {
    throw new Error(
      `Invalid production site URL "${resolved}": NEXT_PUBLIC_SITE_URL must not point to localhost in production.`
    );
  }

  return resolved;
}

export function buildSiteUrl(path: string, requestOrigin?: string | null): string {
  const base = getSiteUrl(requestOrigin);
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}
