"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { easing } from "maath";
import { Group, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from "three";
import { copy } from "@/lib/copy";
import { MODELS } from "@/lib/devices";
import { useMap } from "@/lib/store";
import { colors, stateColor } from "@/lib/theme";
import type { DeviceSnapshot } from "@/lib/types";
import { DeviceBody } from "../models/DeviceBody";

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
  const ring = useRef<Mesh>(null);
  const floor = useRef<Group>(null);
  const selected = useMap((s) => s.selectedId === device.id);
  const stale = useMap((s) => s.stale.has(device.id));
  const select = useMap((s) => s.select);

  const w = device.sizeMm.w / 1000;
  const d = device.sizeMm.d / 1000;
  const h = device.sizeMm.h / 1000;
  const target = useMemo(() => new Quaternion(), []);

  const placed = !parked;
  const dim = !placed || stale || device.state !== "ready";
  // A phone keeps its own colour in every view; the laptop and unnamed devices follow their state.
  const screenColor = device.isHost
    ? stateColor[device.state]
    : (device.color ?? SCREEN_COLORS[hash(device.id) % SCREEN_COLORS.length]);
  const ringColor = device.isHost ? colors.lineStrong : screenColor;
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
        <group
          ref={body}
          onClick={onClick}
          onPointerOver={() => (document.body.style.cursor = "pointer")}
          onPointerOut={() => (document.body.style.cursor = "")}
        >
          <DeviceBody kind={device.kind} tint={screenColor} dim={dim} />
        </group>
      </group>
      <Html position={[0, MODELS[device.kind].tagLift, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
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
