"use client";

import { useMemo } from "react";
import { Html, Line } from "@react-three/drei";
import { copy } from "@/lib/copy";
import { useMap } from "@/lib/store";
import { colors } from "@/lib/theme";

/**
 * Faint rulers between placed pairs. To keep the map quiet, only the shortest spanning set of
 * pairs (one chain through all devices) and the selected device's pairs carry a label.
 * Missing pairs are dashed, never guessed.
 */
export function DistanceRulers() {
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

  return (
    <>
      {rulers.map((r) => (
        <group key={r.key}>
          <Line
            points={[r.a, r.b]}
            color={r.missing ? colors.lost : r.related ? colors.signal : colors.textFaint}
            lineWidth={r.related ? 1.6 : 1}
            dashed={r.missing}
            dashSize={0.012}
            gapSize={0.012}
            transparent
            opacity={r.missing ? 0.35 : r.related ? 0.95 : 0.22}
            toneMapped={false}
          />
          {r.labelled && (
            <Html position={r.mid} center zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
              <span className={`ruler-label${r.related ? " is-related" : ""}${r.missing ? " is-missing" : ""}`}>
                {r.missing || r.cm === null ? copy.noSignal : `${r.cm.toFixed(1)} cm`}
              </span>
            </Html>
          )}
        </group>
      ))}
    </>
  );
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
