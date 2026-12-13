import { describe, expect, it } from "vitest";
import { flatOrientationToQuat, orientationToQuat, poseOf, rotate, type Vec3 } from "./orientation";

const SCREEN = { x: 0, y: 0, z: 1 };
const TOP = { x: 0, y: 1, z: 0 };

function expectVec(actual: Vec3, [x, y, z]: [number, number, number]) {
  expect(actual.x).toBeCloseTo(x, 9);
  expect(actual.y).toBeCloseTo(y, 9);
  expect(actual.z).toBeCloseTo(z, 9);
}

// Expected directions come from the W3C DeviceOrientation spec's axis definitions:
// world +X east, +Y up, -Z north; at alpha=beta=gamma=0 the phone lies flat, screen up, top north.
describe("orientationToQuat", () => {
  it("flat on a table: screen up, top edge pointing north", () => {
    const q = orientationToQuat(0, 0, 0);
    expectVec(rotate(q, SCREEN), [0, 1, 0]);
    expectVec(rotate(q, TOP), [0, 0, -1]);
    expect(poseOf(0, 0, 0)).toBe("face-up");
  });

  it("beta 90: standing upright, screen facing south (toward the viewer)", () => {
    const q = orientationToQuat(0, 90, 0);
    expectVec(rotate(q, SCREEN), [0, 0, 1]);
    expectVec(rotate(q, TOP), [0, 1, 0]);
    expect(poseOf(0, 90, 0)).toBe("upright");
  });

  it("beta 180: flipped face down", () => {
    expectVec(rotate(orientationToQuat(0, 180, 0), SCREEN), [0, -1, 0]);
    expect(poseOf(0, 180, 0)).toBe("face-down");
  });

  it("gamma 90: right edge down, screen facing east", () => {
    expectVec(rotate(orientationToQuat(0, 0, 90), SCREEN), [1, 0, 0]);
    expect(poseOf(0, 0, 90)).toBe("on-side");
  });

  it("alpha 90: flat, turned counter-clockwise so the top points west", () => {
    expectVec(rotate(orientationToQuat(90, 0, 0), TOP), [-1, 0, 0]);
  });
});

// The map's DeviceModel is built lying flat: screen +Y, top edge -Z.
describe("flatOrientationToQuat", () => {
  const FLAT_SCREEN = { x: 0, y: 1, z: 0 };
  const FLAT_TOP = { x: 0, y: 0, z: -1 };

  it("is the identity at rest", () => {
    expectVec(rotate(flatOrientationToQuat(0, 0, 0), FLAT_SCREEN), [0, 1, 0]);
    expectVec(rotate(flatOrientationToQuat(0, 0, 0), FLAT_TOP), [0, 0, -1]);
  });

  it("agrees with orientationToQuat on where the screen and top point", () => {
    for (const [a, b, g] of [
      [0, 90, 0],
      [30, -40, 20],
      [200, 170, -60],
    ]) {
      const upright = orientationToQuat(a, b, g);
      const flat = flatOrientationToQuat(a, b, g);
      const s1 = rotate(upright, SCREEN);
      const s2 = rotate(flat, FLAT_SCREEN);
      expectVec(s2, [s1.x, s1.y, s1.z]);
      const t1 = rotate(upright, TOP);
      const t2 = rotate(flat, FLAT_TOP);
      expectVec(t2, [t1.x, t1.y, t1.z]);
    }
  });
});
