export function normalizeSiteUrl(raw: string): string {
  const trimmed = (raw || "").trim().replace(/\/+$/, "");
  if (!trimmed) return "http://localhost:3000";
  return trimmed.replace(/\/\/0\.0\.0\.0(?=[:/]|$)/g, "//localhost");
}

export function getSiteUrl(): string {
  return normalizeSiteUrl(
    process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"
  );
}

export function buildSiteUrl(path: string): string {
  const base = getSiteUrl();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}
