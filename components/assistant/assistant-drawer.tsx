"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Maximize2, MessageSquare, X } from "lucide-react";
import { useAssistantDrawer } from "./assistant-context";
import { AssistantChat } from "./assistant-chat";
import { Button } from "@/components/ui/button";

export function AssistantDrawer() {
  const pathname = usePathname();
  const prefersReduced = useReducedMotion();
  const { open, setOpen, prefill, videoContext, clearContext } =
    useAssistantDrawer();

  // Hide floating button on the full /assistant page
  if (pathname === "/assistant") return null;

  return (
    <>
      {/* Floating Study Assistant Trigger */}
      <motion.button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open Study assistant"
        initial={prefersReduced ? false : { opacity: 0, y: 16, scale: 0.92 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        whileHover={prefersReduced ? undefined : { scale: 1.04, y: -2 }}
        whileTap={prefersReduced ? undefined : { scale: 0.95 }}
        transition={{ type: "spring", stiffness: 420, damping: 28 }}
        className="fixed bottom-24 right-4 z-40 inline-flex items-center gap-2 rounded-full border border-white/30 bg-indigo-600/85 px-4 py-3 text-sm font-semibold text-white shadow-[inset_0_1.5px_0_rgba(255,255,255,0.42),0_12px_28px_-6px_rgba(79,70,229,0.6)] backdrop-blur-xl hover:bg-indigo-600 cursor-pointer md:bottom-6 md:right-6"
      >
        <MessageSquare className="h-4 w-4" />
        <span className="hidden sm:inline">Study assistant</span>
      </motion.button>

      {/* Slide-over Panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={prefersReduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReduced ? undefined : { opacity: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Study assistant"
            onClick={() => setOpen(false)}
          >
            <motion.div
              initial={prefersReduced ? false : { x: "100%" }}
              animate={{ x: 0 }}
              exit={prefersReduced ? undefined : { x: "100%" }}
              transition={{ type: "spring", stiffness: 360, damping: 34 }}
              onClick={(e) => e.stopPropagation()}
              className="glass-overlay flex h-full w-full max-w-md flex-col border-l p-5"
            >
              <div className="mb-4 flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                    <MessageSquare className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="text-sm font-bold text-foreground">
                      Study assistant
                    </h2>
                    <p className="text-[11px] text-muted-foreground">
                      Study help &amp; lesson recommendations
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    asChild
                    className="h-8 w-8"
                  >
                    <Link
                      href="/assistant"
                      onClick={() => setOpen(false)}
                      aria-label="Open full assistant page"
                      title="Open full page with history"
                    >
                      <Maximize2 className="h-4 w-4" />
                    </Link>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setOpen(false)}
                    aria-label="Close assistant"
                    className="h-8 w-8"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <div className="min-h-0 flex-1">
                <AssistantChat
                  compact
                  prefill={prefill}
                  videoContext={videoContext}
                  onClearVideoContext={clearContext}
                  onNavigateVideo={() => setOpen(false)}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
