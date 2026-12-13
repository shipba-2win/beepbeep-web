/**
 * Proximity physics + Minecraft-map rectangular viewport projection.
 *
 * Positions live in centimetre room coordinates relative to the local device ("self") at (0, 0),
 * optionally rotated by the phone's live compass heading so "up on screen" is where you're facing.
 */

export interface RadarNodeInput {
  id: string;
  label: string;
  /** World X in centimetres. */
  x: number;
  /** World Z in centimetres (north = -Z, south = +Z). */
  z: number;
  /** Hex color like "#c6f135". */
  color: string;
  isSelf?: boolean;
  state?: "connecting" | "ready" | "reconnecting" | "lost";
}

export interface PhysicsOrb {
  id: string;
  label: string;
  color: string;
  rgb: [number, number, number];
  isSelf: boolean;
  /** Current simulated screen-space position in CSS pixels. */
  sx: number;
  sy: number;
  /** Velocity in CSS px/s for liquid spring inertia & collision bounce. */
  vx: number;
  vy: number;
  /** Target screen-space position in CSS pixels. */
  tx: number;
  ty: number;
  /** Visual radius in CSS px. */
  radius: number;
  /** Distance to self in cm. */
  distCm: number;
  /** Whether the node lies inside the rectangular viewport (on-screen glass orb) or off-screen (Minecraft edge dot). */
  inViewport: boolean;
  /** Clamped edge position in CSS px when off-screen. */
  edgeX: number;
  edgeY: number;
  /** Direction angle in radians from screen center toward this off-screen peer. */
  edgeAngle: number;
  /** Normalized 0..1 proximity strength (1 = right on top of self). */
  proximity: number;
  /** State for status cues. */
  state: "connecting" | "ready" | "reconnecting" | "lost";
}

export function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const n = Number.parseInt(full, 16);
  if (Number.isNaN(n)) return [0.776, 0.945, 0.208]; // fallback --signal
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/**
 * Clamp a ray from center (cx, cy) through (px, py) onto an inset rectangular border,
 * exactly like off-map player pins on a Minecraft map.
 */
export function clampToViewportRect(
  px: number,
  py: number,
  width: number,
  height: number,
  insetX: number,
  insetYTop: number,
  insetYBottom: number,
): { inViewport: boolean; edgeX: number; edgeY: number; angle: number } {
  const cx = width * 0.5;
  const cy = height * 0.5;
  const dx = px - cx;
  const dy = py - cy;
  const angle = Math.atan2(dy, dx);

  const minX = insetX;
  const maxX = width - insetX;
  const minY = insetYTop;
  const maxY = height - insetYBottom;

  if (px >= minX && px <= maxX && py >= minY && py <= maxY) {
    return { inViewport: true, edgeX: px, edgeY: py, angle };
  }

  // Compute smallest positive t so (cx + t*dx, cy + t*dy) hits the rectangle border.
  let t = Number.POSITIVE_INFINITY;
  if (dx > 1e-4) t = Math.min(t, (maxX - cx) / dx);
  else if (dx < -1e-4) t = Math.min(t, (minX - cx) / dx);

  if (dy > 1e-4) t = Math.min(t, (maxY - cy) / dy);
  else if (dy < -1e-4) t = Math.min(t, (minY - cy) / dy);

  if (!Number.isFinite(t)) t = 0;

  return {
    inViewport: false,
    edgeX: cx + dx * t,
    edgeY: cy + dy * t,
    angle,
  };
}

/**
 * Project room coordinates (cm) into viewport pixel coordinates relative to `self`,
 * applying optional compass heading rotation (radians, clockwise).
 */
export function projectNodeToScreen(
  node: RadarNodeInput,
  selfPos: { x: number; z: number },
  headingRad: number,
  width: number,
  height: number,
  halfSpanCm: number,
): { tx: number; ty: number; distCm: number } {
  const relX = node.x - selfPos.x;
  const relZ = node.z - selfPos.z;
  const distCm = Math.hypot(relX, relZ);

  // Rotate world into device heading frame (so facing north = 0 keeps -Z at top of screen).
  const cos = Math.cos(headingRad);
  const sin = Math.sin(headingRad);
  const rotX = relX * cos + relZ * sin;
  const rotZ = -relX * sin + relZ * cos;

  const pxPerCm = Math.min(width, height) * 0.44 / Math.max(20, halfSpanCm);
  return {
    tx: width * 0.5 + rotX * pxPerCm,
    ty: height * 0.5 + rotZ * pxPerCm,
    distCm,
  };
}

/**
 * Step soft-body liquid-glass orb physics:
 * - Spring attraction toward real/target physical coordinates
 * - Elastic soft collision + subtle liquid surface-tension cohesion when orbs approach
 */
export function stepOrbPhysics(
  orbs: PhysicsOrb[],
  dt: number,
  draggedId: string | null,
  reducedMotion: boolean,
) {
  const safeDt = Math.min(0.04, Math.max(0.001, dt));
  const stiffness = reducedMotion ? 180 : 34;
  const damping = reducedMotion ? 26 : 9.2;

  for (const orb of orbs) {
    if (orb.id === draggedId) {
      orb.sx = orb.tx;
      orb.sy = orb.ty;
      orb.vx = 0;
      orb.vy = 0;
      continue;
    }
    const ax = (orb.tx - orb.sx) * stiffness - orb.vx * damping;
    const ay = (orb.ty - orb.sy) * stiffness - orb.vy * damping;
    orb.vx += ax * safeDt;
    orb.vy += ay * safeDt;
    orb.sx += orb.vx * safeDt;
    orb.sy += orb.vy * safeDt;
  }

  if (reducedMotion) return;

  // Pairwise liquid interaction: subtle surface tension pull in the merge zone, soft elastic push at very close overlap
  for (let i = 0; i < orbs.length; i++) {
    const a = orbs[i];
    if (!a.inViewport) continue;
    for (let j = i + 1; j < orbs.length; j++) {
      const b = orbs[j];
      if (!b.inViewport) continue;
      const dx = b.sx - a.sx;
      const dy = b.sy - a.sy;
      const dist = Math.hypot(dx, dy);
      const sumR = a.radius + b.radius;
      if (dist < 0.001 || dist > sumR * 1.45) continue;

      const nx = dx / dist;
      const ny = dy / dist;

      // Zone 1: approaching meniscus (sumR * 0.92 .. sumR * 1.42) -> gentle liquid attraction
      if (dist > sumR * 0.92) {
        const t = 1 - (dist - sumR * 0.92) / (sumR * 0.53);
        const pull = t * 140 * safeDt;
        if (a.id !== draggedId && !a.isSelf) {
          a.vx += nx * pull;
          a.vy += ny * pull;
        }
        if (b.id !== draggedId && !b.isSelf) {
          b.vx -= nx * pull;
          b.vy -= ny * pull;
        }
      } else if (dist > sumR * 0.32) {
        // Zone 2: colliding glass rim -> gentle squishy buoyancy so orbs feel physical before full coalescence
        const targetDist = Math.hypot(b.tx - a.tx, b.ty - a.ty);
        if (targetDist > sumR * 0.38) {
          const overlap = (sumR * 0.92 - dist) / sumR;
          const push = overlap * 180 * safeDt;
          if (a.id !== draggedId && !a.isSelf) {
            a.vx -= nx * push;
            a.vy -= ny * push;
          }
          if (b.id !== draggedId && !b.isSelf) {
            b.vx += nx * push;
            b.vy += ny * push;
          }
        }
      }
    }
  }
}
