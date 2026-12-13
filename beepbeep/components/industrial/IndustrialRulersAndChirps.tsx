"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
} from "three";
import { useMap } from "@/lib/store";
import { colors } from "@/lib/theme";
import type { RangingSource } from "@/lib/types";

const MAX_RULER_SEGMENTS = 64;
const C_SIGNAL = new Color(colors.signal);
const C_LOST = new Color(colors.lost);
const C_FAINT = new Color("#475569");

/**
 * Single-draw-call pooled THREE.LineSegments for all acoustic pairwise distance rulers.
 * Updates directly in useFrame from useMap.getState() -> zero React re-renders & zero buffer reallocations.
 */
export const IndustrialDistanceRulers = memo(function IndustrialDistanceRulers({
  machineAnchorId,
}: {
  machineAnchorId: string | null;
}) {
  const segsRef = useRef<LineSegments>(null);
  const lineSegments = useMemo(() => {
    const pos = new Float32Array(MAX_RULER_SEGMENTS * 2 * 3);
    const col = new Float32Array(MAX_RULER_SEGMENTS * 2 * 3);
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(pos, 3));
    geo.setAttribute("color", new BufferAttribute(col, 3));
    geo.setDrawRange(0, 0);
    const mat = new LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      toneMapped: false,
      depthWrite: false,
    });
    const segs = new LineSegments(geo, mat);
    segs.frustumCulled = false;
    return segs;
  }, []);

  useFrame(() => {
    const segs = segsRef.current;
    if (!segs) return;
    const { snapshot, positions: mapPos, stale, unplaced, selectedId } = useMap.getState();
    const anchor = machineAnchorId ? mapPos.get(machineAnchorId) ?? { x: 0, z: 0 } : { x: 0, z: 0 };
    const ox = anchor.x / 100;
    const oz = anchor.z / 100;

    const geo = segs.geometry;
    const posAttr = geo.attributes.position as BufferAttribute;
    const colAttr = geo.attributes.color as BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const colArr = colAttr.array as Float32Array;

    let count = 0;
    for (const d of snapshot.distances) {
      if (count >= MAX_RULER_SEGMENTS) break;
      const pa = mapPos.get(d.a);
      const pb = mapPos.get(d.b);
      if (!pa || !pb || unplaced.includes(d.a) || unplaced.includes(d.b)) continue;

      const missing = d.cm === null || stale.has(d.a) || stale.has(d.b);
      const related = selectedId === d.a || selectedId === d.b;
      const c = missing ? C_LOST : related ? C_SIGNAL : C_FAINT;

      const base = count * 6;
      posArr[base] = pa.x / 100 - ox;
      posArr[base + 1] = 0.005;
      posArr[base + 2] = pa.z / 100 - oz;
      posArr[base + 3] = pb.x / 100 - ox;
      posArr[base + 4] = 0.005;
      posArr[base + 5] = pb.z / 100 - oz;

      colArr[base] = c.r;
      colArr[base + 1] = c.g;
      colArr[base + 2] = c.b;
      colArr[base + 3] = c.r;
      colArr[base + 4] = c.g;
      colArr[base + 5] = c.b;
      count++;
    }

    geo.setDrawRange(0, count * 2);
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  });

  return <primitive ref={segsRef} object={lineSegments} />;
});

interface PooledRing {
  active: boolean;
  x: number;
  z: number;
  born: number;
  isMachine: boolean;
}

const POOL_SIZE = 8;
const LIFE = 1.65;
const REACH = 0.95;

/**
 * Fixed object-pool of 8 floor chirp rings driven purely in useFrame:
 * zero React state updates or mount/unmount churn during continuous chirp rounds.
 */
export const IndustrialChirpRings = memo(function IndustrialChirpRings({
  source,
  enabled,
  machineAnchorId,
}: {
  source: Pick<RangingSource, "subscribeChirps"> | null;
  enabled: boolean;
  machineAnchorId: string | null;
}) {
  const poolRef = useRef<PooledRing[]>(
    Array.from({ length: POOL_SIZE }, () => ({ active: false, x: 0, z: 0, born: 0, isMachine: false })),
  );
  const nextSlotRef = useRef(0);
  const meshRefs = useRef<(Mesh | null)[]>([]);

  const sharedGeo = useMemo(() => new RingGeometry(0.992, 1, 64), []);
  const materials = useMemo(
    () =>
      Array.from(
        { length: POOL_SIZE },
        () =>
          new MeshBasicMaterial({
            color: colors.signal,
            transparent: true,
            opacity: 0,
            depthWrite: false,
            toneMapped: false,
          }),
      ),
    [],
  );

  useEffect(() => {
    if (!source || !enabled) return;
    return source.subscribeChirps((id) => {
      const { positions } = useMap.getState();
      const p = positions.get(id);
      if (!p) return;
      const anchor = machineAnchorId ? positions.get(machineAnchorId) ?? { x: 0, z: 0 } : { x: 0, z: 0 };
      const slot = nextSlotRef.current % POOL_SIZE;
      nextSlotRef.current = (slot + 1) % POOL_SIZE;
      const entry = poolRef.current[slot];
      entry.active = true;
      entry.x = (p.x - anchor.x) / 100;
      entry.z = (p.z - anchor.z) / 100;
      entry.born = performance.now() / 1000;
      entry.isMachine = id === machineAnchorId;
    });
  }, [source, enabled, machineAnchorId]);

  useFrame(() => {
    const now = performance.now() / 1000;
    const pool = poolRef.current;
    for (let i = 0; i < POOL_SIZE; i++) {
      const m = meshRefs.current[i];
      if (!m) continue;
      const r = pool[i];
      if (!r.active) {
        m.visible = false;
        continue;
      }
      const t = (now - r.born) / LIFE;
      if (t >= 1) {
        r.active = false;
        m.visible = false;
        continue;
      }
      m.visible = true;
      const eased = 1 - Math.pow(1 - t, 3);
      m.position.set(r.x, 0.004, r.z);
      m.scale.setScalar(Math.max(eased * REACH, 0.001));
      const mat = m.material as MeshBasicMaterial;
      mat.color.set(r.isMachine ? colors.signal : "#93c5fd");
      mat.opacity = (1 - t) * (1 - t) * 0.28;
    }
  });

  return (
    <>
      {materials.map((mat, i) => (
        <mesh
          key={i}
          ref={(el) => {
            meshRefs.current[i] = el;
          }}
          geometry={sharedGeo}
          material={mat}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={false}
        />
      ))}
    </>
  );
});
