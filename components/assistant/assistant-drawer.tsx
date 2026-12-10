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
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open Study assistant"
        className="fixed bottom-20 right-4 z-40 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-lg transition-transform duration-150 ease-out hover:bg-indigo-700 active:scale-95 cursor-pointer md:bottom-6 md:right-6"
      >
        <MessageSquare className="h-4 w-4" />
        <span className="hidden sm:inline">Study assistant</span>
      </button>

      {/* Slide-over Panel */}
      <AnimatePresence>
        {open && (
          <div
            className="fixed inset-0 z-50 flex justify-end bg-slate-950/55"
            role="dialog"
            aria-modal="true"
            aria-label="Study assistant"
            onClick={() => setOpen(false)}
          >
            <motion.div
              initial={prefersReduced ? false : { x: "100%" }}
              animate={{ x: 0 }}
              exit={prefersReduced ? undefined : { x: "100%" }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-full max-w-md flex-col border-l border-border bg-card p-5 shadow-2xl"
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
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
