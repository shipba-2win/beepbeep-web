"use client";

import { useEffect, useState } from "react";
import { WavePulseIcon } from "./bits/Icons";

interface PlateDevice {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  rot: number;
  laptop?: boolean;
  label: string;
  sizeLabel: string;
  heading: string;
  pose: string;
}

const DEVICES: PlateDevice[] = [
  { id: "a", x: 126, y: 292, w: 146, h: 100, r: 7, rot: -8, laptop: true, label: "ThinkPad", sizeLabel: "315 × 215 mm", heading: "352°", pose: "Sobre mesa" },
  { id: "b", x: 326, y: 156, w: 36, h: 76, r: 7, rot: 18, label: "iPhone 17", sizeLabel: "72 × 150 mm", heading: "018°", pose: "Pantalla arriba" },
  { id: "c", x: 422, y: 318, w: 36, h: 78, r: 8, rot: -32, label: "Xiaomi 14", sizeLabel: "72 × 153 mm", heading: "328°", pose: "Inclinado 14°" },
  { id: "d", x: 226, y: 102, w: 36, h: 74, r: 7, rot: 64, label: "iPhone 14", sizeLabel: "72 × 147 mm", heading: "064°", pose: "Pantalla arriba" },
];

const PAIRS: [string, string, string][] = [
  ["a", "b", "52.7 cm"],
  ["b", "c", "58.5 cm"],
  ["a", "c", "48.4 cm"],
  ["b", "d", "54.7 cm"],
  ["a", "d", "61.2 cm"],
  ["c", "d", "74.9 cm"],
];

/**
 * Interactive acoustic table diagram: click any device to emit a sonar chirp wavefront,
 * highlight its measured distance rulers, and inspect its physical dimensions and heading.
 */
