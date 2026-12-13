import { describe, expect, it } from "vitest";
import { solveLayout, type Point } from "./layout";

const truth: Record<string, Point> = {
  a: { x: 0, z: 0 },
  b: { x: 40, z: 0 },
  c: { x: 15, z: 30 },
  d: { x: 60, z: 35 },
};
const real = (p: string, q: string) => Math.hypot(truth[p].x - truth[q].x, truth[p].z - truth[q].z);
const gap = (L: Map<string, Point>, p: string, q: string) =>
  Math.hypot(L.get(p)!.x - L.get(q)!.x, L.get(p)!.z - L.get(q)!.z);

describe("solveLayout", () => {
  it("recovers every pair distance when all are known", () => {
    const l = solveLayout(["a", "b", "c", "d"], real);
    expect(l.mode).toBe("mds");
    expect(l.unplaced).toEqual([]);
    for (const [p, q] of [["a", "b"], ["a", "c"], ["a", "d"], ["b", "c"], ["b", "d"], ["c", "d"]])
      expect(gap(l.positions, p, q)).toBeCloseTo(real(p, q), 1);
  });

  it("puts the first device at the origin and the second on +X", () => {
    const l = solveLayout(["a", "b", "c", "d"], real);
    expect(l.positions.get("a")!.x).toBeCloseTo(0, 6);
    expect(l.positions.get("a")!.z).toBeCloseTo(0, 6);
    expect(l.positions.get("b")!.z).toBeCloseTo(0, 6);
    expect(l.positions.get("b")!.x).toBeGreaterThan(0);
    expect(l.positions.get("c")!.z).toBeGreaterThan(0);
  });

  it("still places everyone when one pair is missing", () => {
    // a-d unknown: d keeps measured links to b and c, which fix it on the plane.
    const l = solveLayout(["a", "b", "c", "d"], (p, q) => ((p === "a" && q === "d") || (p === "d" && q === "a") ? null : real(p, q)));
    expect(l.unplaced).toEqual([]);
    expect(gap(l.positions, "a", "d")).toBeCloseTo(real("a", "d"), 0);
    expect(gap(l.positions, "c", "d")).toBeCloseTo(real("c", "d"), 1);
  });

  it("leaves a device with a single measurement unplaced", () => {
    const l = solveLayout(["a", "b", "c", "d"], (p, q) => {
      if (p === "d" || q === "d") return p === "a" || q === "a" ? real(p, q) : null;
      return real(p, q);
    });
    expect(l.unplaced).toEqual(["d"]);
    expect(l.positions.has("d")).toBe(false);
  });

  it("places two devices on a line", () => {
    const l = solveLayout(["a", "b"], real);
    expect(l.positions.get("b")).toEqual({ x: 40, z: 0 });
  });

  it("falls back to a row when nothing was measured", () => {
    const l = solveLayout(["a", "b", "c"], () => null);
    expect(l.mode).toBe("row");
    expect(l.positions.size).toBe(3);
    expect(l.positions.get("a")!.x).toBeLessThan(l.positions.get("c")!.x);
  });

  it("stays steady between frames when given the previous layout", () => {
    const first = solveLayout(["a", "b", "c", "d"], real);
    const noisy = (p: string, q: string) => real(p, q) + (p < q ? 0.4 : -0.4);
    const second = solveLayout(["a", "b", "c", "d"], noisy, first.positions);
    for (const id of ["a", "b", "c", "d"]) {
      const d = Math.hypot(first.positions.get(id)!.x - second.positions.get(id)!.x, first.positions.get(id)!.z - second.positions.get(id)!.z);
      expect(d).toBeLessThan(2);
    }
  });
});
