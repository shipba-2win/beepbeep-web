"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { CameraControls } from "@react-three/drei";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import CameraControlsImpl from "camera-controls";
import { Plane, Raycaster, Vector2, Vector3 } from "three";
import { HudProbe } from "@/components/scene/HudProbe";
import { LabelProjector } from "@/components/scene/LabelProjector";
import { useMap } from "@/lib/store";
import { colors } from "@/lib/theme";
import type { Point } from "@/lib/solver/layout";
import type { RangingSource } from "@/lib/types";
import { FactoryBackdrop } from "./FactoryBackdrop";
import { IndustrialFloor } from "./IndustrialFloor";
import { IndustrialLighting } from "./IndustrialLighting";
import { IndustrialMachine } from "./IndustrialMachine";
import { IndustrialChirpRings, IndustrialDistanceRulers } from "./IndustrialRulersAndChirps";
import { OperatorDeviceModel } from "./OperatorDeviceModel";
import type { IndustrialSimulator } from "./industrialSimulator";
import type { SafetyEvaluation, SafetyThresholds } from "./safetyEngine";
import { SafetyTethers } from "./SafetyTethers";

const { ACTION } = CameraControlsImpl;
const followTarget = new Vector3();

interface IndustrialSceneProps {
  source: Pick<RangingSource, "subscribeChirps"> | null;
  sim: IndustrialSimulator | null;
  machineAnchorId: string | null;
  safety: SafetyEvaluation;
  thresholds: SafetyThresholds;
  onTelemetry?: (speedPct: number, rpm: number) => void;
}

/**
 * Full 3D Industrial Factory Floor digital twin:
 * Combines BeepBeep's real-scale phone positioning, tilt quaternions, distance rulers & chirps
 * with a reactive industrial workcell that slows down and brakes automatically as operators approach.
 */
export function IndustrialScene({
  source,
  sim,
  machineAnchorId,
  safety,
  thresholds,
  onTelemetry,
}: IndustrialSceneProps) {
  const reduced = usePrefersReducedMotion();
  const select = useMap((s) => s.select);

  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [1.15, 0.92, 1.48], fov: 39, near: 0.05, far: 45 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onPointerMissed={() => select(null)}
    >
      <color attach="background" args={[colors.ink0]} />
      <fog attach="fog" args={[colors.ink0, 3.2, 8.8]} />
      <IndustrialLighting />
      <SceneContents
        source={source}
        sim={sim}
        machineAnchorId={machineAnchorId}
        safety={safety}
        thresholds={thresholds}
        reduced={reduced}
        onTelemetry={onTelemetry}
      />
      {!reduced && (
        <EffectComposer multisampling={4}>
          <Bloom mipmapBlur intensity={0.62} luminanceThreshold={0.68} luminanceSmoothing={0.22} />
        </EffectComposer>
      )}
    </Canvas>
  );
}

