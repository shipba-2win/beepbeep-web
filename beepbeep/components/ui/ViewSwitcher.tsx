"use client";

import { useEffect } from "react";
import { copy } from "@/lib/copy";
import { useMap, VIEW_MODES, type ViewMode } from "@/lib/store";

/** Glyphs drawn from what each view does, 16 px, one stroke weight. */
const GLYPH: Record<ViewMode, React.ReactNode> = {
  perspective: <path d="M 2 12 L 8 8.5 L 14 12 L 8 15.5 Z M 8 8.5 V 2" />,
  top: (
    <>
      <rect x="3" y="3" width="10" height="10" rx="1.5" />
      <circle cx="8" cy="8" r="1.2" />
    </>
  ),
  side: <path d="M 1.5 12.5 H 14.5 M 4 12.5 V 8 H 7 V 12.5 M 9.5 12.5 L 12 6.5" />,
  follow: (
    <>
      <circle cx="8" cy="8" r="5" />
      <path d="M 8 1 V 4 M 8 12 V 15 M 1 8 H 4 M 12 8 H 15" />
    </>
  ),
  orbit: <path d="M 13.5 8 A 5.5 3 0 1 1 10 5.3 M 10 5.3 L 11.8 3.8 M 10 5.3 L 11.6 7.2" />,
};

/** Camera modes for the map, also on keys 1 to 5 (T toggles the top view). */
export function ViewSwitcher() {
  const view = useMap((s) => s.view);
  const setView = useMap((s) => s.setView);
  const hasSelection = useMap((s) => s.selectedId !== null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const { view: current, setView: set } = useMap.getState();
      if (e.key.toLowerCase() === "t") set(current === "top" ? "perspective" : "top");
      const n = Number(e.key);
      if (n >= 1 && n <= VIEW_MODES.length) set(VIEW_MODES[n - 1]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div
      role="radiogroup"
      aria-label={copy.view}
      className="pointer-events-auto flex items-center gap-0.5 rounded-[10px] border border-line bg-ink-1 p-1"
    >
      {VIEW_MODES.map((mode, i) => {
        const active = view === mode;
        const waiting = mode === "follow" && active && !hasSelection;
        return (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={active}
            title={mode === "follow" && !hasSelection ? copy.followHint : `${copy.views[mode]} (${i + 1})`}
            onClick={() => setView(mode)}
            className={`flex h-8 items-center gap-2 whitespace-nowrap rounded-[6px] px-2.5 text-[12px] transition-colors duration-150 ${
              active ? "bg-ink-2 text-text" : "text-text-dim hover:text-text"
            }`}
          >
            <svg
              viewBox="0 0 16 16"
              width="16"
              height="16"
              fill="none"
              stroke={active ? "var(--signal)" : "currentColor"}
              strokeWidth="1.25"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              {GLYPH[mode]}
            </svg>
            {copy.views[mode]}
            <span className="num text-[11px] text-text-faint">{waiting ? "·" : i + 1}</span>
          </button>
        );
      })}
    </div>
  );
}
