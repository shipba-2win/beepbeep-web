"use client";

import { useMemo } from "react";
import { Html, Line } from "@react-three/drei";
import { copy } from "@/lib/copy";
import { useMap } from "@/lib/store";
import { colors } from "@/lib/theme";

/** One thin ruler between every placed pair, labelled in centimetres. Missing pairs are dashed, never guessed. */
export function DistanceRulers() {
  const snapshot = useMap((s) => s.snapshot);
  const positions = useMap((s) => s.positions);
  const stale = useMap((s) => s.stale);
  const unplaced = useMap((s) => s.unplaced);
  const selectedId = useMap((s) => s.selectedId);

  const rulers = useMemo(
    () =>
      snapshot.distances
        // Label position along each ruler varies so labels from one hub do not stack.
        .map((d, i) => ({ ...d, t: 0.42 + (i % 3) * 0.08 }))
        .filter((d) => positions.has(d.a) && positions.has(d.b) && !unplaced.includes(d.a) && !unplaced.includes(d.b))
        .map((d) => {
          const a = positions.get(d.a)!;
          const b = positions.get(d.b)!;
          const missing = d.cm === null || stale.has(d.a) || stale.has(d.b);
          return {
            key: `${d.a}|${d.b}`,
            a: [a.x / 100, 0.004, a.z / 100] as [number, number, number],
            b: [b.x / 100, 0.004, b.z / 100] as [number, number, number],
            mid: [(a.x + (b.x - a.x) * d.t) / 100, 0.03, (a.z + (b.z - a.z) * d.t) / 100] as [number, number, number],
            cm: d.cm,
            missing,
            related: selectedId === d.a || selectedId === d.b,
            confidence: d.confidence,
          };
        }),
    [snapshot, positions, stale, unplaced, selectedId],
  );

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
            opacity={r.missing ? 0.4 : r.related ? 0.95 : 0.35 + r.confidence * 0.25}
            toneMapped={false}
          />
          <Html position={r.mid} center zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
            <span className={`ruler-label${r.related ? " is-related" : ""}${r.missing ? " is-missing" : ""}`}>
              {r.missing || r.cm === null ? copy.noSignal : `${r.cm.toFixed(1)} cm`}
            </span>
          </Html>
        </group>
      ))}
    </>
  );
}
