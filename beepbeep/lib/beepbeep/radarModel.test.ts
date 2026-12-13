import { describe, expect, test } from "vitest";
import { alignTo, positionsOf } from "./radarModel";

describe("alignTo", () => {
  test("undoes a mirror and rotation between rounds", () => {
    const prev = { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, c: { x: 40, y: 90 } };
    // Same triangle, mirrored over x and rotated 90 degrees.
    const next = { a: { x: 0, y: 0 }, b: { x: 0, y: 100 }, c: { x: -90, y: 40 } };
    const out = alignTo(next, prev);
    for (const id of ["a", "b", "c"] as const) {
      expect(out[id].x).toBeCloseTo(prev[id].x, 5);
      expect(out[id].y).toBeCloseTo(prev[id].y, 5);
    }
  });
});

describe("positionsOf", () => {
  test("two peers sit on the x axis when the server sends no layout", () => {
    const p = positionsOf(["a", "b"], null, [{ a: "a", b: "b", cm: 120 }]);
    expect(p.b).toEqual({ x: 120, y: 0 });
  });
  test("third peer is found by triangulation", () => {
    const p = positionsOf(["a", "b", "c"], null, [
      { a: "a", b: "b", cm: 100 },
      { a: "a", b: "c", cm: 50 },
      { a: "b", b: "c", cm: 50 },
    ]);
    expect(p.c.x).toBeCloseTo(50);
    expect(p.c.y).toBeCloseTo(0);
  });
});
