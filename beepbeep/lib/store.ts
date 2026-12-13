import { create } from "zustand";
import { solveLayout, type Layout, type Point } from "./solver/layout";
import type { PairDistance, RangingSnapshot } from "./types";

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
  topView: boolean;
  ingest: (snapshot: RangingSnapshot) => void;
  select: (id: string | null) => void;
  setTopView: (v: boolean) => void;
}

const empty: RangingSnapshot = { t: 0, devices: [], distances: [] };

export const useMap = create<MapState>((set, get) => ({
  snapshot: empty,
  positions: new Map(),
  stale: new Set(),
  unplaced: [],
  layoutMode: "row",
  stress: 0,
  selectedId: null,
  topView: false,

  ingest(snapshot) {
    const prev = get().positions;
    const live = snapshot.devices.filter((d) => d.state === "ready").map((d) => d.id);
    const lookup = distanceLookup(snapshot.distances);
    const layout = solveLayout(live, lookup, prev);

    const positions = new Map(layout.positions);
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
  setTopView: (topView) => set({ topView }),
}));

function distanceLookup(distances: PairDistance[]) {
  const map = new Map<string, number | null>();
  for (const d of distances) {
    map.set(`${d.a}|${d.b}`, d.cm);
    map.set(`${d.b}|${d.a}`, d.cm);
  }
  return (a: string, b: string) => map.get(`${a}|${b}`) ?? null;
}
