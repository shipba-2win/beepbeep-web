export interface Pt {
  x: number;
  y: number;
}
export type Positions = Record<string, Pt>;

interface Pair {
  a: string;
  b: string;
  cm: number;
}

/**
 * Server layouts live in a relative frame that can rotate or mirror between Rounds. Rotate/mirror
 * and shift `next` so it overlays `prev` as well as possible (no scaling), keeping bubbles stable.
 */
export function alignTo(next: Positions, prev: Positions): Positions {
  const ids = Object.keys(next).filter((id) => prev[id]);
  if (ids.length === 0) return next;
  const mean = (pts: Pt[]): Pt => ({
    x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
    y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
  });
  const cn = mean(ids.map((id) => next[id]));
  const cp = mean(ids.map((id) => prev[id]));
  let best: { err: number; map: (p: Pt) => Pt } | null = null;
  for (const flip of [1, -1]) {
    let sin = 0;
    let cos = 0;
    for (const id of ids) {
      const p = { x: next[id].x - cn.x, y: (next[id].y - cn.y) * flip };
      const q = { x: prev[id].x - cp.x, y: prev[id].y - cp.y };
      cos += p.x * q.x + p.y * q.y;
      sin += p.x * q.y - p.y * q.x;
    }
    // With a single shared point there is no rotation to find.
    const theta = ids.length < 2 ? 0 : Math.atan2(sin, cos);
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    const map = (pt: Pt): Pt => {
      const x = pt.x - cn.x;
      const y = (pt.y - cn.y) * flip;
      return { x: cp.x + x * c - y * s, y: cp.y + x * s + y * c };
    };
    const err = ids.reduce((sum, id) => {
      const m = map(next[id]);
      return sum + (m.x - prev[id].x) ** 2 + (m.y - prev[id].y) ** 2;
    }, 0);
    if (!best || err < best.err) best = { err, map };
  }
  const map = best!.map;
  return Object.fromEntries(Object.entries(next).map(([id, p]) => [id, map(p)]));
}

/** Positions from the server's layout (x, y in cm), or from the distances when it has none. */
export function positionsOf(
  order: string[],
  layout: { peerId: string; x: number; y: number }[] | null,
  distances: Pair[],
): Positions {
  if (layout && layout.length > 0) return Object.fromEntries(layout.map((p) => [p.peerId, { x: p.x, y: p.y }]));
  const dist = (a: string, b: string) =>
    distances.find((d) => (d.a === a && d.b === b) || (d.a === b && d.b === a))?.cm ?? null;
  const out: Positions = {};
  const placed: string[] = [];
  for (const id of order) {
    if (placed.length === 0) out[id] = { x: 0, y: 0 };
    else if (placed.length === 1) {
      const d = dist(placed[0], id);
      if (d === null) continue;
      out[id] = { x: Math.max(0, d), y: 0 };
    } else {
      const [p0, p1] = placed;
      const d0 = dist(p0, id);
      const d1 = dist(p1, id);
      if (d0 === null || d1 === null) continue;
      const base = out[p1].x - out[p0].x || 1;
      const x = (d0 ** 2 - d1 ** 2 + base ** 2) / (2 * base);
      out[id] = { x, y: Math.sqrt(Math.max(0, d0 ** 2 - x ** 2)) };
    }
    if (out[id]) placed.push(id);
  }
  return out;
}
