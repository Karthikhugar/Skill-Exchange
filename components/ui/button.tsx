"use client";

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

type ButtonVariant = "primary" | "cta" | "secondary" | "outline" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  asChild?: boolean;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    "bg-indigo-600/88 dark:bg-indigo-500/85 backdrop-blur-md text-white border border-white/25 shadow-[inset_0_1.5px_0_rgba(255,255,255,0.38),0_8px_22px_-6px_rgba(79,70,229,0.55)] hover:bg-indigo-600 dark:hover:bg-indigo-500 hover:-translate-y-[1px] hover:shadow-[inset_0_1.5px_0_rgba(255,255,255,0.45),0_12px_26px_-6px_rgba(79,70,229,0.65)] active:translate-y-0 active:scale-[0.97]",
  cta:
    "bg-indigo-600/88 dark:bg-indigo-500/85 backdrop-blur-md text-white border border-white/25 shadow-[inset_0_1.5px_0_rgba(255,255,255,0.38),0_8px_22px_-6px_rgba(79,70,229,0.55)] hover:bg-indigo-600 dark:hover:bg-indigo-500 hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.97]",
  secondary:
    "glass-pill text-secondary-foreground border hover:brightness-105 hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.97]",
  outline:
    "glass-pill text-foreground border hover:border-primary/50 hover:brightness-105 hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.97]",
  ghost:
    "bg-transparent text-foreground hover:bg-white/30 dark:hover:bg-white/10 active:scale-[0.97]",
  danger:
    "bg-rose-600/88 backdrop-blur-md text-white border border-white/25 shadow-[inset_0_1.5px_0_rgba(255,255,255,0.35),0_8px_20px_-6px_rgba(225,29,72,0.5)] hover:bg-rose-500 hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.97]",
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: "h-9 px-3.5 text-xs font-semibold rounded-xl gap-1.5",
  md: "h-10 px-4 text-sm font-semibold rounded-xl gap-2",
  lg: "h-11 px-5 text-sm font-semibold rounded-xl gap-2",
  icon: "h-9 w-9 rounded-xl p-0",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "primary",
      size = "md",
      loading = false,
      disabled,
      asChild = false,
      children,
      ...props
    },
    ref
  ) => {
    if (asChild) {
      return (
        <Slot
          ref={ref}
          className={cn(
            "inline-flex items-center justify-center transition-all duration-200 select-none disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
            variantStyles[variant],
            sizeStyles[size],
            className
          )}
          {...props}
        >
          {children}
        </Slot>
      );
    }

    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        className={cn(
          "inline-flex items-center justify-center transition-all duration-200 select-none disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
          variantStyles[variant],
          sizeStyles[size],
          className
        )}
        {...props}
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
        {children}
      </button>
    );
  }
);
Button.displayName = "Button";
