"use client";

import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import type { Mesh, MeshBasicMaterial } from "three";
import { useRulers } from "@/lib/rulers";
import { useMap } from "@/lib/store";
import { colors } from "@/lib/theme";
import type { Point } from "@/lib/solver/layout";
import type { RangingSource } from "@/lib/types";

/** Anchor-aligned distance rulers so the machine stays pinned at (0, 0) while preserving all pairwise geometry. */
export function IndustrialDistanceRulers({ anchorOffset }: { anchorOffset: Point }) {
  const rulers = useRulers();
  const ox = anchorOffset.x / 100;
  const oz = anchorOffset.z / 100;

  return (
    <>
      {rulers.map((r) => (
        <Line
          key={r.key}
          points={[
            [r.a[0] - ox, 0.005, r.a[2] - oz],
            [r.b[0] - ox, 0.005, r.b[2] - oz],
          ]}
          color={r.missing ? colors.lost : r.related ? colors.signal : colors.textFaint}
          lineWidth={r.related ? 1.6 : 1}
          dashed={r.missing}
          dashSize={0.014}
          gapSize={0.014}
          transparent
          opacity={r.missing ? 0.42 : r.related ? 0.92 : 0.24}
          toneMapped={false}
        />
      ))}
    </>
  );
}

interface Ring {
  key: number;
  x: number;
  z: number;
  born: number;
  color: string;
}

const LIFE = 1.65;
const REACH = 0.95;

/** Expanding acoustic chirp rings radiating from both the machine beacon and operator phones. */
export function IndustrialChirpRings({
  source,
  enabled,
  anchorOffset,
  machineAnchorId,
}: {
  source: Pick<RangingSource, "subscribeChirps"> | null;
  enabled: boolean;
  anchorOffset: Point;
  machineAnchorId: string | null;
}) {
  const [rings, setRings] = useState<Ring[]>([]);
  const counter = useRef(0);
  const offsetRef = useRef(anchorOffset);

  useEffect(() => {
    offsetRef.current = anchorOffset;
  }, [anchorOffset]);

  useEffect(() => {
    if (!source || !enabled) return;
    return source.subscribeChirps((id) => {
      const p = useMap.getState().positions.get(id);
      if (!p) return;
      const born = performance.now() / 1000;
      const off = offsetRef.current;
      const isMachine = id === machineAnchorId;
      const ring: Ring = {
        key: counter.current++,
        x: (p.x - off.x) / 100,
        z: (p.z - off.z) / 100,
        born,
        color: isMachine ? colors.signal : "#93c5fd",
      };
      setRings((prev) => [...prev.filter((e) => born - e.born < LIFE), ring]);
    });
  }, [source, enabled, machineAnchorId]);

  return (
    <>
      {rings.map((r) => (
        <ChirpRingMesh key={r.key} ring={r} />
      ))}
    </>
  );
}

function ChirpRingMesh({ ring }: { ring: Ring }) {
  const mesh = useRef<Mesh>(null);
  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const t = Math.min((performance.now() / 1000 - ring.born) / LIFE, 1);
    const eased = 1 - Math.pow(1 - t, 3);
    m.scale.setScalar(Math.max(eased * REACH, 0.001));
    (m.material as MeshBasicMaterial).opacity = (1 - t) * (1 - t) * 0.28;
  });

  return (
    <mesh ref={mesh} position={[ring.x, 0.004, ring.z]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.992, 1, 128]} />
      <meshBasicMaterial color={ring.color} transparent opacity={0.28} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}
