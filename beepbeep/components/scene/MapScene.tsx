"use client";

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { CameraControls } from "@react-three/drei";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import CameraControlsImpl from "camera-controls";
import { Vector3 } from "three";
import { useMap } from "@/lib/store";
import { colors } from "@/lib/theme";
import type { RangingSource } from "@/lib/types";
import { ChirpRings } from "./ChirpRings";
import { StudioLight } from "./StudioLight";
import { DeviceModel } from "./DeviceModel";
import { DistanceRulers } from "./DistanceRulers";
import { Floor } from "./Floor";
import { HudProbe } from "./HudProbe";
import { LabelProjector } from "./LabelProjector";

const { ACTION } = CameraControlsImpl;
const followTarget = new Vector3();

/**
 * The map: a lit floor with devices at true size. Everything here reads from the store
 * and the RangingSource, so the renderer can be replaced without touching data or solver.
 */
export function MapScene({ source }: { source: Pick<RangingSource, "subscribeChirps"> | null }) {
  const reduced = usePrefersReducedMotion();
  const select = useMap((s) => s.select);

  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [0.9, 0.8, 1.1], fov: 38, near: 0.05, far: 40 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onPointerMissed={() => select(null)}
    >
      <color attach="background" args={[colors.ink0]} />
      <fog attach="fog" args={[colors.ink0, 3, 9]} />
      <StudioLight />
      <directionalLight position={[1.5, 3, 1]} intensity={1.1} />
      <SceneContents source={source} reduced={reduced} />
      {!reduced && (
        <EffectComposer multisampling={4}>
          <Bloom mipmapBlur intensity={0.55} luminanceThreshold={0.7} luminanceSmoothing={0.2} />
        </EffectComposer>
      )}
    </Canvas>
  );
}

function SceneContents({ source, reduced }: { source: Pick<RangingSource, "subscribeChirps"> | null; reduced: boolean }) {
  const snapshot = useMap((s) => s.snapshot);
  const positions = useMap((s) => s.positions);
  const unplaced = useMap((s) => s.unplaced);
  const view = useMap((s) => s.view);
  const selectedId = useMap((s) => s.selectedId);
  const followed = view === "follow" && selectedId ? selectedId : null;

  const bounds = useMemo(() => {
    const pts = [...positions.values()];
    if (!pts.length) return { cx: 0.4, cz: 0.15, r: 0.6, maxX: 0.6 };
    const xs = pts.map((p) => p.x / 100);
    const zs = pts.map((p) => p.z / 100);
    const [minX, maxX] = [Math.min(...xs), Math.max(...xs)];
    const [minZ, maxZ] = [Math.min(...zs), Math.max(...zs)];
    return { cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, r: Math.max(maxX - minX, maxZ - minZ, 0.5), maxX };
  }, [positions]);

  const controls = useRef<CameraControlsImpl>(null);
  // Re-frame only when devices join or leave, first get a place, the view changes, or the followed
  // device changes; never on measurement jitter.
  const frameKey = `${snapshot.devices.length}|${positions.size}|${view}|${followed}`;

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const dist = Math.max(bounds.r * 1.6, 0.95);
    const smooth = !reduced;
    const p = followed ? useMap.getState().positions.get(followed) : undefined;
    if (p) {
      // Close and low enough to read the device's tilt, slightly off-axis so the screen shows.
      const [x, z] = [p.x / 100, p.z / 100];
      c.setLookAt(x + 0.16, 0.26, z + 0.34, x, 0.02, z, smooth);
    } else if (view === "top") c.setLookAt(bounds.cx, dist * 1.5, bounds.cz + 0.001, bounds.cx, 0, bounds.cz, smooth);
    // Low oblique: about 15° above the table, low enough to read tilt, high enough to see flat phones.
    else if (view === "side") c.setLookAt(bounds.cx, dist * 0.32, bounds.cz + dist * 1.2, bounds.cx, 0.02, bounds.cz, smooth);
    else c.setLookAt(bounds.cx + dist * 0.3, dist * 1.05, bounds.cz + dist * 0.75, bounds.cx, 0, bounds.cz, smooth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameKey, reduced]);

  const parkedX = bounds.maxX + 0.45;

  // Follow keeps the device centred as the solver moves it; orbit turns slowly around the room.
  useFrame((_, dt) => {
    const c = controls.current;
    if (!c) return;
    if (followed) {
      const p = useMap.getState().positions.get(followed);
      if (p) {
        c.getTarget(followTarget);
        // Re-centre only on a real move, so the camera never shivers with the device.
        if (Math.hypot(followTarget.x - p.x / 100, followTarget.z - p.z / 100) > 0.02) c.moveTo(p.x / 100, 0.02, p.z / 100, true);
      }
    } else if (view === "orbit" && !reduced) {
      c.rotate(dt * 0.12, 0, false);
    }
  });

  return (
    <>
      <CameraControls
        ref={controls}
        minDistance={0.15}
        maxDistance={5}
        minPolarAngle={0.001}
        maxPolarAngle={view === "side" ? 1.53 : 1.35}
        smoothTime={reduced ? 0.01 : 0.25}
        mouseButtons={{ left: ACTION.TRUCK, middle: ACTION.DOLLY, right: ACTION.ROTATE, wheel: ACTION.DOLLY }}
        touches={{ one: ACTION.TOUCH_TRUCK, two: ACTION.TOUCH_DOLLY_TRUCK, three: ACTION.TOUCH_TRUCK }}
      />
      <HudProbe controls={controls} />
      <LabelProjector />
      <Floor center={[bounds.cx, bounds.cz]} />
      <DistanceRulers />
      {snapshot.devices.map((device) => {
        const i = unplaced.indexOf(device.id);
        return <DeviceModel key={device.id} device={device} parked={i >= 0 ? [parkedX, bounds.cz + i * 0.3] : undefined} />;
      })}
      <ChirpRings source={source} enabled={!reduced} />
    </>
  );
}

function usePrefersReducedMotion() {
  return useSyncExternalStore(
    (notify) => {
      const q = window.matchMedia("(prefers-reduced-motion: reduce)");
      q.addEventListener("change", notify);
      return () => q.removeEventListener("change", notify);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}
