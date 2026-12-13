import { describe, expect, it } from "vitest";
import { orientationToQuat, poseOf, rotate, type Vec3 } from "./orientation";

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
