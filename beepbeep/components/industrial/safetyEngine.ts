import type { DeviceSnapshot, PairDistance } from "@/lib/types";
import type { Point } from "@/lib/solver/layout";

export type SafetyMode = "normal" | "caution" | "estop" | "failsafe";
export type OperatorZone = "safe" | "caution" | "critical" | "lost";

export interface SafetyThresholds {
  /** Inside this radius (cm), the machine executes an immediate safe stop (E-STOP). */
  stopRadiusCm: number;
  /** Inside this radius (cm), the machine switches to slow collaborative speed. */
  cautionRadiusCm: number;
}

export const DEFAULT_THRESHOLDS: SafetyThresholds = {
  stopRadiusCm: 38,
  cautionRadiusCm: 72,
};

export interface OperatorSafetyStatus {
  id: string;
  label: string;
  state: DeviceSnapshot["state"];
  zone: OperatorZone;
  /** Distance to the machine beacon in cm, or null if unmeasured/unplaced. */
  distCm: number | null;
  /** Whether the distance came from a direct acoustic pair measurement vs solved floor geometry. */
  directMeasurement: boolean;
  /** Floor coordinates in cm when placed. */
  pos: Point | null;
}

export interface SafetyEvaluation {
  mode: SafetyMode;
  /** Target cycle speed ratio (0..1). */
  targetSpeedRatio: number;
  /** Target spindle RPM. */
  targetRpm: number;
  /** Whether high-energy tool (laser/welder) is allowed to operate. */
  toolActive: boolean;
  /** Whether mechanical safety brakes are locked. */
  brakeEngaged: boolean;
  /** Nearest active operator (with known distance), if any. */
  nearestOperator: OperatorSafetyStatus | null;
  /** Operators sorted by proximity (closest first; lost/unplaced at end). */
  operators: OperatorSafetyStatus[];
  /** Human-readable short reason in Spanish. */
  reason: string;
}

/**
 * Computes machine safety behaviour from live BeepBeep ranging data.
 * Follows fail-safe industrial principles (ISO 13849 / collaborative robotics):
 * - Critical breach (<= stopRadiusCm) -> E-STOP (0%, brake engaged, tool locked).
 * - Caution breach (<= cautionRadiusCm) -> Collaborative slow mode (25%, low RPM, tool standby).
 * - Lost/stale signal for an operator last seen near the workcell -> Fail-Safe (20%, tool standby).
 * - All clear -> Full production speed (100%, 2400 RPM, tool active).
 */
export function evaluateSafety({
  devices,
  positions,
  distances,
  stale,
  machineAnchorId,
  machinePos = { x: 0, z: 0 },
  thresholds = DEFAULT_THRESHOLDS,
}: {
  devices: DeviceSnapshot[];
  positions: Map<string, Point>;
  distances: PairDistance[];
  stale: Set<string>;
  machineAnchorId: string | null;
  machinePos?: Point;
  thresholds?: SafetyThresholds;
}): SafetyEvaluation {
  const directToAnchor = new Map<string, number | null>();
  if (machineAnchorId) {
    for (const pair of distances) {
      if (pair.a === machineAnchorId) directToAnchor.set(pair.b, pair.cm);
      else if (pair.b === machineAnchorId) directToAnchor.set(pair.a, pair.cm);
    }
  }

  const operators: OperatorSafetyStatus[] = [];

  for (const device of devices) {
    if (device.id === machineAnchorId || device.isHost) continue;

    const pos = positions.get(device.id) ?? null;
    const isStale = stale.has(device.id) || device.state !== "ready";
    const directCm = machineAnchorId ? directToAnchor.get(device.id) : undefined;
    const hasDirect = typeof directCm === "number" && Number.isFinite(directCm);
    const geomCm = pos ? Math.hypot(pos.x - machinePos.x, pos.z - machinePos.z) : null;

    // Prefer direct measured distance when live; fall back to solved floor distance.
    // Never invent a distance if the direct pair is explicitly null AND device is unplaced.
    const directBlocked = machineAnchorId !== null && directToAnchor.has(device.id) && directCm === null;
    const distCm = hasDirect ? directCm : directBlocked ? null : geomCm;

    let zone: OperatorZone;
    if (isStale || distCm === null) {
      zone = "lost";
    } else if (distCm <= thresholds.stopRadiusCm) {
      zone = "critical";
    } else if (distCm <= thresholds.cautionRadiusCm) {
      zone = "caution";
    } else {
      zone = "safe";
    }

    operators.push({
      id: device.id,
      label: device.label,
      state: device.state,
      zone,
      distCm: isStale ? geomCm : distCm,
      directMeasurement: hasDirect && !isStale,
      pos,
    });
  }

  operators.sort((a, b) => {
    const score = (z: OperatorZone) => (z === "critical" ? 0 : z === "caution" ? 1 : z === "lost" ? 2 : 3);
    if (score(a.zone) !== score(b.zone)) return score(a.zone) - score(b.zone);
    return (a.distCm ?? Infinity) - (b.distCm ?? Infinity);
  });

  const criticalOp = operators.find((o) => o.zone === "critical") ?? null;
  const cautionOp = operators.find((o) => o.zone === "caution") ?? null;
  const failsafeOp =
    operators.find(
      (o) =>
        o.zone === "lost" &&
        (o.distCm === null || o.distCm <= thresholds.cautionRadiusCm + 22),
    ) ?? null;

  const liveMeasured = operators
    .filter((o) => o.zone !== "lost" && o.distCm !== null)
    .sort((a, b) => (a.distCm ?? Infinity) - (b.distCm ?? Infinity));
  const nearestOperator = liveMeasured[0] ?? operators[0] ?? null;

  if (criticalOp) {
    return {
      mode: "estop",
      targetSpeedRatio: 0,
      targetRpm: 0,
      toolActive: false,
      brakeEngaged: true,
      nearestOperator: criticalOp,
      operators,
      reason: `${criticalOp.label} en zona crítica (${criticalOp.distCm?.toFixed(1)} cm)`,
    };
  }

  if (cautionOp) {
    return {
      mode: "caution",
      targetSpeedRatio: 0.25,
      targetRpm: 480,
      toolActive: false,
      brakeEngaged: false,
      nearestOperator: cautionOp,
      operators,
      reason: `${cautionOp.label} en zona de precaución (${cautionOp.distCm?.toFixed(1)} cm)`,
    };
  }

  if (failsafeOp) {
    return {
      mode: "failsafe",
      targetSpeedRatio: 0.2,
      targetRpm: 320,
      toolActive: false,
      brakeEngaged: false,
      nearestOperator: failsafeOp,
      operators,
      reason: `Señal perdida de ${failsafeOp.label} · modo fail-safe`,
    };
  }

  return {
    mode: "normal",
    targetSpeedRatio: 1,
    targetRpm: 2400,
    toolActive: true,
    brakeEngaged: false,
    nearestOperator,
    operators,
    reason:
      nearestOperator && nearestOperator.distCm !== null
        ? `Perímetro despejado · más cercano a ${nearestOperator.distCm.toFixed(1)} cm`
        : "Perímetro despejado · producción nominal",
  };
}