export function RoomPlate() {
  const [activeId, setActiveId] = useState<string>("b");
  const [pulseKey, setPulseKey] = useState(0);

  // Periodic gentle emitter cycle when untouched
  useEffect(() => {
    const id = window.setInterval(() => {
      setPulseKey((k) => k + 1);
    }, 3400);
    return () => window.clearInterval(id);
  }, []);

  const at = (id: string) => DEVICES.find((d) => d.id === id)!;
  const active = at(activeId);

  const selectDevice = (id: string) => {
    setActiveId(id);
    setPulseKey((k) => k + 1);
  };

  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="state-dot" data-state="ready" aria-hidden />
          <span className="text-[12px] font-medium text-text">Mesa acústica interactiva</span>
        </div>
        <button
          type="button"
          onClick={() => setPulseKey((k) => k + 1)}
          className="inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-line bg-ink-2 px-2.5 text-[11px] font-medium text-text-dim transition-colors hover:border-signal/60 hover:text-signal"
        >
          <WavePulseIcon size={13} className="text-signal" />
          Emitir chirp
        </button>
      </div>

      <div className="relative p-2 sm:p-3">
        <svg
          viewBox="0 0 540 420"
          className="h-auto w-full select-none"
          role="img"
          aria-label="Cuatro dispositivos vistos desde arriba con distancias medidas en centímetros. Tocá un dispositivo para emitir un chirp."
        >
          <defs>
            <pattern id="plate-minor" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 H 0 V 20" fill="none" stroke="var(--line)" strokeWidth="0.5" />
            </pattern>
            <pattern id="plate-major" width="100" height="100" patternUnits="userSpaceOnUse">
              <rect width="100" height="100" fill="url(#plate-minor)" />
              <path d="M 100 0 H 0 V 100" fill="none" stroke="var(--line-strong)" strokeWidth="0.75" />
            </pattern>
            <radialGradient id="plate-fade" cx="50%" cy="50%" r="60%">
              <stop offset="52%" stopColor="white" />
              <stop offset="100%" stopColor="black" />
            </radialGradient>
            <mask id="plate-mask">
              <rect width="540" height="420" fill="url(#plate-fade)" />
            </mask>
          </defs>

          <rect width="540" height="420" fill="url(#plate-major)" mask="url(#plate-mask)" />

          {/* Expanding acoustic chirp wavefronts leaving the selected emitter */}
          <g key={`${active.id}-${pulseKey}`}>
            {[0, 0.55, 1.1].map((delay, i) => (
              <circle
                key={i}
                cx={active.x}
                cy={active.y}
                r={96}
                fill="none"
                stroke="var(--signal)"
                strokeWidth={i === 0 ? 1.5 : 1}
                className="sonar-ring"
                style={{ animationDelay: `${delay}s` }}
              />
            ))}
          </g>

          {/* Distance rulers */}
          {PAIRS.map(([p, q, label]) => {
            const a = at(p);
            const b = at(q);
            const related = p === activeId || q === activeId;
            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2;
            return (
              <g key={p + q} opacity={related ? 1 : 0.32} className="transition-opacity duration-200">
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={related ? "var(--signal)" : "var(--text-faint)"}
                  strokeWidth={related ? "1.35" : "1"}
                  strokeDasharray={related ? undefined : "3 3"}
                />
                {related && (
                  <>
                    <rect
                      x={mx - 32}
                      y={my - 10}
                      width="64"
                      height="20"
                      rx="5"
                      fill="var(--ink-0)"
                      stroke="var(--signal)"
                      strokeWidth="0.75"
                    />
                    <text
                      x={mx}
                      y={my}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize="11"
                      fontFamily="var(--font-mono)"
                      fill="var(--signal)"
                    >
                      {label}
                    </text>
                  </>
                )}
              </g>
            );
          })}

          {/* Interactive true-scale device bodies */}
          {DEVICES.map((d) => {
            const isSelected = d.id === activeId;
            return (
              <g
                key={d.id}
                onClick={() => selectDevice(d.id)}
                className="cursor-pointer"
                role="button"
                tabIndex={0}
                aria-label={`Seleccionar ${d.label}`}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    selectDevice(d.id);
                  }
                }}
              >
                <g transform={`translate(${d.x} ${d.y}) rotate(${d.rot})`}>
                  {isSelected && (
                    <rect
                      x={-d.w / 2 - 5}
                      y={-d.h / 2 - 5}
                      width={d.w + 10}
                      height={d.h + 10}
                      rx={d.r + 4}
                      fill="none"
                      stroke="var(--signal)"
                      strokeWidth="1"
                      opacity="0.35"
                    />
                  )}
                  <rect
                    x={-d.w / 2}
                    y={-d.h / 2}
                    width={d.w}
                    height={d.h}
                    rx={d.r}
                    fill={isSelected ? "var(--ink-2)" : "var(--ink-1)"}
                    stroke={isSelected ? "var(--signal)" : "var(--text-dim)"}
                    strokeWidth={isSelected ? "1.6" : "1"}
                  />
                  {d.laptop ? (
                    <>
                      <rect
                        x={-d.w / 2 + 12}
                        y={-d.h / 2 + 10}
                        width={d.w - 24}
                        height={d.h * 0.42}
                        rx="2"
                        fill="none"
                        stroke={isSelected ? "var(--signal)" : "var(--line-strong)"}
                        opacity={isSelected ? 0.6 : 1}
                      />
                      <rect
                        x={-18}
                        y={d.h / 2 - 22}
                        width={36}
                        height={14}
                        rx="2"
                        fill="none"
                        stroke="var(--line-strong)"
                      />
                    </>
                  ) : (
                    <>
                      <rect
                        x={-d.w / 2 + 3}
                        y={-d.h / 2 + 3}
                        width={d.w - 6}
                        height={d.h - 6}
                        rx={d.r - 2}
                        fill="none"
                        stroke="var(--line-strong)"
                      />
                      <line
                        x1="-5"
                        y1={-d.h / 2 + 7}
                        x2="5"
                        y2={-d.h / 2 + 7}
                        stroke={isSelected ? "var(--signal)" : "var(--text-faint)"}
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                      <path
                        d={`M 0 ${-d.h / 2 - 12} l -4.5 7.5 h 9 z`}
                        fill={isSelected ? "var(--signal)" : "var(--text-faint)"}
                      />
                    </>
                  )}
                </g>
                <text
                  x={d.x}
                  y={d.y + (d.laptop ? 70 : 58)}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight={isSelected ? 600 : 400}
                  fill={isSelected ? "var(--signal)" : "var(--text-dim)"}
                >
                  {d.label}
                </text>
              </g>
            );
          })}

          {/* Scale bar */}
          <g transform="translate(20 390)">
            <path d="M 0 0 V 8 H 100 V 0" fill="none" stroke="var(--text-dim)" />
            <text x="108" y="8" fontSize="10" fontFamily="var(--font-mono)" fill="var(--text-dim)">
              50 cm
            </text>
          </g>
          <text x="520" y="398" textAnchor="end" fontSize="10" fontFamily="var(--font-mono)" fill="var(--text-faint)">
            Tocá un equipo para emitir
          </text>
        </svg>
      </div>

      {/* Live readout strip for the clicked device */}
      <div className="grid grid-cols-3 divide-x divide-line border-t border-line bg-ink-0/60 text-[12px]">
        <div className="px-3.5 py-2.5">
          <span className="block text-[11px] text-text-faint">Emisor activo</span>
          <span className="font-medium text-signal">{active.label}</span>
        </div>
        <div className="px-3.5 py-2.5">
          <span className="block text-[11px] text-text-faint">Escala física</span>
          <span className="num text-text">{active.sizeLabel}</span>
        </div>
        <div className="px-3.5 py-2.5">
          <span className="block text-[11px] text-text-faint">Rumbo · Pose</span>
          <span className="num text-text">{active.heading}</span>
          <span className="ml-1.5 hidden text-text-dim sm:inline">{active.pose}</span>
        </div>
      </div>
    </div>
  );
}
