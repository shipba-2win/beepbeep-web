"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Edges, Html, Line, RoundedBox } from "@react-three/drei";
import { easing } from "maath";
import { Group, Quaternion, Vector3 } from "three";
import { copy } from "@/lib/copy";
import { useMap } from "@/lib/store";
import { colors, stateColor } from "@/lib/theme";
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
  const outline = useMemo<[number, number, number][]>(() => {
    const [sw, sh, y] = [w * 0.45, h * 0.47, d / 2 + 0.002];
    return [[-sw, y, -sh], [sw, y, -sh], [sw, y, sh], [-sw, y, sh], [-sw, y, -sh]];
  }, [w, h, d]);
  const placed = !parked;
  const dim = !placed || stale || device.state !== "ready";
  const edge = selected ? colors.signal : device.state === "ready" ? colors.textDim : colors.textFaint;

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
      <group ref={tilt}>
        <RoundedBox
          args={[w, d, h]}
          radius={Math.min(w, h) * 0.07}
          smoothness={3}
          onClick={(e) => {
            e.stopPropagation();
            select(selected ? null : device.id);
          }}
          onPointerOver={() => (document.body.style.cursor = "pointer")}
          onPointerOut={() => (document.body.style.cursor = "")}
        >
          <meshStandardMaterial color="#222b37" roughness={0.42} metalness={0.35} transparent opacity={dim ? 0.55 : 1} />
          <Edges threshold={20} color={edge} toneMapped={false} />
        </RoundedBox>
        {/* Screen: dark glass with a lit outline in the state colour. */}
        <mesh position={[0, d / 2 + 0.0012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[w * 0.9, h * 0.94]} />
          <meshStandardMaterial color="#070a0e" roughness={0.25} metalness={0.1} transparent opacity={dim ? 0.7 : 1} />
        </mesh>
        <Line
          points={outline}
          color={selected ? colors.signal : stateColor[device.state]}
          lineWidth={selected ? 2 : 1.5}
          transparent
          opacity={dim ? 0.55 : 1}
          toneMapped={false}
        />
      </group>
      {selected && <SelectionRing radius={Math.max(w, h) * 0.75} />}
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
    <mesh position={[0, -0.0005, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
      <ringGeometry args={[radius, radius + 0.004, 96]} />
      <meshBasicMaterial color={colors.signal} transparent opacity={0.8} toneMapped={false} depthWrite={false} />
    </mesh>
  );
}
