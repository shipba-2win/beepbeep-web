/**
 * Tiny external store for live machine kinematic telemetry (speed % and spindle RPM).
 * Mirrors lib/hud.ts so high-frequency braking/ramp animations update only the numeric
 * HUD readouts without re-rendering IndustrialView or the 3D scene tree.
 */
export interface MachineTelemetry {
  speedPct: number;
  rpm: number;
}

let state: MachineTelemetry = { speedPct: 100, rpm: 2400 };
const listeners = new Set<() => void>();

export const machineTelemetry = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  set(speedPct: number, rpm: number) {
    const s = Math.round(speedPct);
    const r = Math.round(rpm / 10) * 10;
    if (s === state.speedPct && r === state.rpm) return;
    state = { speedPct: s, rpm: r };
    listeners.forEach((l) => l());
  },
};
