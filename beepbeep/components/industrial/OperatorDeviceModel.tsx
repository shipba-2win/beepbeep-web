"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { easing } from "maath";
import { Group, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from "three";
import { DeviceBody } from "@/components/models/DeviceBody";
import { MODELS } from "@/lib/devices";
import { labels } from "@/lib/labels";
import { RANGES } from "@/lib/rulers";
import { useMap } from "@/lib/store";
import { colors } from "@/lib/theme";
import type { ModelKind } from "@/lib/types";
import type { OperatorZone } from "./safetyEngine";

const corner = new Vector3();
const top = new Vector3();

const MemoDeviceBody = memo(DeviceBody);

interface OperatorDeviceModelProps {
  id: string;
  kind: ModelKind;
  wMm: number;
  hMm: number;
  dMm: number;
  color: string;
  dim: boolean;
  zone: OperatorZone;
  machineAnchorId: string | null;
  parkedX: number | null;
  parkedZ: number | null;
  draggable: boolean;
  isDragging: boolean;
  onStartDrag?: (id: string) => void;
}

/**
 * Memoized operator phone rendered at true physical scale.
 * Reads live position and orientation quaternion straight from useMap.getState() in useFrame,
 * so the 25-mesh 3D phone geometry NEVER re-reconciles on simulator ticks.
 */
export const OperatorDeviceModel = memo(function OperatorDeviceModel({
  id,
  kind,
  wMm,
  hMm,
  dMm,
  color,
  dim,
  zone,
  machineAnchorId,
  parkedX,
  parkedZ,
  draggable,
  isDragging,
  onStartDrag,
}: OperatorDeviceModelProps) {
  const group = useRef<Group>(null);
  const tilt = useRef<Group>(null);
  const ring = useRef<Mesh>(null);
  const hazardRing = useRef<Mesh>(null);
  const floor = useRef<Group>(null);
  const headingMark = useRef<Group>(null);

  const selected = useMap((s) => s.selectedId === id);
  const select = useMap((s) => s.select);

  const w = wMm / 1000;
  const d = dMm / 1000;
  const h = hMm / 1000;
  const target = useMemo(() => new Quaternion(), []);

  const placed = parkedX === null || parkedZ === null;
  const tagLift = MODELS[kind].tagLift;

  useEffect(() => {
    const tag = new Vector3();
    const ground = new Vector3();
    const offTag = labels.setAnchor(`dev:${id}`, () =>
      group.current ? tag.copy(group.current.position).setY(tagLift) : null,
    );
    const offGround = labels.setAnchor(`floor:${id}`, () =>
      group.current ? ground.copy(group.current.position).setY(0) : null,
    );
    return () => {
      offTag();
      offGround();
    };
  }, [id, tagLift]);

  const ringRadius = Math.max(w, h) * 0.78;
  const hazardColor =
    zone === "critical" ? colors.lost : zone === "caution" || zone === "lost" ? colors.connecting : color;
  const screenTint = zone === "critical" ? colors.lost : color;

  useFrame((state, dt) => {
    const g = group.current;
    const t = tilt.current;
    if (!g || !t) return;

    const store = useMap.getState();
    const anchor = machineAnchorId ? store.positions.get(machineAnchorId) ?? { x: 0, z: 0 } : { x: 0, z: 0 };
    const p = store.positions.get(id);
    const dev = store.snapshot.devices.find((item) => item.id === id);

    const x = parkedX !== null ? parkedX : p ? (p.x - anchor.x) / 100 : g.position.x;
    const z = parkedZ !== null ? parkedZ : p ? (p.z - anchor.z) / 100 : g.position.z;

    if (dev) {
      target.set(...dev.orientation);
      easing.dampQ(t.quaternion, target, 0.16, dt);
    }

    let lowest = Infinity;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          corner.set((sx * w) / 2, (sy * d) / 2, (sz * h) / 2).applyQuaternion(t.quaternion);
          lowest = Math.min(lowest, corner.y);
        }
      }
    }

    const posSmooth = isDragging ? 0.05 : 0.18;
    const liftY = isDragging ? 0.014 : 0.0008;
    easing.damp3(g.position, [x, -lowest + liftY, z], posSmooth, dt);

    if (ring.current) {
      (ring.current.material as MeshBasicMaterial).opacity =
        selected || isDragging ? 0.85 : dim ? 0.14 : 0.4;
    }

    if (hazardRing.current) {
      const mat = hazardRing.current.material as MeshBasicMaterial;
      if (zone === "critical") {
        const pulse = 0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 10);
        mat.opacity = 0.5 + pulse * 0.45;
        hazardRing.current.scale.setScalar(1 + pulse * 0.14);
      } else if (zone === "caution" || zone === "lost") {
        const pulse = 0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 4.5);
        mat.opacity = 0.35 + pulse * 0.3;
        hazardRing.current.scale.setScalar(1 + pulse * 0.06);
      }
    }

    floor.current?.position.set(0, -g.position.y + 0.001, 0);

    if (headingMark.current) {
      top.set(0, 0, -1).applyQuaternion(t.quaternion);
      if (Math.abs(top.y) > 0.9) top.set(0, -1, 0).applyQuaternion(t.quaternion);
      headingMark.current.rotation.y = -Math.atan2(top.x, -top.z);
    }
  });

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    select(id);
    if (draggable && onStartDrag) {
      onStartDrag(id);
    }
  };

  return (
    <group ref={group}>
      <group ref={floor}>
        <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1} onPointerDown={handlePointerDown}>
          <ringGeometry args={[ringRadius * 0.93, ringRadius, 36]} />
          <meshBasicMaterial color={color} transparent opacity={0.4} toneMapped={false} depthWrite={false} />
        </mesh>

        {zone !== "safe" && (
          <mesh ref={hazardRing} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
            <ringGeometry args={[ringRadius * 1.12, ringRadius * 1.24, 36]} />
            <meshBasicMaterial color={hazardColor} transparent opacity={0.75} toneMapped={false} depthWrite={false} />
          </mesh>
        )}

        <group ref={headingMark}>
          <mesh position={[0, 0, -ringRadius * 1.08]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[ringRadius * 0.075, 3, Math.PI / 2]} />
            <meshBasicMaterial color={color} transparent opacity={dim ? 0.2 : 0.9} toneMapped={false} depthWrite={false} />
          </mesh>
        </group>

        {selected && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
            <ringGeometry args={[ringRadius * 1.04, ringRadius * 1.09, 48]} />
            <meshBasicMaterial color={colors.signal} transparent opacity={0.85} toneMapped={false} depthWrite={false} />
          </mesh>
        )}
        {selected && placed && (
          <>
            {RANGES.map((r) => (
              <mesh key={r} rotation={[-Math.PI / 2, 0, 0]} renderOrder={0}>
                <ringGeometry args={[r - 0.0014, r, 64]} />
                <meshBasicMaterial color={colors.textDim} transparent opacity={0.14} toneMapped={false} depthWrite={false} />
              </mesh>
            ))}
          </>
        )}
      </group>

      <group ref={tilt}>
        <group
          onPointerDown={handlePointerDown}
          onPointerOver={() => {
            document.body.style.cursor = draggable ? (isDragging ? "grabbing" : "grab") : "pointer";
          }}
          onPointerOut={() => {
            if (!isDragging) document.body.style.cursor = "";
          }}
        >
          <MemoDeviceBody kind={kind} tint={screenTint} dim={dim} />
        </group>
      </group>
    </group>
  );
});
