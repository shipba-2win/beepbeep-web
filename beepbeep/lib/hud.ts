/**
 * Camera facts the 2D overlay needs (compass and scale bar), published from inside the 3D
 * scene. A tiny external store: it only notifies when a rounded value changes, so the
 * overlay re-renders a few times per camera move, not every frame.
 */
export interface HudState {
  /** Where the camera looks on the floor: 0 = north (-Z), 90 = east (+X). */
  azimuth: number;
  /** Scale bar: its length in CSS pixels and the real length it stands for, in cm. */
  scalePx: number;
  scaleCm: number;
}

let state: HudState = { azimuth: 0, scalePx: 0, scaleCm: 10 };
const listeners = new Set<() => void>();

export const hud = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  set(next: HudState) {
    const same =
      Math.round(next.azimuth) === Math.round(state.azimuth) &&
      Math.round(next.scalePx) === Math.round(state.scalePx) &&
      next.scaleCm === state.scaleCm;
    if (same) return;
    state = next;
    listeners.forEach((l) => l());
  },
};

/** Real lengths the scale bar may show, in cm. */
const NICE_CM = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500];

/** Largest nice length that still fits in `maxPx`, given how many pixels one metre spans. */
export function pickScale(pxPerMetre: number, maxPx = 140): { cm: number; px: number } {
  let pick = NICE_CM[0];
  for (const cm of NICE_CM) if ((cm / 100) * pxPerMetre <= maxPx) pick = cm;
  return { cm: pick, px: (pick / 100) * pxPerMetre };
}
