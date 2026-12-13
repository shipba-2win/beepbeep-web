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
