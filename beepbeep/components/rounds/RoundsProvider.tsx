"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, type ReactNode, useCallback, useContext, useMemo } from "react";
import { type ServerRadarState, useServerRadar } from "@/components/radar/ServerRadar";
import { copy } from "@/lib/copy";

interface Rounds {
  /** The controller: room, Run/Stop, band, interval and the smoothed distances. */
  s: ServerRadarState;
  /** Take control of the Rounds of `code`. Switching rooms stops the running loop first. */
  attach: (code: string) => void;
}

const RoundsContext = createContext<Rounds | null>(null);

/**
 * Lives in the root layout, so the Rounds keep running while the host moves between pages
 * (map, Dino table, monitor...): the layout is not remounted on client-side navigation.
 * A full reload still ends them, like closing the tab.
 */
export function RoundsProvider({ children }: { children: ReactNode }) {
  // Its own resume token: the radar page's server mode runs a second controller in this tab.
  const s = useServerRadar(true, "", "beepbeep.rounds.resumeToken");
  const { room, setRoom, setRunning } = s;
  const attach = useCallback(
    (code: string) => {
      if (room === code) return;
      setRunning(false);
      setRoom(code);
    },
    [room, setRoom, setRunning],
  );
  const value = useMemo(() => ({ s, attach }), [s, attach]);
  return <RoundsContext.Provider value={value}>{children}</RoundsContext.Provider>;
}

export function useRounds(): Rounds {
  const ctx = useContext(RoundsContext);
  if (!ctx) throw new Error("useRounds needs <RoundsProvider> (app/layout.tsx)");
  return ctx;
}

/**
 * On every page but the room's own map: says the Rounds are still running, with Stop and a way
 * back to the map's full controls. Reads the URL, so it sits inside Suspense in the layout.
 */
export function RoundsPill() {
  const { s } = useRounds();
  const pathname = usePathname();
  if (!s.room || !s.running || pathname === `/s/${s.room}`) return null;
  return (
    <div className="pointer-events-none fixed bottom-[92px] right-3 z-[60] sm:right-4">
      <div
        role="status"
        className="pointer-events-auto flex items-center gap-2 rounded-full border border-line-strong bg-ink-1/95 py-1 pl-3 pr-1 text-[12px] shadow-[0_12px_36px_rgba(0,0,0,0.5)]"
      >
        <span className="state-dot" data-state={s.problem ? "connecting" : "ready"} aria-hidden />
        <span className="text-text">{copy.rounds.running}</span>
        <Link href={`/s/${s.room}`} className="num tracking-[0.12em] text-signal hover:underline">
          {s.room}
        </Link>
        <span className="num text-text-faint">· {s.rounds}</span>
        <button
          type="button"
          onClick={() => s.setRunning(false)}
          className="h-7 rounded-full border border-line bg-ink-2 px-2.5 text-[11px] text-text-dim transition-colors hover:border-lost/60 hover:text-lost"
        >
          {copy.rounds.stop}
        </button>
      </div>
    </div>
  );
}
