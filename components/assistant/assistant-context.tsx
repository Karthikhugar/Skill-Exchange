"use client";

import * as React from "react";

export interface AssistantVideoContext {
  id?: string;
  title: string;
  category?: string;
  description?: string;
}

interface AssistantDrawerContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
  prefill: string;
  videoContext: AssistantVideoContext | null;
  openWithContext: (opts?: {
    prefill?: string;
    videoContext?: AssistantVideoContext | null;
  }) => void;
  clearContext: () => void;
}

const AssistantDrawerContext = React.createContext<
  AssistantDrawerContextValue | undefined
>(undefined);

export function AssistantDrawerProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const [prefill, setPrefill] = React.useState("");
  const [videoContext, setVideoContext] =
    React.useState<AssistantVideoContext | null>(null);

  const openWithContext = React.useCallback(
    (opts?: {
      prefill?: string;
      videoContext?: AssistantVideoContext | null;
    }) => {
      if (opts?.videoContext !== undefined) {
        setVideoContext(opts.videoContext);
      }
      if (opts?.prefill !== undefined) {
        setPrefill(opts.prefill);
      }
      setOpen(true);
    },
    []
  );

  const clearContext = React.useCallback(() => {
    setVideoContext(null);
    setPrefill("");
  }, []);

  return (
    <AssistantDrawerContext.Provider
      value={{
        open,
        setOpen,
        prefill,
        videoContext,
        openWithContext,
        clearContext,
      }}
    >
      {children}
    </AssistantDrawerContext.Provider>
  );
}

export function useAssistantDrawer() {
  const ctx = React.useContext(AssistantDrawerContext);
  if (!ctx) {
    throw new Error(
      "useAssistantDrawer must be used within AssistantDrawerProvider"
    );
  }
  return ctx;
}
