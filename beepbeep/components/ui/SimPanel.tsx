"use client";

import { useState } from "react";
import { copy } from "@/lib/copy";
import type { Simulator } from "@/lib/sim/simulator";
import { useMap } from "@/lib/store";

const btn =
  "h-8 rounded-[6px] border border-line bg-ink-2 px-3 text-[12px] transition-colors duration-150 hover:border-line-strong disabled:opacity-40";

/** Developer controls for the simulated data source. Hidden when the real SDK feeds the map. */
export function SimPanel({ sim }: { sim: Simulator }) {
  const [open, setOpen] = useState(false);
  const [, bump] = useState(0);
  const selectedId = useMap((s) => s.selectedId);
  const devices = useMap((s) => s.snapshot.devices);
  const others = devices.filter((d) => d.id !== selectedId);

  if (!open)
    return (
      <button type="button" className={`${btn} pointer-events-auto`} onClick={() => setOpen(true)}>
        {copy.dev.title}
      </button>
    );

  return (
    <section
      aria-label={copy.dev.title}
      className="pointer-events-auto w-[300px] space-y-3 rounded-[10px] border border-line bg-ink-1 p-4 text-[12px]"
    >
      <header className="flex items-center justify-between">
        <h2 className="text-[14px] font-medium">{copy.dev.title}</h2>
        <button type="button" className="text-text-dim hover:text-text" onClick={() => setOpen(false)}>
          Cerrar
        </button>
      </header>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={() => sim.addPhone()}>
          {copy.dev.addPhone}
        </button>
        <button
          type="button"
          className={btn}
          onClick={() => {
            sim.toggleMotion();
            bump((n) => n + 1);
          }}
          aria-pressed={sim.autoMotion}
        >
          {copy.dev.motion}: {sim.autoMotion ? "sí" : "no"}
        </button>
      </div>

      {selectedId ? (
        <div className="space-y-3 border-t border-line pt-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} onClick={() => sim.dropAndRecover(selectedId)}>
              {copy.dev.drop}
            </button>
            <button type="button" className={btn} onClick={() => sim.remove(selectedId)}>
              {copy.dev.remove}
            </button>
          </div>
          <Slider label="Inclinación X" onChange={(v) => (sim.setTilt(selectedId, v, 0), bump((n) => n + 1))} />
          <Slider label="Inclinación Z" onChange={(v) => (sim.setTilt(selectedId, 0, v), bump((n) => n + 1))} />
          <div className="flex flex-wrap gap-2">
            {others.map((o) => (
              <button
                key={o.id}
                type="button"
                className={`${btn} ${sim.isBlocked(selectedId, o.id) ? "border-lost text-lost" : ""}`}
                aria-pressed={sim.isBlocked(selectedId, o.id)}
                onClick={() => {
                  sim.togglePair(selectedId, o.id);
                  bump((n) => n + 1);
                }}
              >
                {copy.dev.blockPair}: {o.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-text-dim">Elegí un dispositivo para controlarlo.</p>
      )}
    </section>
  );
}

function Slider({ label, onChange }: { label: string; onChange: (v: number) => void }) {
  const [v, setV] = useState(0);
  return (
    <label className="grid grid-cols-[88px_1fr_36px] items-center gap-2">
      <span className="text-text-dim">{label}</span>
      <input
        type="range"
        min={-60}
        max={60}
        value={v}
        className="accent-signal"
        onChange={(e) => {
          const n = Number(e.target.value);
          setV(n);
          onChange(n);
        }}
      />
      <span className="num text-right">{v}°</span>
    </label>
  );
}
