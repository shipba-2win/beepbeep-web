"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { easing } from "maath";
import { Group, Quaternion, Vector3 } from "three";
import { copy } from "@/lib/copy";
import { useMap } from "@/lib/store";
import { MODELS } from "@/lib/devices";
import { colors, stateColor } from "@/lib/theme";
import { DeviceBody } from "../models/DeviceBody";
import type { DeviceSnapshot } from "@/lib/types";

const corner = new Vector3();

interface Props {
  device: DeviceSnapshot;
  /** Where to draw when the solver has no place for it (metres, x and z). */
  parked?: [number, number];
}

/** One device at true size, damped toward its solved position and measured orientation. */
export function DeviceModel({ device, parked }: Props) {
  const group = useRef<Group>(null);
  const tilt = useRef<Group>(null);
  const selected = useMap((s) => s.selectedId === device.id);
  const stale = useMap((s) => s.stale.has(device.id));
  const select = useMap((s) => s.select);

  const w = device.sizeMm.w / 1000;
  const d = device.sizeMm.d / 1000;
  const h = device.sizeMm.h / 1000;
  const target = useMemo(() => new Quaternion(), []);
  const placed = !parked;
  const dim = !placed || stale || device.state !== "ready";

  useFrame((_, dt) => {
    const g = group.current;
    const t = tilt.current;
    if (!g || !t) return;
    const p = useMap.getState().positions.get(device.id);
    const x = parked ? parked[0] : p ? p.x / 100 : g.position.x;
    const z = parked ? parked[1] : p ? p.z / 100 : g.position.z;

    target.set(...device.orientation);
    easing.dampQ(t.quaternion, target, 0.18, dt);

    let lowest = Infinity;
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        for (const sz of [-1, 1]) {
          corner.set((sx * w) / 2, (sy * d) / 2, (sz * h) / 2).applyQuaternion(t.quaternion);
          lowest = Math.min(lowest, corner.y);
        }
    easing.damp3(g.position, [x, -lowest + 0.0005, z], 0.22, dt);
  });

  return (
    <group ref={group}>
      <group
        ref={tilt}
        onClick={(e) => {
          e.stopPropagation();
          select(selected ? null : device.id);
        }}
        onPointerOver={() => (document.body.style.cursor = "pointer")}
        onPointerOut={() => (document.body.style.cursor = "")}
      >
        <DeviceBody kind={device.kind} tint={selected ? colors.signal : stateColor[device.state]} dim={dim} />
      </group>
      {selected && <SelectionRing radius={Math.max(w, h) * 0.75} />}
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
    <mesh position={[0, -0.0005, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
      <ringGeometry args={[radius, radius + 0.004, 96]} />
      <meshBasicMaterial color={colors.signal} transparent opacity={0.8} toneMapped={false} depthWrite={false} />
    </mesh>
  );
}
