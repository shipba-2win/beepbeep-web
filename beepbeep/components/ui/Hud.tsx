"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { copy } from "@/lib/copy";
import { hud } from "@/lib/hud";
import { useMap } from "@/lib/store";

const useHud = () => useSyncExternalStore(hud.subscribe, hud.get, hud.get);

/** Bottom-left instruments: compass for the camera, scale bar for the floor, and the session's status line. */
export function Hud({ simulated }: { simulated: boolean }) {
  return (
    <div className="pointer-events-none flex items-end gap-4">
      <Compass />
      <div className="flex flex-col gap-2 pb-1">
        <ScaleBar />
        <StatusLine simulated={simulated} />
      </div>
    </div>
  );
}

function Compass() {
  const { azimuth } = useHud();
  return (
    <svg viewBox="-40 -40 80 80" width="72" height="72" role="img" aria-label={`Norte a ${Math.round(azimuth)}°`}>
      <circle r="34" fill="var(--ink-1)" stroke="var(--line)" />
      <g style={{ transform: `rotate(${-azimuth}deg)`, transition: "transform 120ms linear" }}>
        {Array.from({ length: 12 }, (_, i) => i * 30)
          .filter((d) => d !== 0)
          .map((d) => (
            <line key={d} x1="0" y1="-34" x2="0" y2={d % 90 === 0 ? -29 : -31} stroke="var(--text-faint)" transform={`rotate(${d})`} />
          ))}
        <text y="-28" textAnchor="middle" dominantBaseline="central" fontSize="9" fontWeight="600" fontFamily="var(--font-mono)" fill="var(--signal)">
          N
        </text>
        <path d="M 0 -19 L 4.5 0 L 0 -3 L -4.5 0 Z" fill="var(--signal)" />
        <path d="M 0 19 L 4.5 0 L 0 3 L -4.5 0 Z" fill="var(--line-strong)" />
      </g>
    </svg>
  );
}

function ScaleBar() {
  const { scalePx, scaleCm } = useHud();
  if (scalePx <= 0) return null;
  const label = scaleCm >= 100 ? `${scaleCm / 100} m` : `${scaleCm} cm`;
  return (
    <div className="flex items-end gap-2" aria-label={`${copy.scale}: ${label}`}>
      <svg width={scalePx + 2} height="10" className="overflow-visible" aria-hidden>
        <path d={`M 1 0 V 9 H ${scalePx + 1} V 0`} fill="none" stroke="var(--text-dim)" strokeWidth="1" />
        <line x1={scalePx / 2 + 1} y1="5" x2={scalePx / 2 + 1} y2="9" stroke="var(--text-faint)" />
      </svg>
      <span className="num text-[11px] leading-none text-text-dim">{label}</span>
    </div>
  );
}

function StatusLine({ simulated }: { simulated: boolean }) {
  const snapshot = useMap((s) => s.snapshot);
  const mode = useMap((s) => s.layoutMode);
  const stress = useMap((s) => s.stress);
  const now = useClock(500);
  const measured = snapshot.distances.some((d) => d.cm !== null);
  const age = snapshot.t ? Math.max(0, (now - snapshot.t) / 1000) : null;

  return (
    <p className="num flex flex-wrap items-center gap-x-3 text-[11px] text-text-dim">
      <span className="flex items-center gap-1.5">
        <span className="state-dot" data-state={simulated ? "connecting" : "ready"} aria-hidden />
        {simulated ? copy.simulated : copy.live}
      </span>
      <span>
        {snapshot.devices.length} {copy.devices.toLowerCase()}
      </span>
      {snapshot.devices.length > 1 && (
        <span>
          {measured ? copy.layout[mode] : copy.noDistancesYet.replace(/\.$/, "").toLowerCase()}
          {measured && mode === "mds" && stress > 0 && ` · ±${stress.toFixed(1)} cm`}
        </span>
      )}
      {age !== null && (
        <span>
          {copy.lastUpdate} {age < 1 ? "ahora" : `hace ${age.toFixed(0)} s`}
        </span>
      )}
    </p>
  );
}

function useClock(ms: number) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
