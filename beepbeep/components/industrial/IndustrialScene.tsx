"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { CameraControls } from "@react-three/drei";
import CameraControlsImpl from "camera-controls";
import { Plane, Raycaster, Vector2, Vector3 } from "three";
import { HudProbe } from "@/components/scene/HudProbe";
import { identityColor } from "@/lib/identity";
import { labels } from "@/lib/labels";
import { useMap } from "@/lib/store";
import { colors } from "@/lib/theme";
import type { RangingSource } from "@/lib/types";
import { FactoryBackdrop } from "./FactoryBackdrop";
import { IndustrialFloor } from "./IndustrialFloor";
import { IndustrialLighting } from "./IndustrialLighting";
import { IndustrialMachine } from "./IndustrialMachine";
import { IndustrialChirpRings, IndustrialDistanceRulers } from "./IndustrialRulersAndChirps";
import { OperatorDeviceModel } from "./OperatorDeviceModel";
import type { IndustrialSimulator } from "./industrialSimulator";
import type { OperatorZone, SafetyMode, SafetyThresholds } from "./safetyEngine";
import { SafetyTethers } from "./SafetyTethers";

const { ACTION } = CameraControlsImpl;
const followTarget = new Vector3();

interface IndustrialSceneProps {
  source: Pick<RangingSource, "subscribeChirps"> | null;
  sim: IndustrialSimulator | null;
  machineAnchorId: string | null;
  safetyMode: SafetyMode;
  targetSpeedRatio: number;
  targetRpm: number;
  toolActive: boolean;
  zoneById: Map<string, OperatorZone>;
  thresholds: SafetyThresholds;
}

/**
 * High-FPS 3D Industrial Factory Floor digital twin:
 * - No full-screen postprocessing / Bloom pass (uses additive glow halos instead)
 * - DPR capped at 1.5 with alpha/stencil disabled for smooth 60 FPS on laptop integrated GPUs
 * - Instanced factory architecture, shared materials, pooled single-draw-call rulers & chirps
 */
export const IndustrialScene = memo(function IndustrialScene(props: IndustrialSceneProps) {
  const reduced = usePrefersReducedMotion();
  const select = useMap((s) => s.select);

  return (
    <Canvas
      dpr={[1, 1.5]}
      camera={{ position: [1.15, 0.92, 1.48], fov: 39, near: 0.05, far: 25 }}
      gl={{ antialias: true, alpha: false, stencil: false, powerPreference: "high-performance" }}
      onPointerMissed={() => select(null)}
    >
      <color attach="background" args={[colors.ink0]} />
      <fog attach="fog" args={[colors.ink0, 3.2, 8.6]} />
      <IndustrialLighting />
      <SceneContents {...props} reduced={reduced} />
    </Canvas>
  );
});

