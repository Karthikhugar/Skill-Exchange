"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  createTranslator,
  isLocale,
  LOCALE_COOKIE,
  localeToLanguagePref,
  type Locale,
  type Translator,
} from "@/lib/i18n";

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: Translator;
}

const I18nContext = React.createContext<I18nContextValue>({
  locale: "en",
  setLocale: () => {},
  t: createTranslator("en"),
});

function readCookieLocale(): Locale | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(`${LOCALE_COOKIE}=`));
  const val = match ? decodeURIComponent(match.split("=")[1] || "") : "";
  return isLocale(val) ? val : null;
}

function writeCookieLocale(locale: Locale) {
  if (typeof document === "undefined") return;
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; SameSite=Lax`;
  document.documentElement.lang = locale;
}

export function I18nProvider({
  initialLocale = "en",
  children,
}: {
  initialLocale?: Locale;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [locale, setLocaleState] = React.useState<Locale>(initialLocale);

  React.useEffect(() => {
    const cookieLocale = readCookieLocale();
    if (cookieLocale && cookieLocale !== locale) {
      setLocaleState(cookieLocale);
      document.documentElement.lang = cookieLocale;
    } else {
      document.documentElement.lang = locale;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setLocale = React.useCallback(
    (next: Locale) => {
      setLocaleState(next);
      writeCookieLocale(next);

      // Best-effort sync to authenticated user's profile.language_pref
      const supabase = createClient();
      void supabase.auth.getUser().then(({ data: { user } }) => {
        if (!user) return;
        void supabase
          .from("profiles")
          .update({ language_pref: localeToLanguagePref(next) })
          .eq("id", user.id);
      });

      router.refresh();
    },
    [router]
  );

  const t = React.useMemo(() => createTranslator(locale), [locale]);

  const value = React.useMemo(
    () => ({ locale, setLocale, t }),
    [locale, setLocale, t]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** Hydrates locale from profile/server cookie when entering authenticated routes */
export function LocaleSync({ locale }: { locale: Locale }) {
  const ctx = React.useContext(I18nContext);
  const syncedRef = React.useRef(false);

  React.useEffect(() => {
    if (syncedRef.current) return;
    syncedRef.current = true;
    const cookieLocale = readCookieLocale();
    if (!cookieLocale && locale !== ctx.locale) {
      writeCookieLocale(locale);
      ctx.setLocale(locale);
    }
  }, [locale, ctx]);

  return null;
}

export function useT() {
  return React.useContext(I18nContext);
}
