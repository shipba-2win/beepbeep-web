/**
 * Places devices on the floor from pairwise distances.
 *
 * Classical MDS on a geodesic-filled matrix gives the starting shape, then
 * weighted SMACOF refines it using only the pairs that were really measured.
 * Missing pairs carry zero weight, so they never pull on the result.
 * Devices that are under-determined (fewer than two measured neighbours once
 * three or more are in play) are reported as unplaced instead of guessed.
 */

export interface Point {
  x: number;
  z: number;
}

export type DistanceFn = (a: string, b: string) => number | null;

export interface Layout {
  positions: Map<string, Point>;
  unplaced: string[];
  /** "mds": solved from distances. "row": no usable pair, laid out side by side. */
  mode: "mds" | "row";
  /** Root-mean-square gap between solved and measured distances, in input units. */
  stress: number;
}

const ROW_SPACING = 30;

export function solveLayout(ids: string[], dist: DistanceFn, prev?: Map<string, Point>): Layout {
  const known = (a: string, b: string): number | null => {
    const d = dist(a, b) ?? dist(b, a);
    return d !== null && Number.isFinite(d) && d > 0 ? d : null;
  };

  const anyPair = ids.some((a, i) => ids.slice(i + 1).some((b) => known(a, b) !== null));
  if (!anyPair) return rowLayout(ids);

  const active = largestCore(ids, known);
  const unplaced = ids.filter((id) => !active.includes(id));
  const n = active.length;

  if (n === 1) {
    return { positions: new Map([[active[0], { x: 0, z: 0 }]]), unplaced, mode: "mds", stress: 0 };
  }
  if (n === 2) {
    const d = known(active[0], active[1]) ?? 0;
    return {
      positions: new Map([
        [active[0], { x: 0, z: 0 }],
        [active[1], { x: d, z: 0 }],
      ]),
      unplaced,
      mode: "mds",
      stress: 0,
    };
  }

  const D = filledMatrix(active, known);
  const W = active.map((a) => active.map((b) => (a !== b && known(a, b) !== null ? 1 : 0)));

  let X = prev && active.every((id) => prev.has(id)) ? active.map((id) => ({ ...prev.get(id)! })) : classicalMDS(D);
  X = smacof(X, D, W);

  const aligned = prev ? alignTo(X, active, prev) : canonical(X);
  const positions = new Map(active.map((id, i) => [id, aligned[i]]));
  return { positions, unplaced, mode: "mds", stress: rmsStress(aligned, D, W) };
}

function rowLayout(ids: string[]): Layout {
  const positions = new Map<string, Point>();
  const half = ((ids.length - 1) * ROW_SPACING) / 2;
  ids.forEach((id, i) => positions.set(id, { x: i * ROW_SPACING - half, z: 0 }));
  return { positions, unplaced: [], mode: "row", stress: 0 };
}

/** Largest connected component, then repeatedly drop nodes with fewer than two neighbours. */
function largestCore(ids: string[], known: DistanceFn): string[] {
  const adj = new Map(ids.map((a) => [a, ids.filter((b) => b !== a && known(a, b) !== null)]));
  const seen = new Set<string>();
  let best: string[] = [];
  for (const start of ids) {
    if (seen.has(start)) continue;
    const comp: string[] = [];
    const stack = [start];
    seen.add(start);
    while (stack.length) {
      const cur = stack.pop()!;
      comp.push(cur);
      for (const nb of adj.get(cur)!) {
        if (seen.has(nb)) continue;
        seen.add(nb);
        stack.push(nb);
      }
    }
    if (comp.length > best.length) best = comp;
  }
  if (best.length <= 2) return ids.filter((id) => best.includes(id));

  let core = best;
  for (;;) {
    const next = core.filter((a) => core.filter((b) => b !== a && known(a, b) !== null).length >= 2);
    if (next.length === core.length) break;
    core = next;
    if (core.length <= 2) break;
  }
  return ids.filter((id) => core.includes(id));
}

/** Missing pairs get the shortest-path distance through measured pairs. */
function filledMatrix(ids: string[], known: DistanceFn): number[][] {
  const n = ids.length;
  const D = ids.map((a, i) => ids.map((b, j) => (i === j ? 0 : (known(a, b) ?? Infinity))));
  for (let k = 0; k < n; k++)
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) if (D[i][k] + D[k][j] < D[i][j]) D[i][j] = D[i][k] + D[k][j];
  return D;
}

function classicalMDS(D: number[][]): Point[] {
  const n = D.length;
  const sq = D.map((r) => r.map((v) => v * v));
  const rowMean = sq.map((r) => r.reduce((s, v) => s + v, 0) / n);
  const total = rowMean.reduce((s, v) => s + v, 0) / n;
  const B = sq.map((r, i) => r.map((v, j) => -0.5 * (v - rowMean[i] - rowMean[j] + total)));

  const vecs: number[][] = [];
  const vals: number[] = [];
  const M = B.map((r) => r.slice());
  for (let c = 0; c < 2; c++) {
    let v = Array.from({ length: n }, (_, i) => Math.sin(i * 1.7 + c + 1) + 0.1);
    let lambda = 0;
    for (let it = 0; it < 300; it++) {
      const w = M.map((r) => r.reduce((s, m, j) => s + m * v[j], 0));
      const norm = Math.hypot(...w);
      if (norm < 1e-12) break;
      v = w.map((x) => x / norm);
      lambda = norm;
    }
    vecs.push(v);
    vals.push(lambda);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) M[i][j] -= lambda * v[i] * v[j];
  }
  return Array.from({ length: n }, (_, i) => ({
    x: vecs[0][i] * Math.sqrt(Math.max(vals[0], 0)),
    z: vecs[1][i] * Math.sqrt(Math.max(vals[1], 0)),
  }));
}

