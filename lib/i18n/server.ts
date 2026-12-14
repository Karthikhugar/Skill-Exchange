import { cookies } from "next/headers";
import {
  createTranslator,
  getDictionary,
  isLocale,
  languagePrefToLocale,
  LOCALE_COOKIE,
  type Locale,
} from "./index";

export async function getServerLocale(
  profileLanguagePref?: string | null
): Promise<Locale> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(LOCALE_COOKIE)?.value;
  if (isLocale(raw)) return raw;
  if (profileLanguagePref) return languagePrefToLocale(profileLanguagePref);
  return "en";
}

export async function getT(profileLanguagePref?: string | null) {
  const locale = await getServerLocale(profileLanguagePref);
  return {
    locale,
    dict: getDictionary(locale),
    t: createTranslator(locale),
  };
}
