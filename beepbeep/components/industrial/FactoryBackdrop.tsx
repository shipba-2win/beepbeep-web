"use client";

import { memo, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BoxGeometry,
  CylinderGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
} from "three";
import { colors } from "@/lib/theme";
import type { SafetyMode } from "./safetyEngine";

const SAFETY_LED: Record<SafetyMode, string> = {
  normal: colors.signal,
  caution: colors.connecting,
  failsafe: colors.connecting,
  estop: colors.lost,
};

interface BoxInstance {
  pos: [number, number, number];
  scale: [number, number, number];
}

interface CylInstance {
  pos: [number, number, number];
  scale: [number, number, number];
  rot?: [number, number, number];
}

/**
 * Surrounding 3D manufacturing hall ("fondo industrial") built with InstancedMesh + shared materials
 * to stay under ~12 draw calls total while preserving columns, trusses, LED high-bays, corrugated
 * rear steel wall, guard rails, bollards, PLC cabinet, and pallet racking.
 */
export const FactoryBackdrop = memo(function FactoryBackdrop({
  safetyMode,
}: {
  safetyMode: SafetyMode;
}) {
  const ledColor = SAFETY_LED[safetyMode];

  const assets = useMemo(() => {
    const unitBox = new BoxGeometry(1, 1, 1);
    const unitCyl = new CylinderGeometry(0.5, 0.5, 1, 12);
    const steelDark = new MeshStandardMaterial({ color: "#19202b", metalness: 0.72, roughness: 0.48 });
    const steelPanel = new MeshStandardMaterial({ color: "#121720", metalness: 0.55, roughness: 0.7 });
    const concrete = new MeshStandardMaterial({ color: "#212733", metalness: 0.1, roughness: 0.86 });
    const safetyYellow = new MeshStandardMaterial({ color: "#d19816", metalness: 0.3, roughness: 0.46 });
    const rackOrange = new MeshStandardMaterial({ color: "#b45309", metalness: 0.42, roughness: 0.52 });
    const ledStrip = new MeshBasicMaterial({ color: "#d8e6f8", toneMapped: false });

    const darkBoxes: BoxInstance[] = [];
    const panelBoxes: BoxInstance[] = [];
    const concreteBoxes: BoxInstance[] = [];
    const yellowBoxes: BoxInstance[] = [];
    const orangeBoxes: BoxInstance[] = [];
    const ledBoxes: BoxInstance[] = [];
    const yellowCyls: CylInstance[] = [];
    const darkCyls: CylInstance[] = [];

    // 1. Structural Steel I-Beam Columns (6)
    for (const x of [-2.25, 2.25]) {
      for (const z of [-1.85, -0.45, 0.95]) {
        concreteBoxes.push({ pos: [x, 0.045, z], scale: [0.24, 0.09, 0.24] });
        yellowBoxes.push({ pos: [x, 0.16, z], scale: [0.17, 0.15, 0.17] });
        darkBoxes.push({ pos: [x, 0.98, z], scale: [0.13, 1.65, 0.025] });
        darkBoxes.push({ pos: [x, 0.98, z - 0.055], scale: [0.13, 1.65, 0.02] });
        darkBoxes.push({ pos: [x, 0.98, z + 0.055], scale: [0.13, 1.65, 0.02] });
      }
    }

    // 2. Overhead Gantry Trusses + High-Bay LED Luminaires
    for (const z of [-1.85, -0.45, 0.95]) {
      darkBoxes.push({ pos: [0, 1.72, z], scale: [4.7, 0.08, 0.08] });
      for (const lx of [-1.1, 0, 1.1]) {
        darkBoxes.push({ pos: [lx, 1.66, z], scale: [0.42, 0.028, 0.11] });
        ledBoxes.push({ pos: [lx, 1.644, z], scale: [0.36, 0.008, 0.07] });
      }
    }
    // Longitudinal crane rails
    for (const x of [-1.35, 1.35]) {
      darkBoxes.push({ pos: [x, 1.62, -0.45], scale: [0.06, 0.09, 3.6] });
    }

    // 3. Rear Corrugated Steel Bay Wall + Safety Yellow Band
    panelBoxes.push({ pos: [0, 0.92, -1.96], scale: [5.4, 1.84, 0.06] });
    for (let i = 0; i < 15; i++) {
      const rx = -2.1 + i * 0.3;
      darkBoxes.push({ pos: [rx, 0.92, -1.924], scale: [0.036, 1.84, 0.02] });
    }
    yellowBoxes.push({ pos: [0, 0.36, -1.912], scale: [4.6, 0.045, 0.008] });

    // 4. Rear Guard Rails & Safety Bollards
    const rails: { cx: number; len: number }[] = [
      { cx: -0.55, len: 1.1 },
      { cx: 0.78, len: 1.25 },
    ];
    for (const r of rails) {
      for (const ox of [-r.len / 2, 0, r.len / 2]) {
        darkBoxes.push({ pos: [r.cx + ox, 0.008, -1.06], scale: [0.06, 0.016, 0.06] });
        yellowCyls.push({ pos: [r.cx + ox, 0.16, -1.06], scale: [0.024, 0.3, 0.024] });
      }
      yellowCyls.push({ pos: [r.cx, 0.29, -1.06], scale: [0.02, r.len, 0.02], rot: [0, 0, Math.PI / 2] });
      yellowCyls.push({ pos: [r.cx, 0.16, -1.06], scale: [0.02, r.len, 0.02], rot: [0, 0, Math.PI / 2] });
    }

    const bollards: [number, number][] = [
      [-1.48, -1.06],
      [1.48, -1.06],
      [-1.48, 1.25],
      [1.48, 1.25],
    ];
    for (const [bx, bz] of bollards) {
      darkCyls.push({ pos: [bx, 0.01, bz], scale: [0.086, 0.02, 0.086] });
      yellowCyls.push({ pos: [bx, 0.145, bz], scale: [0.048, 0.27, 0.048] });
      darkCyls.push({ pos: [bx, 0.21, bz], scale: [0.05, 0.034, 0.05] });
    }

    // 5. Distant Pallet Rack (far right rear)
    const rx = 1.52;
    const rz = -1.52;
    for (const ux of [-0.36, 0.36]) {
      for (const uz of [-0.14, 0.14]) {
        darkBoxes.push({ pos: [rx + ux, 0.55, rz + uz], scale: [0.026, 1.1, 0.026] });
      }
    }
    for (const sy of [0.36, 0.76]) {
      orangeBoxes.push({ pos: [rx, sy, rz], scale: [0.76, 0.024, 0.3] });
      panelBoxes.push({ pos: [rx - 0.17, sy + 0.09, rz], scale: [0.26, 0.15, 0.22] });
      panelBoxes.push({ pos: [rx + 0.17, sy + 0.075, rz], scale: [0.24, 0.12, 0.22] });
    }

    return {
      unitBox,
      unitCyl,
      steelDark,
      steelPanel,
      concrete,
      safetyYellow,
      rackOrange,
      ledStrip,
      darkBoxes,
      panelBoxes,
      concreteBoxes,
      yellowBoxes,
      orangeBoxes,
      ledBoxes,
      yellowCyls,
      darkCyls,
    };
  }, []);

  return (
    <group>
      <InstancedBoxes geometry={assets.unitBox} material={assets.steelDark} items={assets.darkBoxes} />
      <InstancedBoxes geometry={assets.unitBox} material={assets.steelPanel} items={assets.panelBoxes} />
      <InstancedBoxes geometry={assets.unitBox} material={assets.concrete} items={assets.concreteBoxes} />
      <InstancedBoxes geometry={assets.unitBox} material={assets.safetyYellow} items={assets.yellowBoxes} />
      <InstancedBoxes geometry={assets.unitBox} material={assets.rackOrange} items={assets.orangeBoxes} />
      <InstancedBoxes geometry={assets.unitBox} material={assets.ledStrip} items={assets.ledBoxes} />
      <InstancedCyls geometry={assets.unitCyl} material={assets.safetyYellow} items={assets.yellowCyls} />
      <InstancedCyls geometry={assets.unitCyl} material={assets.steelDark} items={assets.darkCyls} />

      {/* PLC Electrical Control Cabinet behind left rear of workcell */}
      <PlcCabinet position={[-1.12, 0, -1.48]} ledColor={ledColor} safetyMode={safetyMode} steelMat={assets.steelDark} />
    </group>
  );
});

