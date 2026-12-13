"use client";

import { Line } from "@react-three/drei";
import { useRulers } from "@/lib/rulers";
import { colors } from "@/lib/theme";

/**
 * Faint rulers between placed pairs. To keep the map quiet, only the shortest spanning set of
 * pairs (one chain through all devices) and the selected device's pairs carry a label.
 * Missing pairs are dashed, never guessed.
 */
export function DistanceRulers() {
  const rulers = useRulers();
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
        </group>
      ))}
    </>
  );
}
