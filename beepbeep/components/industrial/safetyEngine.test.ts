import { describe, expect, it } from "vitest";
import type { DeviceSnapshot, PairDistance } from "@/lib/types";
import type { Point } from "@/lib/solver/layout";
import { DEFAULT_THRESHOLDS, evaluateSafety } from "./safetyEngine";

const quat = [0, 0, 0, 1] as const;

function dev(id: string, label: string, overrides: Partial<DeviceSnapshot> = {}): DeviceSnapshot {
  return {
    id,
    label,
    state: "ready",
    kind: "iphone17",
    sizeMm: { w: 71.9, h: 150, d: 8.75 },
    orientation: quat,
    isHost: false,
    ...overrides,
  };
}

describe("evaluateSafety", () => {
  const anchor = dev("m0", "Celda CNC-01", { kind: "laptop", isHost: true });

  it("stays in normal production mode when all operators are outside the caution radius", () => {
    const op1 = dev("op1", "Op. Lucía");
    const op2 = dev("op2", "Op. Martín");
    const positions = new Map<string, Point>([
      ["m0", { x: 0, z: 0 }],
      ["op1", { x: 92, z: 10 }],
      ["op2", { x: -80, z: 45 }],
    ]);
    const distances: PairDistance[] = [
      { a: "m0", b: "op1", cm: 92.5, confidence: 0.95 },
      { a: "m0", b: "op2", cm: 91.8, confidence: 0.92 },
    ];

    const res = evaluateSafety({
      devices: [anchor, op1, op2],
      positions,
      distances,
      stale: new Set(),
      machineAnchorId: "m0",
    });

    expect(res.mode).toBe("normal");
    expect(res.targetSpeedRatio).toBe(1);
    expect(res.targetRpm).toBe(2400);
    expect(res.toolActive).toBe(true);
    expect(res.brakeEngaged).toBe(false);
    expect(res.operators).toHaveLength(2);
    expect(res.operators[0].zone).toBe("safe");
  });

  it("drops to collaborative caution mode when an operator enters the outer perimeter", () => {
    const op1 = dev("op1", "Op. Lucía");
    const positions = new Map<string, Point>([
      ["m0", { x: 0, z: 0 }],
      ["op1", { x: 52, z: 0 }],
    ]);
    const distances: PairDistance[] = [{ a: "m0", b: "op1", cm: 52, confidence: 0.9 }];

    const res = evaluateSafety({
      devices: [anchor, op1],
      positions,
      distances,
      stale: new Set(),
      machineAnchorId: "m0",
      thresholds: DEFAULT_THRESHOLDS,
    });

    expect(res.mode).toBe("caution");
    expect(res.targetSpeedRatio).toBe(0.25);
    expect(res.targetRpm).toBe(480);
    expect(res.toolActive).toBe(false);
    expect(res.brakeEngaged).toBe(false);
    expect(res.nearestOperator?.id).toBe("op1");
  });

  it("triggers immediate E-STOP when an operator crosses into the critical zone", () => {
    const op1 = dev("op1", "Op. Lucía");
    const op2 = dev("op2", "Op. Martín");
    const positions = new Map<string, Point>([
      ["m0", { x: 0, z: 0 }],
      ["op1", { x: 24, z: 4 }],
      ["op2", { x: 55, z: 0 }],
    ]);
    const distances: PairDistance[] = [
      { a: "m0", b: "op1", cm: 24.3, confidence: 0.95 },
      { a: "m0", b: "op2", cm: 55, confidence: 0.91 },
    ];

    const res = evaluateSafety({
      devices: [anchor, op1, op2],
      positions,
      distances,
      stale: new Set(),
      machineAnchorId: "m0",
    });

    expect(res.mode).toBe("estop");
    expect(res.targetSpeedRatio).toBe(0);
    expect(res.targetRpm).toBe(0);
    expect(res.toolActive).toBe(false);
    expect(res.brakeEngaged).toBe(true);
    expect(res.nearestOperator?.id).toBe("op1");
  });

  it("activates fail-safe slow mode if acoustic signal drops for a nearby operator", () => {
    const op1 = dev("op1", "Op. Lucía", { state: "reconnecting" });
    const positions = new Map<string, Point>([
      ["m0", { x: 0, z: 0 }],
      ["op1", { x: 64, z: 0 }],
    ]);
    const distances: PairDistance[] = [{ a: "m0", b: "op1", cm: null, confidence: 0 }];

    const res = evaluateSafety({
      devices: [anchor, op1],
      positions,
      distances,
      stale: new Set(["op1"]),
      machineAnchorId: "m0",
    });

    expect(res.mode).toBe("failsafe");
    expect(res.targetSpeedRatio).toBe(0.2);
    expect(res.toolActive).toBe(false);
    expect(res.operators[0].zone).toBe("lost");
  });
});
