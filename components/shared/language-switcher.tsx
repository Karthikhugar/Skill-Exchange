"use client";

import * as React from "react";
import { Check, Globe } from "lucide-react";
import { LOCALE_OPTIONS, type Locale } from "@/lib/i18n";
import { useT } from "@/components/providers/i18n-provider";
import { cn } from "@/lib/utils";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { locale, setLocale, t } = useT();
  const [open, setOpen] = React.useState(false);

  const active =
    LOCALE_OPTIONS.find((opt) => opt.code === locale) ?? LOCALE_OPTIONS[0];

  const handleSelect = (code: Locale) => {
    setLocale(code);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t("common.language")}
          className={cn(
            "glass-pill inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold text-foreground transition-colors hover:border-primary/40 cursor-pointer",
            compact && "px-2"
          )}
        >
          <Globe className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          <span>{compact ? active.short : active.label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-36 p-1.5">
        <div className="space-y-0.5" role="menu" aria-label={t("common.language")}>
          {LOCALE_OPTIONS.map((opt) => {
            const selected = opt.code === locale;
            return (
              <button
                key={opt.code}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => handleSelect(opt.code)}
                className={cn(
                  "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors cursor-pointer",
                  selected
                    ? "bg-primary/10 text-primary font-semibold"
                    : "text-foreground hover:bg-secondary"
                )}
              >
                <span>{opt.label}</span>
                {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
