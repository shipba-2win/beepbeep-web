import { create } from "zustand";
import { quatOf, stabilize, type Quat } from "./motion/orientation";
import { solveLayout, type Layout, type Point } from "./solver/layout";
import type { PairDistance, RangingSnapshot } from "./types";

/** How the camera looks at the room. */
export type ViewMode = "perspective" | "top" | "side" | "follow" | "orbit";
export const VIEW_MODES: ViewMode[] = ["perspective", "top", "side", "follow", "orbit"];

export interface MapState {
  snapshot: RangingSnapshot;
  /** Floor positions in centimetres. Includes stale devices at their last known spot. */
  positions: Map<string, Point>;
  /** Devices that are not live right now but keep their last position. */
  stale: Set<string>;
  unplaced: string[];
  layoutMode: Layout["mode"];
  stress: number;
  selectedId: string | null;
  view: ViewMode;
  ingest: (snapshot: RangingSnapshot) => void;
  select: (id: string | null) => void;
  setView: (v: ViewMode) => void;
}

const empty: RangingSnapshot = { t: 0, devices: [], distances: [] };

/** A device moves on the map only when the solver places it this far (cm) from where it is drawn. */
const MOVE_THRESHOLD_CM = 2.5;

/** Filtered orientation per device, carried between snapshots. */
const steady = new Map<string, Quat>();

export const useMap = create<MapState>((set, get) => ({
  snapshot: empty,
  positions: new Map(),
  stale: new Set(),
  unplaced: [],
  layoutMode: "row",
  stress: 0,
  selectedId: null,
  view: "perspective",

  ingest(raw) {
    // Sensor noise out before anything reads it: the models, the panel and the instruments.
    const snapshot: RangingSnapshot = {
      ...raw,
      devices: raw.devices.map((d) => {
        const q = stabilize(steady.get(d.id) ?? null, quatOf(d.orientation));
        steady.set(d.id, q);
        return { ...d, orientation: [q.x, q.y, q.z, q.w] as const };
      }),
    };
    for (const id of steady.keys()) if (!raw.devices.some((d) => d.id === id)) steady.delete(id);

    const prev = get().positions;
    const live = snapshot.devices.filter((d) => d.state === "ready").map((d) => d.id);
    const lookup = distanceLookup(snapshot.distances);
    const layout = solveLayout(live, lookup, prev);

    // Hysteresis: centimetre-level measurement noise must not slide devices around.
    const positions = new Map<string, Point>();
    for (const [id, p] of layout.positions) {
      const last = prev.get(id);
      positions.set(id, last && Math.hypot(p.x - last.x, p.z - last.z) < MOVE_THRESHOLD_CM ? last : p);
    }
    const stale = new Set<string>();
    const unplaced = [...layout.unplaced];
    for (const d of snapshot.devices) {
      if (positions.has(d.id) || unplaced.includes(d.id)) continue;
      const last = prev.get(d.id);
      if (last) {
        positions.set(d.id, last);
        stale.add(d.id);
      } else unplaced.push(d.id);
    }

    const { selectedId } = get();
    set({
      snapshot,
      positions,
      stale,
      unplaced,
      layoutMode: layout.mode,
      stress: layout.stress,
      selectedId: selectedId && snapshot.devices.some((d) => d.id === selectedId) ? selectedId : null,
    });
  },

  select: (selectedId) => set({ selectedId }),
  setView: (view) => set({ view }),
}));

function distanceLookup(distances: PairDistance[]) {
  const map = new Map<string, number | null>();
  for (const d of distances) {
    map.set(`${d.a}|${d.b}`, d.cm);
    map.set(`${d.b}|${d.a}`, d.cm);
  }
  return (a: string, b: string) => map.get(`${a}|${b}`) ?? null;
}
