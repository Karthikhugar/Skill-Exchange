export type Locale = "en" | "hi" | "kn";

export const LOCALE_COOKIE = "se_locale";

export const LOCALE_OPTIONS: {
  code: Locale;
  short: string;
  label: string;
  languagePref: "English" | "Hindi" | "Kannada";
}[] = [
  { code: "en", short: "EN", label: "English", languagePref: "English" },
  { code: "hi", short: "हिं", label: "हिन्दी", languagePref: "Hindi" },
  { code: "kn", short: "ಕ", label: "ಕನ್ನಡ", languagePref: "Kannada" },
];

export function isLocale(value: unknown): value is Locale {
  return value === "en" || value === "hi" || value === "kn";
}

export function languagePrefToLocale(pref?: string | null): Locale {
  const norm = (pref || "").trim().toLowerCase();
  if (norm === "hindi" || norm === "hi") return "hi";
  if (norm === "kannada" || norm === "kn") return "kn";
  return "en";
}

export function localeToLanguagePref(
  locale: Locale
): "English" | "Hindi" | "Kannada" {
  if (locale === "hi") return "Hindi";
  if (locale === "kn") return "Kannada";
  return "English";
}
