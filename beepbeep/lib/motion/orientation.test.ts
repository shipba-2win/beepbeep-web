import assert from "node:assert/strict";
import { test } from "node:test";
import { orientationToQuat, poseOf, rotate } from "./orientation.ts";

const SCREEN = { x: 0, y: 0, z: 1 };
const TOP = { x: 0, y: 1, z: 0 };

function assertVec(actual: { x: number; y: number; z: number }, expected: [number, number, number]) {
  const [x, y, z] = expected;
  for (const [a, e] of [
    [actual.x, x],
    [actual.y, y],
    [actual.z, z],
  ]) {
    assert.ok(Math.abs((a as number) - (e as number)) < 1e-9, `${JSON.stringify(actual)} != ${expected}`);
  }
}

// Expected directions come from the W3C DeviceOrientation spec's axis definitions:
// world +X east, +Y up, -Z north; at alpha=beta=gamma=0 the phone lies flat, screen up, top north.

test("flat on a table: screen up, top edge pointing north", () => {
  const q = orientationToQuat(0, 0, 0);
  assertVec(rotate(q, SCREEN), [0, 1, 0]);
  assertVec(rotate(q, TOP), [0, 0, -1]);
  assert.equal(poseOf(0, 0, 0), "face-up");
});

test("beta 90: standing upright, screen facing south (toward the viewer)", () => {
  const q = orientationToQuat(0, 90, 0);
  assertVec(rotate(q, SCREEN), [0, 0, 1]);
  assertVec(rotate(q, TOP), [0, 1, 0]);
  assert.equal(poseOf(0, 90, 0), "upright");
});

test("beta 180: flipped face down", () => {
  assertVec(rotate(orientationToQuat(0, 180, 0), SCREEN), [0, -1, 0]);
  assert.equal(poseOf(0, 180, 0), "face-down");
});

test("gamma 90: right edge down, screen facing east", () => {
  assertVec(rotate(orientationToQuat(0, 0, 90), SCREEN), [1, 0, 0]);
  assert.equal(poseOf(0, 0, 90), "on-side");
});

test("alpha 90: flat, turned counter-clockwise so the top points west", () => {
  assertVec(rotate(orientationToQuat(90, 0, 0), TOP), [-1, 0, 0]);
});
