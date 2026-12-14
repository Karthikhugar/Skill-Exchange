import { en, type Dictionary } from "./en";
import { hi } from "./hi";
import { kn } from "./kn";
import type { Locale } from "./types";

export {
  LOCALE_COOKIE,
  LOCALE_OPTIONS,
  isLocale,
  languagePrefToLocale,
  localeToLanguagePref,
  type Locale,
} from "./types";
export type { Dictionary } from "./en";

const DICTS: Record<Locale, Dictionary> = { en, hi, kn };

export function getDictionary(locale: Locale): Dictionary {
  return DICTS[locale] ?? en;
}

type Join<K, P> = K extends string
  ? P extends string
    ? `${K}.${P}`
    : never
  : never;

type NestedKeys<T> = {
  [K in keyof T]: T[K] extends string ? K : Join<K, NestedKeys<T[K]>>;
}[keyof T];

export type TranslationKey = NestedKeys<Dictionary>;

function lookup(dict: Dictionary, key: string): string {
  const parts = key.split(".");
  let curr: unknown = dict;
  for (const part of parts) {
    if (curr && typeof curr === "object" && part in curr) {
      curr = (curr as Record<string, unknown>)[part];
    } else {
      return key;
    }
  }
  return typeof curr === "string" ? curr : key;
}

export type Translator = (
  key: TranslationKey,
  vars?: Record<string, string | number>
) => string;

export function createTranslator(locale: Locale): Translator {
  const dict = getDictionary(locale);
  return (key, vars) => {
    let text = lookup(dict, key);
    if (text === key && locale !== "en") {
      text = lookup(en, key);
    }
    if (!vars) return text;
    return Object.entries(vars).reduce(
      (acc, [k, v]) => acc.replaceAll(`{${k}}`, String(v)),
      text
    );
  };
}
