"use client";

import { useRef, useState, type MouseEvent, type ReactNode } from "react";

interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
  spotlightColor?: string;
  /** Show subtle animated top-edge light sweep on hover. */
  accentBorder?: boolean;
  onClick?: () => void;
}

/**
 * Cursor-tracking illuminated surface inspired by React Bits' Spotlight Card & Magic Bento.
 */
export function SpotlightCard({
  children,
  className = "",
  spotlightColor = "rgba(198, 241, 53, 0.13)",
  accentBorder = true,
  onClick,
}: SpotlightCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [opacity, setOpacity] = useState(0);

  const handleMove = (e: MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseEnter={() => setOpacity(1)}
      onMouseLeave={() => setOpacity(0)}
      onClick={onClick}
      className={`group relative overflow-hidden rounded-[12px] border border-line bg-ink-1 transition-colors duration-200 hover:border-line-strong ${className}`}
    >
      {/* Interior radial spotlight */}
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-px rounded-[12px] transition-opacity duration-300"
        style={{
          opacity,
          background: `radial-gradient(420px circle at ${pos.x}px ${pos.y}px, ${spotlightColor}, transparent 68%)`,
        }}
      />
      {/* Illuminated perimeter ring */}
      {accentBorder && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-[12px] transition-opacity duration-300"
          style={{
            opacity,
            padding: "1px",
            background: `radial-gradient(240px circle at ${pos.x}px ${pos.y}px, rgba(198, 241, 53, 0.55), transparent 70%)`,
            WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
            WebkitMaskComposite: "xor",
            maskComposite: "exclude",
          }}
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}
