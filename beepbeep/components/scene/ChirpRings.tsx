"use client";

import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import type { Mesh, MeshBasicMaterial } from "three";
import { useMap } from "@/lib/store";
import { colors } from "@/lib/theme";
import type { RangingSource } from "@/lib/types";

interface Ring {
  key: number;
  x: number;
  z: number;
  born: number;
}

const LIFE = 1.6;
const REACH = 0.9;

/** The one decorative motion: a thin ring leaves a device when it chirps. */
export function ChirpRings({ source, enabled }: { source: Pick<RangingSource, "subscribeChirps"> | null; enabled: boolean }) {
  const [rings, setRings] = useState<Ring[]>([]);
  const counter = useRef(0);

  useEffect(() => {
    if (!source || !enabled) return;
    return source.subscribeChirps((id) => {
      const p = useMap.getState().positions.get(id);
      if (!p) return;
      const born = performance.now() / 1000;
      const ring = { key: counter.current++, x: p.x / 100, z: p.z / 100, born };
      setRings((r) => [...r.filter((e) => born - e.born < LIFE), ring]);
    });
  }, [source, enabled]);

  return (
    <>
      {rings.map((r) => (
        <RingMesh key={r.key} ring={r} />
      ))}
    </>
  );
}

function RingMesh({ ring }: { ring: Ring }) {
  const mesh = useRef<Mesh>(null);
  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const t = Math.min((performance.now() / 1000 - ring.born) / LIFE, 1);
    const eased = 1 - Math.pow(1 - t, 3);
    m.scale.setScalar(Math.max(eased * REACH, 0.001));
    (m.material as MeshBasicMaterial).opacity = (1 - t) * (1 - t) * 0.22;
  });
  return (
    <mesh ref={mesh} position={[ring.x, 0.003, ring.z]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.993, 1, 128]} />
      <meshBasicMaterial color={colors.signal} transparent opacity={0.28} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}