function SceneContents({
  source,
  sim,
  machineAnchorId,
  safety,
  thresholds,
  reduced,
  onTelemetry,
}: IndustrialSceneProps & { reduced: boolean }) {
  const snapshot = useMap((s) => s.snapshot);
  const positions = useMap((s) => s.positions);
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

  // Pin the industrial machine workcell strictly at world origin (0, 0).
  const anchorOffset: Point = useMemo(() => {
    if (!machineAnchorId) return { x: 0, z: 0 };
    return positions.get(machineAnchorId) ?? { x: 0, z: 0 };
  }, [machineAnchorId, positions]);

  const zoneById = useMemo(
    () => new Map(safety.operators.map((op) => [op.id, op.zone])),
    [safety.operators],
  );

  // Compute view framing around the workcell and operators
  const frameKey = `${view}|${followed}|${snapshot.devices.length > 0 ? 1 : 0}`;

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const smooth = !reduced;
    const p = followed ? useMap.getState().positions.get(followed) : undefined;
    if (p) {
      const x = (p.x - anchorOffset.x) / 100;
      const z = (p.z - anchorOffset.z) / 100;
      c.setLookAt(x + 0.22, 0.34, z + 0.44, x * 0.5, 0.08, z * 0.5, smooth);
    } else if (view === "top") {
      c.setLookAt(0, 2.35, 0.002, 0, 0, 0, smooth);
    } else if (view === "side") {
      c.setLookAt(0.08, 0.42, 1.85, 0, 0.16, 0, smooth);
    } else {
      // Classic 3/4 industrial control view showing both the robotic workcell and surrounding floor
      c.setLookAt(1.08, 0.94, 1.44, 0.04, 0.12, 0.06, smooth);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameKey, reduced]);

  // Pause camera movement while dragging an operator phone and raycast directly onto y=0 floor plane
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
      // Measure current rotation offset between solved MDS frame and simulator ground truth
      // using another stationary operator, so pointer dragging tracks 1:1 on the floor.
      let angleDiff = 0;
      const currentPositions = useMap.getState().positions;
      const anchor = machineAnchorId ? currentPositions.get(machineAnchorId) ?? { x: 0, z: 0 } : { x: 0, z: 0 };
      const refOp = snapshot.devices.find((d) => !d.isHost && d.id !== id && currentPositions.has(d.id));
      if (refOp) {
        const mdsPos = currentPositions.get(refOp.id);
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
    [sim, machineAnchorId, snapshot.devices],
  );

  useFrame((_, dt) => {
    const c = controls.current;
    if (!c || draggingId) return;
    if (followed) {
      const p = useMap.getState().positions.get(followed);
      if (p) {
        const tx = (p.x - anchorOffset.x) / 100;
        const tz = (p.z - anchorOffset.z) / 100;
        c.getTarget(followTarget);
        if (Math.hypot(followTarget.x - tx, followTarget.z - tz) > 0.025) {
          c.moveTo(tx, 0.06, tz, true);
        }
      }
    } else if (view === "orbit" && !reduced) {
      c.rotate(dt * 0.14, 0, false);
    }
  });

  const operatorDevices = snapshot.devices.filter((d) => d.id !== machineAnchorId && !d.isHost);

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
      <LabelProjector />

      {/* Industrial factory bay floor & architectural backdrop */}
      <IndustrialFloor
        center={[0, 0]}
        stopRadiusCm={thresholds.stopRadiusCm}
        cautionRadiusCm={thresholds.cautionRadiusCm}
        safetyMode={safety.mode}
      />
      <FactoryBackdrop safetyMode={safety.mode} />

      {/* Hero Industrial Robotic Workcell at (0, 0) */}
      <IndustrialMachine safety={safety} reduced={reduced} onTelemetry={onTelemetry} />

      {/* Acoustic pairwise rulers & high-visibility safety proximity tethers */}
      <IndustrialDistanceRulers anchorOffset={anchorOffset} />
      <SafetyTethers operators={safety.operators} anchorOffset={anchorOffset} />

      {/* Operator phones at true physical scale with live 3D orientation */}
      {operatorDevices.map((device) => {
        const unplacedIdx = unplaced.indexOf(device.id);
        return (
          <OperatorDeviceModel
            key={device.id}
            device={device}
            zone={zoneById.get(device.id) ?? "safe"}
            anchorOffset={anchorOffset}
            parked={unplacedIdx >= 0 ? [1.28, -0.45 + unplacedIdx * 0.28] : undefined}
            draggable={Boolean(sim)}
            isDragging={draggingId === device.id}
            onStartDrag={handleStartDrag}
          />
        );
      })}

      {/* Acoustic chirp waves radiating from the machine beacon & phones */}
      <IndustrialChirpRings
        source={source}
        enabled={!reduced}
        anchorOffset={anchorOffset}
        machineAnchorId={machineAnchorId}
      />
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
