"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Edges, Html, RoundedBox } from "@react-three/drei";
import { easing } from "maath";
import { Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Vector3 } from "three";
import { copy } from "@/lib/copy";
import { useMap } from "@/lib/store";
import { colors } from "@/lib/theme";
import type { DeviceSnapshot } from "@/lib/types";

const corner = new Vector3();
/** Above this acceleration (m/s², gravity removed) the phone is being shaken. */
const SHAKE_ACCEL = 3;
/** Fallback screen colours when the source doesn't assign one (e.g. the simulator). No violet. */
const SCREEN_COLORS = ["#60a5fa", "#f472b6", "#34d399", "#fbbf24", "#22d3ee", "#f87171"];

interface Props {
  device: DeviceSnapshot;
  /** Where to draw when the solver has no place for it (metres, x and z). */
  parked?: [number, number];
}

/**
 * One device at true size, damped toward its solved position and measured orientation.
 * Built lying flat (the DeviceOrientation rest pose): screen +Y, top edge -Z, right edge +X.
 */
export function DeviceModel({ device, parked }: Props) {
  const group = useRef<Group>(null);
  const tilt = useRef<Group>(null);
  const body = useRef<Group>(null);
  const screenMat = useRef<MeshStandardMaterial>(null);
  const ring = useRef<Mesh>(null);
  const floor = useRef<Group>(null);
  const selected = useMap((s) => s.selectedId === device.id);
  const stale = useMap((s) => s.stale.has(device.id));
  const select = useMap((s) => s.select);

  const w = device.sizeMm.w / 1000;
  const d = device.sizeMm.d / 1000;
  const h = device.sizeMm.h / 1000;
  const target = useMemo(() => new Quaternion(), []);
  // The laptop keeps dark glass; phones get a lit screen in their own colour.
  const screenColor = device.isHost ? "#070a0e" : (device.color ?? SCREEN_COLORS[hash(device.id) % SCREEN_COLORS.length]);
  const ringColor = device.isHost ? colors.lineStrong : screenColor;
  const glow = device.isHost ? 0 : 1;
  const placed = !parked;
  const dim = !placed || stale || device.state !== "ready";
  const edge = selected ? colors.signal : device.state === "ready" ? colors.textDim : colors.textFaint;
  const ringRadius = Math.max(w, h) * 0.75;

  useFrame((_, dt) => {
    const g = group.current;
    const t = tilt.current;
    if (!g || !t) return;
    const p = useMap.getState().positions.get(device.id);
    const x = parked ? parked[0] : p ? p.x / 100 : g.position.x;
    const z = parked ? parked[1] : p ? p.z / 100 : g.position.z;

    target.set(...device.orientation);
    easing.dampQ(t.quaternion, target, 0.12, dt);

    let lowest = Infinity;
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        for (const sz of [-1, 1]) {
          corner.set((sx * w) / 2, (sy * d) / 2, (sz * h) / 2).applyQuaternion(t.quaternion);
          lowest = Math.min(lowest, corner.y);
        }
    easing.damp3(g.position, [x, -lowest + 0.0005, z], 0.22, dt);

    // Shake: jitter the body while the phone reports strong acceleration.
    const shaking = !dim && (device.accel ?? 0) > SHAKE_ACCEL;
    const j = shaking ? Math.max(w, h) * 0.04 : 0;
    body.current?.position.set((Math.random() - 0.5) * j, 0, (Math.random() - 0.5) * j);
    if (screenMat.current) screenMat.current.emissiveIntensity = glow * (dim ? 0.08 : shaking ? 1.6 : 0.8);
    if (ring.current) {
      const m = ring.current.material as MeshBasicMaterial;
      m.opacity = shaking ? 0.9 : dim ? 0.12 : 0.35;
      ring.current.scale.setScalar(shaking ? 1.12 : 1);
    }
    // Rings stay on the floor under the device, whatever its tilt and lift.
    floor.current?.position.set(0, -g.position.y + 0.0002, 0);
  });

  const onClick = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    select(selected ? null : device.id);
  };

  return (
    <group ref={group}>
      <group ref={floor}>
        {/* Floor ring in the device's colour; brightens and grows on shake. */}
        <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1} onClick={onClick}>
          <ringGeometry args={[ringRadius * 0.92, ringRadius, 64]} />
          <meshBasicMaterial color={ringColor} transparent opacity={0.35} toneMapped={false} depthWrite={false} />
        </mesh>
        {selected && <SelectionRing radius={ringRadius * 1.1} />}
      </group>
      <group ref={tilt}>
        <group ref={body}>
          <RoundedBox
            args={[w, d, h]}
            // Past half the thickness the rounded box bulges over the screen plane.
            radius={Math.min(Math.min(w, h) * 0.07, d * 0.45)}
            smoothness={3}
            onClick={onClick}
            onPointerOver={() => (document.body.style.cursor = "pointer")}
            onPointerOut={() => (document.body.style.cursor = "")}
          >
            <meshStandardMaterial color="#1f2937" metalness={0.4} roughness={0.5} transparent opacity={dim ? 0.55 : 1} />
            <Edges threshold={20} color={edge} toneMapped={false} />
          </RoundedBox>
          {/* Lit screen in the device's colour (+Y). */}
          <mesh position={[0, d / 2 + 0.0012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[w * 0.9, h * 0.92]} />
            <meshStandardMaterial
              ref={screenMat}
              color={screenColor}
              emissive={screenColor}
              emissiveIntensity={0.8 * glow}
              transparent
              opacity={dim ? 0.6 : 1}
            />
          </mesh>
          {!device.isHost && (
            <>
              {/* Notch at the top edge (-Z) so "up" reads at a glance. */}
              <mesh position={[0, d / 2 + 0.0016, -h * 0.42]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[w * 0.27, h * 0.032]} />
                <meshBasicMaterial color={colors.ink0} />
              </mesh>
              {/* Camera module on the back (-Y), top corner. */}
              <mesh position={[w * 0.22, -d / 2 - d * 0.25, -h * 0.36]}>
                <boxGeometry args={[w * 0.32, d * 0.5, w * 0.32]} />
                <meshStandardMaterial color="#374151" metalness={0.5} roughness={0.4} />
              </mesh>
            </>
          )}
        </group>
      </group>
      <Html position={[0, Math.max(h, w) * 0.5 + 0.06, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
        <DeviceTag device={device} selected={selected} parked={!placed} />
      </Html>
    </group>
  );
}

function DeviceTag({ device, selected, parked }: { device: DeviceSnapshot; selected: boolean; parked: boolean }) {
  return (
    <div className={`scene-tag${selected ? " is-selected" : ""}`} data-state={device.state}>
      <span className="state-dot" data-state={device.state} aria-hidden />
      <span className="scene-tag-name">{device.label}</span>
      <span className="scene-tag-state">{parked ? copy.unplaced : copy.state[device.state]}</span>
    </div>
  );
}

/** A signal-coloured ring on the floor under the selected device. */
function SelectionRing({ radius }: { radius: number }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
      <ringGeometry args={[radius, radius + 0.004, 96]} />
      <meshBasicMaterial color={colors.signal} transparent opacity={0.8} toneMapped={false} depthWrite={false} />
    </mesh>
  );
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}
