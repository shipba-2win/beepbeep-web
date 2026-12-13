"use client";

import { Line } from "@react-three/drei";
import { colors } from "@/lib/theme";
import type { Point } from "@/lib/solver/layout";
import type { OperatorSafetyStatus } from "./safetyEngine";

interface SafetyTethersProps {
  operators: OperatorSafetyStatus[];
  anchorOffset: Point;
}

/**
 * Draws high-visibility acoustic proximity tethers between the machine beacon at (0, 0)
 * and every operator phone entering Caution, Critical, or Lost-signal zones.
 */
export function SafetyTethers({ operators, anchorOffset }: SafetyTethersProps) {
  return (
    <>
      {operators.map((op) => {
        if (!op.pos) return null;
        if (op.zone === "safe") return null;

        const x = (op.pos.x - anchorOffset.x) / 100;
        const z = (op.pos.z - anchorOffset.z) / 100;

        const isCritical = op.zone === "critical";
        const isLost = op.zone === "lost";
        const color = isCritical ? colors.lost : colors.connecting;

        return (
          <group key={op.id}>
            {/* Elevated laser-like proximity tether from beacon to operator phone */}
            <Line
              points={[
                [0, 0.032, 0.16],
                [x, 0.016, z],
              ]}
              color={color}
              lineWidth={isCritical ? 2.6 : 1.8}
              dashed={isLost}
              dashSize={0.02}
              gapSize={0.018}
              transparent
              opacity={isCritical ? 0.95 : isLost ? 0.6 : 0.85}
              toneMapped={false}
            />
          </group>
        );
      })}
    </>
  );
}
