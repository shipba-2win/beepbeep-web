"use client";

interface BlurTextProps {
  text: string;
  className?: string;
  delayMs?: number;
  stepMs?: number;
}

/**
 * Staggered word reveal inspired by React Bits' Blur Text / Split Text.
 */
export function BlurText({ text, className = "", delayMs = 40, stepMs = 75 }: BlurTextProps) {
  const words = text.split(" ");
  return (
    <span className={className} aria-label={text}>
      {words.map((word, idx) => (
        <span
          key={`${word}-${idx}`}
          aria-hidden
          className="blur-word inline-block"
          style={{ animationDelay: `${delayMs + idx * stepMs}ms` }}
        >
          {word}
          {idx < words.length - 1 ? "\u00A0" : ""}
        </span>
      ))}
    </span>
  );
}
