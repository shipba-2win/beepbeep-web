"use client";

import { Html, OrbitControls, RoundedBox } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { orientationToQuat } from "@/lib/motion/orientation";
import type { Member, PeerId } from "@/lib/motion/protocol";
import type { LiveSample } from "@/lib/motion/useMotionSession";

/** A sample older than this means the phone stopped streaming (locked, backgrounded). */
export const STALE_MS = 1500;

const PHONE = { w: 0.75, h: 1.55, d: 0.09 };
const COLORS = ["#60a5fa", "#f472b6", "#34d399", "#fbbf24", "#a78bfa", "#f87171", "#22d3ee"];

export function colorFor(index: number) {
  return COLORS[index % COLORS.length];
}

type Props = {
  peers: Member[];
  samples: React.RefObject<Map<PeerId, LiveSample>>;
  /** Ignore compass heading (alpha) so every phone faces the same way; shows tilt only. */
  tiltOnly: boolean;
  selectedId: PeerId | null;
  onSelect: (id: PeerId) => void;
};

export default function PhoneScene({ peers, samples, tiltOnly, selectedId, onSelect }: Props) {
  // Spread phones on a circle on the floor; positions from a Round can replace this later.
  const radius = Math.max(1.4, peers.length * 0.55);
  return (
    <Canvas camera={{ position: [0, radius * 1.6 + 1.5, radius * 2 + 2], fov: 45 }} dpr={[1, 2]}>
      <color attach="background" args={["#0b0d12"]} />
      <ambientLight intensity={0.6} />
      <directionalLight position={[4, 8, 5]} intensity={1.4} />
      <gridHelper args={[radius * 4, Math.round(radius * 4), "#334155", "#1e293b"]} position={[0, -1, 0]} />
      <NorthMarker distance={radius * 2} />
      {peers.map((peer, i) => {
        const angle = peers.length === 1 ? 0 : (i / peers.length) * Math.PI * 2;
        const position: [number, number, number] =
          peers.length === 1 ? [0, 0, 0] : [Math.sin(angle) * radius, 0, Math.cos(angle) * radius];
        return (
          <PhoneModel
            key={peer.id}
            peer={peer}
            color={colorFor(i)}
            position={position}
            samples={samples}
            tiltOnly={tiltOnly}
            selected={peer.id === selectedId}
            onSelect={() => onSelect(peer.id)}
          />
        );
      })}
      <OrbitControls makeDefault enableDamping maxPolarAngle={Math.PI * 0.95} />
    </Canvas>
  );
}

function NorthMarker({ distance }: { distance: number }) {
  return (
    <Html position={[0, -0.95, -distance]} center>
      <span className="pointer-events-none select-none text-xs font-semibold text-slate-500">N</span>
    </Html>
  );
}

type PhoneProps = {
  peer: Member;
  color: string;
  position: [number, number, number];
  samples: React.RefObject<Map<PeerId, LiveSample>>;
  tiltOnly: boolean;
  selected: boolean;
  onSelect: () => void;
};

function PhoneModel({ peer, color, position, samples, tiltOnly, selected, onSelect }: PhoneProps) {
  const body = useRef<THREE.Group>(null);
  const screenMat = useRef<THREE.MeshStandardMaterial>(null);
  const ring = useRef<THREE.Mesh>(null);
  const target = useMemo(() => new THREE.Quaternion(), []);
  const disconnected = peer.status === "disconnected";

  useFrame((_, delta) => {
    const g = body.current;
    if (!g) return;
    const live = samples.current?.get(peer.id);
    const stale = !live || performance.now() - live.receivedAt > STALE_MS;
    if (live) {
      const o = live.sample.orientation;
      const q = orientationToQuat(tiltOnly ? 0 : o.alpha, o.beta, o.gamma);
      target.set(q.x, q.y, q.z, q.w);
      // Frame-rate independent smoothing between ~20 Hz samples.
      g.quaternion.slerp(target, 1 - Math.exp(-delta * 18));
    }
    // Shake: jitter the phone while acceleration is high.
    const accel = live?.sample.accel ?? 0;
    const shaking = !stale && accel > 3;
    g.position.set(
      shaking ? (Math.random() - 0.5) * 0.04 : 0,
      shaking ? (Math.random() - 0.5) * 0.04 : 0,
      0,
    );
    if (screenMat.current) {
      screenMat.current.emissiveIntensity = disconnected || stale ? 0.05 : shaking ? 1.2 : 0.55;
    }
    if (ring.current) {
      const m = ring.current.material as THREE.MeshBasicMaterial;
      m.opacity = shaking ? 0.9 : selected ? 0.6 : 0.25;
      ring.current.scale.setScalar(shaking ? 1.15 : 1);
    }
  });

  const dim = disconnected ? 0.35 : 1;

  return (
    <group position={position}>
      {/* floor ring: selection + shake indicator */}
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.99, 0]} onClick={onSelect}>
        <ringGeometry args={[0.95, 1.05, 48]} />
        <meshBasicMaterial color={color} transparent opacity={0.25} />
      </mesh>
      <group
        ref={body}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        <RoundedBox args={[PHONE.w, PHONE.h, PHONE.d]} radius={0.04} smoothness={4}>
          <meshStandardMaterial color="#1f2937" metalness={0.4} roughness={0.5} transparent opacity={dim} />
        </RoundedBox>
        {/* screen (+Z) */}
        <mesh position={[0, 0, PHONE.d / 2 + 0.001]}>
          <planeGeometry args={[PHONE.w * 0.9, PHONE.h * 0.92]} />
          <meshStandardMaterial
            ref={screenMat}
            color={color}
            emissive={color}
            emissiveIntensity={0.55}
            transparent
            opacity={dim}
          />
        </mesh>
        {/* notch near the top so "up" is readable */}
        <mesh position={[0, PHONE.h * 0.42, PHONE.d / 2 + 0.002]}>
          <planeGeometry args={[0.2, 0.05]} />
          <meshBasicMaterial color="#0b0d12" />
        </mesh>
        {/* camera bump on the back (-Z), top-left as seen from behind */}
        <mesh position={[PHONE.w * 0.22, PHONE.h * 0.36, -PHONE.d / 2 - 0.02]}>
          <boxGeometry args={[0.24, 0.24, 0.04]} />
          <meshStandardMaterial color="#374151" />
        </mesh>
      </group>
      <Html position={[0, 1.3, 0]} center distanceFactor={8}>
        <div
          className={`pointer-events-none select-none whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${
            disconnected ? "bg-slate-800 text-slate-400" : "bg-slate-900/80 text-white"
          }`}
          style={{ borderLeft: `3px solid ${color}` }}
        >
          {peer.name}
          {disconnected ? " · desconectado" : ""}
        </div>
      </Html>
    </group>
  );
}