/** Weighted SMACOF with the Guttman transform. */
function smacof(start: Point[], D: number[][], W: number[][]): Point[] {
  const n = start.length;
  const V = W.map((r, i) => r.map((w, j) => (i === j ? 0 : -w)));
  for (let i = 0; i < n; i++) V[i][i] = W[i].reduce((s, w, j) => (j === i ? s : s + w), 0);
  const Vp = pseudoInverse(V);

  let X = start.map((p) => ({ ...p }));
  let last = Infinity;
  for (let it = 0; it < 300; it++) {
    const B = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (i === j || W[i][j] === 0) continue;
        const d = Math.hypot(X[i].x - X[j].x, X[i].z - X[j].z);
        B[i][j] = d > 1e-9 ? -(W[i][j] * D[i][j]) / d : 0;
      }
      B[i][i] = -B[i].reduce((s, v, j) => (j === i ? s : s + v), 0);
    }
    const BX = B.map((r) => ({
      x: r.reduce((s, b, j) => s + b * X[j].x, 0),
      z: r.reduce((s, b, j) => s + b * X[j].z, 0),
    }));
    X = Vp.map((r) => ({
      x: r.reduce((s, v, j) => s + v * BX[j].x, 0),
      z: r.reduce((s, v, j) => s + v * BX[j].z, 0),
    }));
    const s = rmsStress(X, D, W);
    if (Math.abs(last - s) < 1e-7) break;
    last = s;
  }
  return X;
}

function rmsStress(X: Point[], D: number[][], W: number[][]): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < X.length; i++)
    for (let j = i + 1; j < X.length; j++) {
      if (W[i][j] === 0) continue;
      const e = Math.hypot(X[i].x - X[j].x, X[i].z - X[j].z) - D[i][j];
      sum += e * e;
      count++;
    }
  return count ? Math.sqrt(sum / count) : 0;
}

/** Moore-Penrose inverse of a Laplacian-like matrix via the all-ones trick. */
function pseudoInverse(V: number[][]): number[][] {
  const n = V.length;
  const A = V.map((r) => r.map((v) => v + 1 / n));
  const inv = invert(A);
  return inv.map((r) => r.map((v) => v - 1 / n));
}

function invert(M: number[][]): number[][] {
  const n = M.length;
  const A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    const piv = A[c][c] || 1e-12;
    for (let j = 0; j < 2 * n; j++) A[c][j] /= piv;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = A[r][c];
      if (f) for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[c][j];
    }
  }
  return A.map((r) => r.slice(n));
}

/** First device at the origin, second on +X, third on the +Z side. */
function canonical(X: Point[]): Point[] {
  const o = X[0];
  const T = X.map((p) => ({ x: p.x - o.x, z: p.z - o.z }));
  const ang = Math.atan2(T[1].z, T[1].x);
  const c = Math.cos(-ang);
  const s = Math.sin(-ang);
  const R = T.map((p) => ({ x: p.x * c - p.z * s, z: p.x * s + p.z * c }));
  const side = R.slice(2).find((p) => Math.abs(p.z) > 1e-6);
  return side && side.z < 0 ? R.map((p) => ({ x: p.x, z: -p.z })) : R;
}

/** Rotate, optionally mirror, and translate X onto the previous layout so the map stays steady. */
function alignTo(X: Point[], ids: string[], prev: Map<string, Point>): Point[] {
  const idx = ids.map((id, i) => ({ i, q: prev.get(id) })).filter((e): e is { i: number; q: Point } => !!e.q);
  if (idx.length < 2) return canonical(X);
  const n = idx.length;
  const cx = idx.reduce((s, e) => s + X[e.i].x, 0) / n;
  const cz = idx.reduce((s, e) => s + X[e.i].z, 0) / n;
  const qx = idx.reduce((s, e) => s + e.q.x, 0) / n;
  const qz = idx.reduce((s, e) => s + e.q.z, 0) / n;

  const attempt = (mirror: boolean) => {
    const f = mirror ? -1 : 1;
    let num = 0;
    let den = 0;
    for (const e of idx) {
      const ax = X[e.i].x - cx;
      const az = f * (X[e.i].z - cz);
      const bx = e.q.x - qx;
      const bz = e.q.z - qz;
      num += ax * bz - az * bx;
      den += ax * bx + az * bz;
    }
    const th = Math.atan2(num, den);
    const c = Math.cos(th);
    const s = Math.sin(th);
    const out = X.map((p) => {
      const ax = p.x - cx;
      const az = f * (p.z - cz);
      return { x: ax * c - az * s + qx, z: ax * s + az * c + qz };
    });
    const err = idx.reduce((sum, e) => sum + (out[e.i].x - e.q.x) ** 2 + (out[e.i].z - e.q.z) ** 2, 0);
    return { out, err };
  };
  const a = attempt(false);
  const b = attempt(true);
  return a.err <= b.err ? a.out : b.out;
}
