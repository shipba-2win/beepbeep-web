/**
 * Device orientation math, kept free of three.js and imports so `node --test` can run it.
 *
 * World frame (three.js): +X east, +Y up, -Z north.
 * Phone model frame: screen faces +Z, top edge at +Y, right edge at +X.
 */

export type Quat = { x: number; y: number; z: number; w: number };
export type Vec3 = { x: number; y: number; z: number };

const DEG = Math.PI / 180;

/**
 * Quaternion that rotates the phone model from its rest pose into the pose reported by a W3C
 * DeviceOrientationEvent (degrees). Same convention as three.js' former
 * DeviceOrientationControls: Euler(beta, alpha, -gamma, "YXZ") followed by -90° about X.
 * Screen rotation (portrait/landscape) is deliberately ignored: it doesn't move the device.
 */
export function orientationToQuat(alpha: number, beta: number, gamma: number): Quat {
  // Rest pose of DeviceOrientation is the phone flat on a table: rotate -90° about X.
  const h = Math.SQRT1_2;
  return multiply(flatOrientationToQuat(alpha, beta, gamma), { x: -h, y: 0, z: 0, w: h });
}

/**
 * Same rotation for a model built lying flat (the DeviceOrientation rest pose):
 * screen facing +Y, top edge toward -Z (north), right edge +X. Used by the map's DeviceModel.
 */
export function flatOrientationToQuat(alpha: number, beta: number, gamma: number): Quat {
  const x = beta * DEG;
  const y = alpha * DEG;
  const z = -gamma * DEG;
  const c1 = Math.cos(x / 2);
  const c2 = Math.cos(y / 2);
  const c3 = Math.cos(z / 2);
  const s1 = Math.sin(x / 2);
  const s2 = Math.sin(y / 2);
  const s3 = Math.sin(z / 2);
  // Euler YXZ -> quaternion
  return {
    x: s1 * c2 * c3 + c1 * s2 * s3,
    y: c1 * s2 * c3 - s1 * c2 * s3,
    z: c1 * c2 * s3 - s1 * s2 * c3,
    w: c1 * c2 * c3 + s1 * s2 * s3,
  };
}

export function multiply(a: Quat, b: Quat): Quat {
  return {
    x: a.x * b.w + a.w * b.x + a.y * b.z - a.z * b.y,
    y: a.y * b.w + a.w * b.y + a.z * b.x - a.x * b.z,
    z: a.z * b.w + a.w * b.z + a.x * b.y - a.y * b.x,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

export function rotate(q: Quat, v: Vec3): Vec3 {
  // v' = q * v * q^-1, expanded
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  return {
    x: v.x + q.w * tx + q.y * tz - q.z * ty,
    y: v.y + q.w * ty + q.z * tx - q.x * tz,
    z: v.z + q.w * tz + q.x * ty - q.y * tx,
  };
}

export type Pose = "face-up" | "face-down" | "upright" | "upside-down" | "on-side" | "tilted";

/** Coarse human-readable pose, from where the screen and the top edge point. */
export function poseOf(alpha: number, beta: number, gamma: number): Pose {
  const q = orientationToQuat(alpha, beta, gamma);
  const screen = rotate(q, { x: 0, y: 0, z: 1 });
  const top = rotate(q, { x: 0, y: 1, z: 0 });
  const right = rotate(q, { x: 1, y: 0, z: 0 });
  if (screen.y > 0.8) return "face-up";
  if (screen.y < -0.8) return "face-down";
  if (top.y > 0.8) return "upright";
  if (top.y < -0.8) return "upside-down";
  if (Math.abs(right.y) > 0.8) return "on-side";
  return "tilted";
}

export const POSE_LABEL: Record<Pose, string> = {
  "face-up": "Boca arriba",
  "face-down": "Boca abajo",
  upright: "De pie",
  "upside-down": "Invertido",
  "on-side": "De costado",
  tilted: "Inclinado",
};

export type Attitude = {
  /** Degrees the top edge points above the horizon (-90..90). */
  pitch: number;
  /** Degrees the right edge is lowered (-90..90): positive = rolled right. */
  roll: number;
  /** Compass-style heading of the top edge (or the camera, when standing), 0 = north/-Z, 90 = east/+X. */
  heading: number;
  pose: Pose;
};

const RAD = 180 / Math.PI;

/**
 * Pitch, roll, heading and pose of a device from its quaternion in the flat model frame
 * (screen +Y, top -Z, right +X): the frame the map's models and RangingSnapshot use.
 * One function for real phones and the simulator, so every view reads the same numbers.
 */
export function attitude(q: Quat): Attitude {
  const screen = rotate(q, { x: 0, y: 1, z: 0 });
  const top = rotate(q, { x: 0, y: 0, z: -1 });
  const right = rotate(q, { x: 1, y: 0, z: 0 });
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  // Standing up, the top edge points at the sky and has no heading: use where the camera looks.
  const dir = Math.abs(top.y) > 0.9 ? { x: -screen.x, z: -screen.z } : { x: top.x, z: top.z };
  let pose: Pose = "tilted";
  if (screen.y > 0.8) pose = "face-up";
  else if (screen.y < -0.8) pose = "face-down";
  else if (top.y > 0.8) pose = "upright";
  else if (top.y < -0.8) pose = "upside-down";
  else if (Math.abs(right.y) > 0.8) pose = "on-side";
  return {
    pitch: Math.asin(clamp(top.y)) * RAD,
    roll: Math.asin(clamp(-right.y)) * RAD,
    heading: (Math.atan2(dir.x, -dir.z) * RAD + 360) % 360,
    pose,
  };
}

/** [x, y, z, w] tuple, as RangingSnapshot carries it, to a Quat. */
export const quatOf = ([x, y, z, w]: readonly [number, number, number, number]): Quat => ({ x, y, z, w });

export interface StabilizeOptions {
  /** Changes smaller than this many degrees are sensor noise and are ignored. */
  deadbandDeg: number;
  /** Fraction of the way to move toward a real change per sample, for small changes (0..1). */
  smoothing: number;
}

export const DEFAULT_STABILIZE: StabilizeOptions = { deadbandDeg: 2, smoothing: 0.3 };

/**
 * Filters sensor noise out of a stream of orientations: changes under the deadband are ignored,
 * small real changes are eased in, and large turns (a flip, a quick rotation) follow almost
 * at once so the model never lags a deliberate move.
 */
export function stabilize(prev: Quat | null, next: Quat, opts: StabilizeOptions = DEFAULT_STABILIZE): Quat {
  if (!prev) return normalize(next);
  let dot = prev.x * next.x + prev.y * next.y + prev.z * next.z + prev.w * next.w;
  // q and -q are the same rotation: interpolate along the short way.
  const n = dot < 0 ? { x: -next.x, y: -next.y, z: -next.z, w: -next.w } : next;
  dot = Math.abs(dot);
  const angle = 2 * Math.acos(Math.min(1, dot)) * RAD;
  if (angle < opts.deadbandDeg) return prev;
  const t = Math.min(1, opts.smoothing + angle / 45);
  return normalize({
    x: prev.x + (n.x - prev.x) * t,
    y: prev.y + (n.y - prev.y) * t,
    z: prev.z + (n.z - prev.z) * t,
    w: prev.w + (n.w - prev.w) * t,
  });
}

function normalize(q: Quat): Quat {
  const l = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  return { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l };
}

/** Angle between two orientations, in degrees. */
export function angleBetween(a: Quat, b: Quat): number {
  const dot = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w);
  return 2 * Math.acos(Math.min(1, dot)) * RAD;
}
