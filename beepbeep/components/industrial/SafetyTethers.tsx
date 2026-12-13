"use client";

import { memo, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BufferAttribute, BufferGeometry, Color, LineBasicMaterial, LineSegments } from "three";
import { useMap } from "@/lib/store";
import { colors } from "@/lib/theme";
import type { SafetyThresholds } from "./safetyEngine";

const MAX_TETHERS = 24;
const C_CRIT = new Color(colors.lost);
const C_WARN = new Color(colors.connecting);

/**
 * Single-draw-call pooled LineSegments connecting the machine acoustic beacon at (0, 0)
 * to every operator inside Caution, Critical, or Lost-signal zones.
 * Updated purely in useFrame -> zero React re-renders & zero geometry reallocations.
 */
export const SafetyTethers = memo(function SafetyTethers({
  machineAnchorId,
  stopRadiusCm,
  cautionRadiusCm,
}: {
  machineAnchorId: string | null;
  stopRadiusCm: SafetyThresholds["stopRadiusCm"];
  cautionRadiusCm: SafetyThresholds["cautionRadiusCm"];
}) {
  const segsRef = useRef<LineSegments>(null);
  const lineSegments = useMemo(() => {
    const pos = new Float32Array(MAX_TETHERS * 2 * 3);
    const col = new Float32Array(MAX_TETHERS * 2 * 3);
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(pos, 3));
    geo.setAttribute("color", new BufferAttribute(col, 3));
    geo.setDrawRange(0, 0);
    const mat = new LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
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
    const { snapshot, positions: mapPos, stale } = useMap.getState();
    const anchor = machineAnchorId ? mapPos.get(machineAnchorId) ?? { x: 0, z: 0 } : { x: 0, z: 0 };

    const geo = segs.geometry;
    const posAttr = geo.attributes.position as BufferAttribute;
    const colAttr = geo.attributes.color as BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const colArr = colAttr.array as Float32Array;

    let count = 0;
    for (const d of snapshot.devices) {
      if (count >= MAX_TETHERS) break;
      if (d.id === machineAnchorId || d.isHost) continue;
      const p = mapPos.get(d.id);
      if (!p) continue;

      const dx = p.x - anchor.x;
      const dz = p.z - anchor.z;
      const distCm = Math.hypot(dx, dz);
      const isLost = stale.has(d.id) || d.state !== "ready";
      if (!isLost && distCm > cautionRadiusCm) continue;

      const c = !isLost && distCm <= stopRadiusCm ? C_CRIT : C_WARN;
      const base = count * 6;
      posArr[base] = 0;
      posArr[base + 1] = 0.032;
      posArr[base + 2] = 0.16;
      posArr[base + 3] = dx / 100;
      posArr[base + 4] = 0.016;
      posArr[base + 5] = dz / 100;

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