function SceneContents({
  source,
  sim,
  machineAnchorId,
  safetyMode,
  targetSpeedRatio,
  targetRpm,
  toolActive,
  zoneById,
  thresholds,
  reduced,
}: IndustrialSceneProps & { reduced: boolean }) {
  const devices = useMap((s) => s.snapshot.devices);
  const stale = useMap((s) => s.stale);
  const unplaced = useMap((s) => s.unplaced);
  const view = useMap((s) => s.view);
  const selectedId = useMap((s) => s.selectedId);
  const followed = view === "follow" && selectedId && selectedId !== machineAnchorId ? selectedId : null;

  const controls = useRef<CameraControlsImpl>(null);
  const { camera, gl } = useThree();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragFrameAngleRef = useRef(0);
  const raycaster = useMemo(() => new Raycaster(), []);
  const floorPlane = useMemo(() => new Plane(new Vector3(0, 1, 0), 0), []);
  const ndc = useMemo(() => new Vector2(), []);
  const hitPoint = useMemo(() => new Vector3(), []);

  const frameKey = `${view}|${followed}|${devices.length > 0 ? 1 : 0}`;

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const smooth = !reduced;
    const store = useMap.getState();
    const anchor = machineAnchorId ? store.positions.get(machineAnchorId) ?? { x: 0, z: 0 } : { x: 0, z: 0 };
    const p = followed ? store.positions.get(followed) : undefined;
    if (p) {
      const x = (p.x - anchor.x) / 100;
      const z = (p.z - anchor.z) / 100;
      c.setLookAt(x + 0.22, 0.34, z + 0.44, x * 0.5, 0.08, z * 0.5, smooth);
    } else if (view === "top") {
      c.setLookAt(0, 2.35, 0.002, 0, 0, 0, smooth);
    } else if (view === "side") {
      c.setLookAt(0.08, 0.42, 1.85, 0, 0.16, 0, smooth);
    } else {
      c.setLookAt(1.08, 0.94, 1.44, 0.04, 0.12, 0.06, smooth);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameKey, reduced]);

  // Pause camera controls while dragging an operator phone and raycast directly onto y=0 floor plane
  useEffect(() => {
    if (controls.current) {
      controls.current.enabled = draggingId === null;
    }
    if (!draggingId || !sim) return;

    const onMove = (e: PointerEvent) => {
      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      ndc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      if (raycaster.ray.intersectPlane(floorPlane, hitPoint)) {
        const wx = hitPoint.x * 100;
        const wz = hitPoint.z * 100;
        const th = dragFrameAngleRef.current;
        const c = Math.cos(th);
        const s = Math.sin(th);
        sim.moveOperator(draggingId, wx * c - wz * s, wx * s + wz * c);
      }
    };

    const stop = () => {
      setDraggingId(null);
      sim.endDrag();
      document.body.style.cursor = "";
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
  }, [draggingId, sim, camera, gl, raycaster, floorPlane, ndc, hitPoint]);

  const handleStartDrag = useCallback(
    (id: string) => {
      if (!sim) return;
      let angleDiff = 0;
      const store = useMap.getState();
      const anchor = machineAnchorId ? store.positions.get(machineAnchorId) ?? { x: 0, z: 0 } : { x: 0, z: 0 };
      const refOp = store.snapshot.devices.find((d) => !d.isHost && d.id !== id && store.positions.has(d.id));
      if (refOp) {
        const mdsPos = store.positions.get(refOp.id);
        const gtPos = sim.getGroundTruth(refOp.id);
        if (mdsPos && gtPos) {
          const mdsAng = Math.atan2(mdsPos.z - anchor.z, mdsPos.x - anchor.x);
          const gtAng = Math.atan2(gtPos.z, gtPos.x);
          angleDiff = gtAng - mdsAng;
        }
      }
      dragFrameAngleRef.current = angleDiff;
      sim.beginDrag(id);
      setDraggingId(id);
      document.body.style.cursor = "grabbing";
    },
    [sim, machineAnchorId],
  );

  useFrame((_, dt) => {
    const c = controls.current;
    if (!c || draggingId) return;
    if (followed) {
      const store = useMap.getState();
      const anchor = machineAnchorId ? store.positions.get(machineAnchorId) ?? { x: 0, z: 0 } : { x: 0, z: 0 };
      const p = store.positions.get(followed);
      if (p) {
        const tx = (p.x - anchor.x) / 100;
        const tz = (p.z - anchor.z) / 100;
        c.getTarget(followTarget);
        if (Math.hypot(followTarget.x - tx, followTarget.z - tz) > 0.025) {
          c.moveTo(tx, 0.06, tz, true);
        }
      }
    } else if (view === "orbit" && !reduced) {
      c.rotate(dt * 0.14, 0, false);
    }
  });

  const operatorDevices = devices.filter((d) => d.id !== machineAnchorId && !d.isHost);

  return (
    <>
      <CameraControls
        ref={controls}
        minDistance={0.35}
        maxDistance={4.2}
        minPolarAngle={0.01}
        maxPolarAngle={view === "side" ? 1.5 : 1.38}
        smoothTime={reduced ? 0.01 : 0.25}
        mouseButtons={{ left: ACTION.TRUCK, middle: ACTION.DOLLY, right: ACTION.ROTATE, wheel: ACTION.DOLLY }}
        touches={{ one: ACTION.TOUCH_TRUCK, two: ACTION.TOUCH_DOLLY_TRUCK, three: ACTION.TOUCH_TRUCK }}
      />

      <HudProbe controls={controls} />
      <IndustrialLabelProjector />

      <IndustrialFloor
        stopRadiusCm={thresholds.stopRadiusCm}
        cautionRadiusCm={thresholds.cautionRadiusCm}
        safetyMode={safetyMode}
      />
      <FactoryBackdrop safetyMode={safetyMode} />

      <IndustrialMachine
        mode={safetyMode}
        targetSpeedRatio={targetSpeedRatio}
        targetRpm={targetRpm}
        toolActive={toolActive}
        stopRadiusCm={thresholds.stopRadiusCm}
        reduced={reduced}
      />

      <IndustrialDistanceRulers machineAnchorId={machineAnchorId} />
      <SafetyTethers
        machineAnchorId={machineAnchorId}
        stopRadiusCm={thresholds.stopRadiusCm}
        cautionRadiusCm={thresholds.cautionRadiusCm}
      />

      {operatorDevices.map((device) => {
        const unplacedIdx = unplaced.indexOf(device.id);
        const parked = unplacedIdx >= 0;
        const dim = parked || stale.has(device.id) || device.state !== "ready";
        return (
          <OperatorDeviceModel
            key={device.id}
            id={device.id}
            kind={device.kind}
            wMm={device.sizeMm.w}
            hMm={device.sizeMm.h}
            dMm={device.sizeMm.d}
            color={identityColor(device, devices)}
            dim={dim}
            zone={zoneById.get(device.id) ?? "safe"}
            machineAnchorId={machineAnchorId}
            parkedX={parked ? 1.28 : null}
            parkedZ={parked ? -0.45 + unplacedIdx * 0.28 : null}
            draggable={Boolean(sim)}
            isDragging={draggingId === device.id}
            onStartDrag={handleStartDrag}
          />
        );
      })}

      <IndustrialChirpRings
        source={source}
        enabled={!reduced}
        machineAnchorId={machineAnchorId}
      />
    </>
  );
}

function IndustrialLabelProjector() {
  // Must stay at default priority 0: any priority > 0 in R3F disables automatic gl.render().
  useFrame(({ camera, size }) => {
    labels.project(camera, size.width, size.height);
  });
  return null;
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
