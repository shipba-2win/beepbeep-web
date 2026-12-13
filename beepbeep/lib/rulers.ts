"use client";

import { useMemo } from "react";
import { useMap } from "./store";

/** Range rings drawn around the selected device, in metres. Real measures, not decoration. */
export const RANGES = [0.25, 0.5, 1];

/** Ruler geometry and labelling for every placed pair; shared by the 3D lines and the DOM labels. */
export function useRulers() {
  const snapshot = useMap((s) => s.snapshot);
  const positions = useMap((s) => s.positions);
  const stale = useMap((s) => s.stale);
  const unplaced = useMap((s) => s.unplaced);
  const selectedId = useMap((s) => s.selectedId);

  const rulers = useMemo(() => {
    const pairs = snapshot.distances.filter(
      (d) => positions.has(d.a) && positions.has(d.b) && !unplaced.includes(d.a) && !unplaced.includes(d.b),
    );
    const chain = spanningChain(pairs);
    return pairs.map((d) => {
      const a = positions.get(d.a)!;
      const b = positions.get(d.b)!;
      const missing = d.cm === null || stale.has(d.a) || stale.has(d.b);
      const related = selectedId === d.a || selectedId === d.b;
      return {
        key: `${d.a}|${d.b}`,
        a: [a.x / 100, 0.004, a.z / 100] as [number, number, number],
        b: [b.x / 100, 0.004, b.z / 100] as [number, number, number],
        mid: [(a.x + b.x) / 200, 0.03, (a.z + b.z) / 200] as [number, number, number],
        cm: d.cm,
        missing,
        related,
        labelled: related || (chain.has(`${d.a}|${d.b}`) && !missing),
      };
    });
  }, [snapshot, positions, stale, unplaced, selectedId]);
  return rulers;
}

/** Prim's algorithm over measured pairs: the shortest set that connects every device. */
function spanningChain(pairs: { a: string; b: string; cm: number | null }[]): Set<string> {
  const measured = pairs.filter((p) => p.cm !== null) as { a: string; b: string; cm: number }[];
  const nodes = [...new Set(measured.flatMap((p) => [p.a, p.b]))];
  const keys = new Set<string>();
  if (!nodes.length) return keys;
  const inTree = new Set([nodes[0]]);
  while (inTree.size < nodes.length) {
    let best: (typeof measured)[number] | null = null;
    for (const p of measured) {
      if (inTree.has(p.a) === inTree.has(p.b)) continue;
      if (!best || p.cm < best.cm) best = p;
    }
    if (!best) break;
    keys.add(`${best.a}|${best.b}`);
    inTree.add(best.a);
    inTree.add(best.b);
  }
  return keys;
}
