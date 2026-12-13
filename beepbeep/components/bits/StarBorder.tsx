"use client";

import type { ReactNode } from "react";

interface StarBorderProps {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  speedSec?: number;
}

/**
 * Animated orbital energy border inspired by React Bits' Star Border.
 */
export function StarBorder({
  children,
  className = "",
  innerClassName = "",
  speedSec = 4.5,
}: StarBorderProps) {
  return (
    <div className={`star-border-shell relative inline-flex overflow-hidden rounded-[9px] p-[1.5px] ${className}`}>
      <span
        aria-hidden
        className="star-border-beam pointer-events-none absolute -inset-[100%]"
        style={{ animationDuration: `${speedSec}s` }}
      />
      <div className={`relative z-10 w-full rounded-[7.5px] ${innerClassName}`}>{children}</div>
    </div>
  );
}
