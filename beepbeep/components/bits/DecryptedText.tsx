"use client";

import { useEffect, useState } from "react";

const GLYPHS = "ABCDEFGHJKLMNPQRSTUVWXYZ234567890·—+";

interface DecryptedTextProps {
  text: string;
  className?: string;
  speedMs?: number;
  /** Re-run cipher reveal when hovered. */
  animateOnHover?: boolean;
}

/**
 * Kinetic cipher-to-clear text reveal inspired by React Bits' Decrypted Text.
 */
export function DecryptedText({
  text,
  className = "",
  speedMs = 26,
  animateOnHover = false,
}: DecryptedTextProps) {
  const [display, setDisplay] = useState<string | null>(null);
  const [trigger, setTrigger] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let step = 0;
    const total = text.length;
    const timer = window.setInterval(() => {
      step += 1;
      let out = "";
      for (let i = 0; i < total; i++) {
        const ch = text[i];
        if (ch === " " || ch === "·" || ch === "." || i < step) {
          out += ch;
        } else {
          out += GLYPHS[(step * 7 + i * 13) % GLYPHS.length];
        }
      }
      setDisplay(out);
      if (step >= total) window.clearInterval(timer);
    }, speedMs);

    return () => window.clearInterval(timer);
  }, [text, speedMs, trigger]);

  return (
    <span
      className={className}
      onMouseEnter={animateOnHover ? () => setTrigger((n) => n + 1) : undefined}
    >
      {display ?? text}
    </span>
  );
}
