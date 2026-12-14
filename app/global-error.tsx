"use client";

import * as React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className="dark">
      <body className="flex min-h-screen flex-col items-center justify-center bg-[#090d16] px-4 text-center font-sans text-slate-100">
        <div className="max-w-md rounded-2xl border border-rose-500/30 bg-[#111827] p-8 shadow-2xl">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold">Something went wrong</h1>
          <p className="mt-2 text-sm text-slate-400">
            {error?.message || "An unexpected application error occurred."}
          </p>
          {error?.digest && (
            <p className="mt-2 font-mono text-[11px] text-slate-500">
              Error ID: {error.digest}
            </p>
          )}
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={() => reset()}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              Reload page
            </button>
            <a
              href="/"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/60 px-5 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800"
            >
              Go home
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
