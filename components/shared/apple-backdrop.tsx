"use client";

import * as React from "react";

/**
 * Subtle architectural silk-light backdrop behind all frosted glass surfaces.
 * Gives backdrop-filter real tonal depth to refract (Apple macOS / visionOS style)
 * while staying calm, restrained, and strictly pointer-events-none.
 */
export function AppleBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none"
    >
      {/* Top-left sculpted cool-indigo light curve */}
      <div className="apple-orb apple-orb-1" />
      {/* Top-right titanium silver-blue sheen */}
      <div className="apple-orb apple-orb-2" />
      {/* Bottom-center deep horizon reflection */}
      <div className="apple-orb apple-orb-3" />
      {/* Subtle architectural hairlines for realistic frosted refraction */}
      <div className="apple-horizon-line" />
    </div>
  );
}
