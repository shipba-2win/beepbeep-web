"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { easing } from "maath";
import { Group, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from "three";
import { copy } from "@/lib/copy";
import { MODELS } from "@/lib/devices";
import { useMap } from "@/lib/store";
import { identityColor } from "@/lib/identity";
import { colors, stateColor } from "@/lib/theme";
import type { DeviceSnapshot } from "@/lib/types";
import { DeviceBody } from "../models/DeviceBody";

const corner = new Vector3();
const top = new Vector3();
/** Range rings drawn around the selected device, in metres. Real measures, not decoration. */
const RANGES = [0.25, 0.5, 1];
/** Above this acceleration (m/s², gravity removed) the phone is being shaken. */
const SHAKE_ACCEL = 3;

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
  const headingMark = useRef<Group>(null);
  const devices = useMap((s) => s.snapshot.devices);
  const selected = useMap((s) => s.selectedId === device.id);
  const stale = useMap((s) => s.stale.has(device.id));
  const select = useMap((s) => s.select);

  const w = device.sizeMm.w / 1000;
  const d = device.sizeMm.d / 1000;
  const h = device.sizeMm.h / 1000;
  const target = useMemo(() => new Quaternion(), []);

  const placed = !parked;
  const dim = !placed || stale || device.state !== "ready";
  // Each device keeps one colour everywhere; the laptop's screen follows its connection state.
  const color = identityColor(device, devices);
  const screenColor = device.isHost ? stateColor[device.state] : color;
  const ringColor = color;
  const ringRadius = Math.max(w, h) * (device.isHost ? 0.62 : 0.75);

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
      m.opacity = shaking ? 0.9 : selected ? 0.75 : dim ? 0.1 : 0.28;
      ring.current.scale.setScalar(shaking ? 1.12 : 1);
    }
    // Rings stay on the floor under the device, whatever its tilt and lift.
    floor.current?.position.set(0, -g.position.y + 0.0002, 0);
    // Heading mark: where the top edge points (or the camera, when the device stands up).
    if (headingMark.current) {
      top.set(0, 0, -1).applyQuaternion(t.quaternion);
      if (Math.abs(top.y) > 0.9) top.set(0, -1, 0).applyQuaternion(t.quaternion);
      headingMark.current.rotation.y = -Math.atan2(top.x, -top.z);
    }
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
          <ringGeometry args={[ringRadius * 0.955, ringRadius, 64]} />
          <meshBasicMaterial color={ringColor} transparent opacity={0.35} toneMapped={false} depthWrite={false} />
        </mesh>
        {!device.isHost && (
          <group ref={headingMark}>
            <mesh position={[0, 0, -ringRadius * 1.06]} rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[ringRadius * 0.07, 3, Math.PI / 2]} />
              <meshBasicMaterial color={ringColor} transparent opacity={dim ? 0.2 : 0.85} toneMapped={false} depthWrite={false} />
            </mesh>
          </group>
        )}
        {selected && <SelectionRing radius={ringRadius * 1.1} />}
        {selected && placed && <RangeRings />}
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
        <DeviceTag device={device} color={color} selected={selected} parked={!placed} />
      </Html>
    </group>
  );
}

/** Just the name in the device's colour. A state shows only when something is off. */
function DeviceTag({
  device,
  color,
  selected,
  parked,
}: {
  device: DeviceSnapshot;
  color: string;
  selected: boolean;
  parked: boolean;
}) {
  const note = parked ? copy.unplaced : device.state === "ready" ? null : copy.state[device.state];
  return (
    <div className={`scene-tag${selected ? " is-selected" : ""}`} data-state={device.state}>
      {note ? (
        <span className="state-dot" data-state={device.state} aria-hidden />
      ) : (
        <span className="identity-dot" style={{ background: color }} aria-hidden />
      )}
      <span className="scene-tag-name">{device.label}</span>
      {note && <span className="scene-tag-state">{note}</span>}
    </div>
  );
}

/** Faint measured circles around the selected device, labelled, so distances read without a ruler. */
function RangeRings() {
  return (
    <>
      {RANGES.map((r) => (
        <group key={r}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={0}>
            <ringGeometry args={[r - 0.0012, r, 128]} />
            <meshBasicMaterial color={colors.textDim} transparent opacity={0.16} toneMapped={false} depthWrite={false} />
          </mesh>
          <Html position={[r * 0.7071, 0, r * 0.7071]} center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
            <span className="range-label">{r >= 1 ? `${r} m` : `${r * 100} cm`}</span>
          </Html>
        </group>
      ))}
    </>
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
