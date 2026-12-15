"use client";

import * as React from "react";
import { domAnimation, LazyMotion, MotionConfig } from "framer-motion";
import { Toaster } from "sonner";
import { ThemeProvider, useTheme } from "./theme-provider";
import { I18nProvider } from "./i18n-provider";
import { PwaProvider } from "@/components/pwa/pwa-provider";
import { RouteProgress } from "@/components/shared/route-progress";
import { AppleBackdrop } from "@/components/shared/apple-backdrop";

function ThemedToaster() {
  const { theme } = useTheme();
  return (
    <Toaster
      theme={theme}
      position="bottom-right"
      richColors
      closeButton
      toastOptions={{
        classNames: {
          toast: "rounded-xl border border-border shadow-md",
        },
      }}
    />
  );
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <I18nProvider>
        <PwaProvider>
          <LazyMotion features={domAnimation}>
            <MotionConfig reducedMotion="user">
              <AppleBackdrop />
              <RouteProgress />
              {children}
              <ThemedToaster />
            </MotionConfig>
          </LazyMotion>
        </PwaProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}