function InstancedBoxes({
  geometry,
  material,
  items,
}: {
  geometry: BoxGeometry;
  material: MeshStandardMaterial | MeshBasicMaterial;
  items: BoxInstance[];
}) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const dummy = new Object3D();
    items.forEach((item, i) => {
      dummy.position.set(...item.pos);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(...item.scale);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [items]);

  return <instancedMesh ref={ref} args={[geometry, material, items.length]} frustumCulled={false} />;
}

function InstancedCyls({
  geometry,
  material,
  items,
}: {
  geometry: CylinderGeometry;
  material: MeshStandardMaterial;
  items: CylInstance[];
}) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const dummy = new Object3D();
    items.forEach((item, i) => {
      dummy.position.set(...item.pos);
      if (item.rot) dummy.rotation.set(...item.rot);
      else dummy.rotation.set(0, 0, 0);
      dummy.scale.set(...item.scale);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [items]);

  return <instancedMesh ref={ref} args={[geometry, material, items.length]} frustumCulled={false} />;
}

function PlcCabinet({
  position,
  ledColor,
  safetyMode,
  steelMat,
}: {
  position: [number, number, number];
  ledColor: string;
  safetyMode: SafetyMode;
  steelMat: MeshStandardMaterial;
}) {
  const ledRef = useRef<Mesh>(null);
  useFrame((state) => {
    if (!ledRef.current) return;
    const mat = ledRef.current.material as MeshBasicMaterial;
    if (safetyMode === "estop") {
      mat.opacity = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 11));
    } else if (safetyMode === "caution" || safetyMode === "failsafe") {
      mat.opacity = 0.5 + 0.5 * (0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 5));
    } else {
      mat.opacity = 1;
    }
  });

  return (
    <group position={position}>
      <mesh position={[0, 0.36, 0]} material={steelMat}>
        <boxGeometry args={[0.42, 0.72, 0.26]} />
      </mesh>
      <mesh position={[0, 0.37, 0.132]}>
        <boxGeometry args={[0.37, 0.64, 0.012]} />
        <meshStandardMaterial color="#232b38" metalness={0.55} roughness={0.48} />
      </mesh>
      <mesh position={[-0.06, 0.5, 0.141]}>
        <planeGeometry args={[0.15, 0.1]} />
        <meshBasicMaterial color="#0e1722" />
      </mesh>
      <mesh position={[-0.06, 0.5, 0.143]}>
        <planeGeometry args={[0.12, 0.012]} />
        <meshBasicMaterial color={ledColor} toneMapped={false} />
      </mesh>
      <mesh ref={ledRef} position={[0.1, 0.52, 0.145]}>
        <sphereGeometry args={[0.014, 10, 10]} />
        <meshBasicMaterial color={ledColor} transparent toneMapped={false} />
      </mesh>
      <mesh position={[0.1, 0.43, 0.141]}>
        <boxGeometry args={[0.05, 0.05, 0.005]} />
        <meshStandardMaterial color="#eab308" roughness={0.45} />
      </mesh>
      <mesh position={[0.1, 0.43, 0.149]}>
        <boxGeometry args={[0.014, 0.036, 0.014]} />
        <meshStandardMaterial color="#dc2626" roughness={0.4} />
      </mesh>
    </group>
  );
}
