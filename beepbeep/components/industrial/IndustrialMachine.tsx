"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Group, Mesh, MeshStandardMaterial, PointLight, Vector3 } from "three";
import { labels } from "@/lib/labels";
import { colors } from "@/lib/theme";
import type { SafetyEvaluation, SafetyMode } from "./safetyEngine";

interface IndustrialMachineProps {
  safety: SafetyEvaluation;
  reduced: boolean;
  /** Optional live readout callback throttled for HUD RPM/speed bar if desired. */
  onTelemetry?: (speedPct: number, rpm: number) => void;
}

const MODE_LIGHT: Record<SafetyMode, string> = {
  normal: colors.signal,
  caution: colors.connecting,
  failsafe: colors.connecting,
  estop: colors.lost,
};

/**
 * Hero 3D procedural industrial workcell anchored at (0, 0):
 * - Heavy bolted steel baseplate + integrated BeepBeep acoustic transceiver beacon
 * - 6-axis articulated industrial robotic arm with hydraulic actuators & laser/spindle head
 * - High-speed CNC rotary chuck & machined workpiece
 * - 3-tier industrial Andon stack light tower (Green / Amber / Red) with live scene light
 *
 * Kinematics respond physically to BeepBeep proximity safety state:
 * - normal:   100% production cycle, 2400 RPM chuck, active welding/laser head + sparks
 * - caution:  25% collaborative slow speed, 480 RPM, tool switched to standby, amber Andon
 * - failsafe: 20% fail-safe crawl while signal is degraded, amber strobe
 * - estop:    Immediate brake lock (0 RPM), tool locked OFF, arm retracts to elevated safe park, red strobe
 */
export function IndustrialMachine({ safety, reduced, onTelemetry }: IndustrialMachineProps) {
  const turretRef = useRef<Group>(null);
  const lowerArmRef = useRef<Group>(null);
  const upperArmRef = useRef<Group>(null);
  const wristRef = useRef<Group>(null);
  const chuckRef = useRef<Group>(null);
  const beamRef = useRef<Mesh>(null);
  const sparksRef = useRef<Group>(null);
  const andonLightRef = useRef<PointLight>(null);

  const redLampRef = useRef<MeshStandardMaterial>(null);
  const amberLampRef = useRef<MeshStandardMaterial>(null);
  const greenLampRef = useRef<MeshStandardMaterial>(null);

  // Smooth kinematic state carried across frames
  const speedRef = useRef(1);
  const phaseRef = useRef(0);
  const rpmRef = useRef(2400);
  const estopBlendRef = useRef(0);
  const reportAccRef = useRef(0);

  // Register floating DOM tag anchor above the Andon tower
  useEffect(() => {
    const anchor = new Vector3(0, 0.49, 0);
    return labels.setAnchor("machine:cell", () => anchor);
  }, []);

  const sparkSeeds = useMemo(
    () =>
      Array.from({ length: 8 }, (_, i) => ({
        angle: (i / 8) * Math.PI * 2 + 0.3,
        speed: 0.7 + (i % 3) * 0.35,
        phase: i * 0.85,
      })),
    [],
  );

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = state.clock.elapsedTime;
    const isEstop = safety.mode === "estop";
    const isWarn = safety.mode === "caution" || safety.mode === "failsafe";

    // Fast mechanical safety braking on E-STOP / caution; smooth PLC acceleration ramp on resume.
    const brakeRate = safety.targetSpeedRatio < speedRef.current ? (isEstop ? 14 : 7) : 2.8;
    speedRef.current += (safety.targetSpeedRatio - speedRef.current) * Math.min(1, dt * brakeRate);
    rpmRef.current += (safety.targetRpm - rpmRef.current) * Math.min(1, dt * brakeRate);
    estopBlendRef.current += ((isEstop ? 1 : 0) - estopBlendRef.current) * Math.min(1, dt * (isEstop ? 8 : 3));

    if (!reduced) {
      phaseRef.current += dt * speedRef.current * 1.45;
    }
    const p = phaseRef.current;

    // 1. Articulated robotic arm work cycle (sweeps between CNC chuck and conveyor feed)
    const cycleTurret = -0.32 + Math.sin(p) * 0.72;
    const cycleLower = 0.28 + Math.sin(p * 2.0) * 0.22;
    const cycleUpper = -0.78 - Math.cos(p * 2.0) * 0.26;
    const cycleWrist = -0.45 + Math.sin(p * 2.0) * 0.2;

    // Safe elevated retracted posture during E-STOP
    const safeTurret = turretRef.current ? turretRef.current.rotation.y : 0;
    const safeLower = -0.18;
    const safeUpper = -0.32;
    const safeWrist = 0.2;

    const e = estopBlendRef.current;
    if (turretRef.current) {
      const targetY = isEstop ? safeTurret : cycleTurret;
      turretRef.current.rotation.y += (targetY - turretRef.current.rotation.y) * Math.min(1, dt * 8);
    }
    if (lowerArmRef.current) {
      const targetZ = cycleLower * (1 - e) + safeLower * e;
      lowerArmRef.current.rotation.z += (targetZ - lowerArmRef.current.rotation.z) * Math.min(1, dt * 10);
    }
    if (upperArmRef.current) {
      const targetZ = cycleUpper * (1 - e) + safeUpper * e;
      upperArmRef.current.rotation.z += (targetZ - upperArmRef.current.rotation.z) * Math.min(1, dt * 10);
    }
    if (wristRef.current) {
      const targetZ = cycleWrist * (1 - e) + safeWrist * e;
      wristRef.current.rotation.z += (targetZ - wristRef.current.rotation.z) * Math.min(1, dt * 10);
    }

    // 2. High-speed CNC rotary chuck rotation (directly reflects current RPM)
    if (chuckRef.current && !reduced) {
      chuckRef.current.rotation.y += dt * (rpmRef.current / 2400) * 18;
    }

    // 3. Laser/Welding machining beam & sparks (ONLY active in normal production when close to workpiece)
    const workingPhase = Math.sin(p) > 0.15;
    const showTool = safety.toolActive && speedRef.current > 0.72 && workingPhase && !reduced;
    if (beamRef.current) {
      beamRef.current.visible = showTool;
      if (showTool) {
        const flicker = 0.85 + 0.3 * Math.sin(t * 48);
        beamRef.current.scale.set(flicker, 1, flicker);
      }
    }
    if (sparksRef.current) {
      sparksRef.current.visible = showTool;
      if (showTool) {
        sparksRef.current.children.forEach((child, i) => {
          const seed = sparkSeeds[i];
          const life = (t * 3.4 * seed.speed + seed.phase) % 1;
          const r = life * 0.055;
          const y = Math.sin(life * Math.PI) * 0.032 - life * 0.015;
          child.position.set(Math.cos(seed.angle) * r, y, Math.sin(seed.angle) * r);
          const s = Math.max(0.01, 1 - life);
          child.scale.setScalar(s);
        });
      }
    }

    // 4. Industrial Andon Stack Light beacon lamps & live scene pointLight
    const redPulse = isEstop ? (reduced ? 1.8 : 0.4 + 2.2 * (0.5 + 0.5 * Math.sin(t * 11))) : 0.05;
    const amberPulse = isWarn ? (reduced ? 1.6 : 0.5 + 1.5 * (0.5 + 0.5 * Math.sin(t * 5.2))) : 0.05;
    const greenGlow = safety.mode === "normal" ? 1.8 : 0.05;

    if (redLampRef.current) redLampRef.current.emissiveIntensity = redPulse;
    if (amberLampRef.current) amberLampRef.current.emissiveIntensity = amberPulse;
    if (greenLampRef.current) greenLampRef.current.emissiveIntensity = greenGlow;

    if (andonLightRef.current) {
      andonLightRef.current.color.set(MODE_LIGHT[safety.mode]);
      andonLightRef.current.intensity = isEstop
        ? 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 11))
        : isWarn
          ? 0.4 + 0.3 * (0.5 + 0.5 * Math.sin(t * 5.2))
          : 0.45;
    }

    // 5. Throttled live telemetry callback for the HUD (~12 Hz)
    if (onTelemetry) {
      reportAccRef.current += dt;
      if (reportAccRef.current >= 0.08) {
        reportAccRef.current = 0;
        onTelemetry(Math.round(speedRef.current * 100), Math.round(rpmRef.current));
      }
    }
  });

  const beaconColor = MODE_LIGHT[safety.mode];

  return (
    <group position={[0, 0, 0]}>
      {/* Bolted Heavy Cast-Steel Workcell Baseplate */}
      <mesh position={[0, 0.012, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.35, 0.024, 0.35]} />
        <meshStandardMaterial color="#181e28" metalness={0.78} roughness={0.44} />
      </mesh>
      {/* Chamfered top steel deck */}
      <mesh position={[0, 0.027, 0]}>
        <boxGeometry args={[0.31, 0.008, 0.31]} />
        <meshStandardMaterial color="#232c3a" metalness={0.72} roughness={0.38} />
      </mesh>
      {/* Corner anchor bolts */}
      {[-0.145, 0.145].map((bx) =>
        [-0.145, 0.145].map((bz) => (
          <mesh key={`bolt-${bx}-${bz}`} position={[bx, 0.028, bz]}>
            <cylinderGeometry args={[0.009, 0.009, 0.01, 6]} />
            <meshStandardMaterial color="#7f8a99" metalness={0.9} roughness={0.28} />
          </mesh>
        )),
      )}

      {/* Integrated BeepBeep Acoustic Beacon Module on front edge of baseplate */}
      <group position={[0, 0.024, 0.165]}>
        <mesh>
          <boxGeometry args={[0.09, 0.026, 0.032]} />
          <meshStandardMaterial color="#11161e" metalness={0.65} roughness={0.38} />
        </mesh>
        {/* Status LED lightbar on beacon */}
        <mesh position={[0, 0.002, 0.017]}>
          <boxGeometry args={[0.068, 0.006, 0.003]} />
          <meshBasicMaterial color={beaconColor} toneMapped={false} />
        </mesh>
      </group>

      {/* === 6-AXIS ARTICULATED INDUSTRIAL ROBOTIC ARM === */}
      <group position={[-0.04, 0.031, -0.02]}>
        {/* Stationary pedestal riser */}
        <mesh position={[0, 0.032, 0]}>
          <cylinderGeometry args={[0.062, 0.072, 0.064, 24]} />
          <meshStandardMaterial color="#1b222d" metalness={0.78} roughness={0.42} />
        </mesh>
        {/* Industrial safety collar */}
        <mesh position={[0, 0.066, 0]}>
          <cylinderGeometry args={[0.064, 0.064, 0.01, 24]} />
          <meshStandardMaterial color="#dfa016" metalness={0.35} roughness={0.42} />
        </mesh>

        {/* Axis 1: Rotating Base Turret */}
        <group ref={turretRef} position={[0, 0.072, 0]}>
          <mesh position={[0, 0.036, 0]}>
            <cylinderGeometry args={[0.056, 0.06, 0.072, 24]} />
            <meshStandardMaterial color="#dfa016" metalness={0.38} roughness={0.36} />
          </mesh>
          {/* Turret counterweight & servo housing */}
          <mesh position={[-0.036, 0.048, 0]}>
            <boxGeometry args={[0.065, 0.064, 0.072]} />
            <meshStandardMaterial color="#1e2531" metalness={0.72} roughness={0.42} />
          </mesh>
          {/* Shoulder clevis ears */}
          <mesh position={[0.015, 0.075, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.032, 0.032, 0.088, 20]} />
            <meshStandardMaterial color="#1a202a" metalness={0.8} roughness={0.36} />
          </mesh>

          {/* Axis 2: Lower Articulated Boom */}
          <group ref={lowerArmRef} position={[0.015, 0.078, 0]}>
            {/* Main yellow lower boom spar */}
            <mesh position={[0, 0.088, 0]}>
              <boxGeometry args={[0.046, 0.175, 0.052]} />
              <meshStandardMaterial color="#e5a618" metalness={0.35} roughness={0.35} />
            </mesh>
            {/* Brushed steel hydraulic cylinder side rods */}
            {[-0.032, 0.032].map((zOff) => (
              <mesh key={zOff} position={[-0.022, 0.078, zOff]} rotation={[0, 0, -0.1]}>
                <cylinderGeometry args={[0.007, 0.007, 0.145, 12]} />
                <meshStandardMaterial color="#b9c3cf" metalness={0.92} roughness={0.2} />
              </mesh>
            ))}

            {/* Elbow servo drum */}
            <mesh position={[0, 0.176, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.029, 0.029, 0.078, 20]} />
              <meshStandardMaterial color="#1c232e" metalness={0.82} roughness={0.35} />
            </mesh>
            {/* Elbow chrome endcaps */}
            {[-0.041, 0.041].map((zOff) => (
              <mesh key={zOff} position={[0, 0.176, zOff]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.018, 0.018, 0.006, 16]} />
                <meshStandardMaterial color="#8f9aa8" metalness={0.9} roughness={0.24} />
              </mesh>
            ))}

            {/* Axis 3: Upper Forearm */}
            <group ref={upperArmRef} position={[0, 0.176, 0]}>
              <mesh position={[0.085, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
                <cylinderGeometry args={[0.021, 0.027, 0.17, 16]} />
                <meshStandardMaterial color="#e5a618" metalness={0.36} roughness={0.35} />
              </mesh>
              {/* Rear forearm motor pack */}
              <mesh position={[-0.035, 0.006, 0]}>
                <boxGeometry args={[0.068, 0.044, 0.048]} />
                <meshStandardMaterial color="#1d2430" metalness={0.75} roughness={0.42} />
              </mesh>

              {/* Axis 4-6: Wrist & Machining / Welding Head */}
              <group ref={wristRef} position={[0.17, 0, 0]}>
                {/* Wrist servo gimbal */}
                <mesh rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.02, 0.02, 0.048, 16]} />
                  <meshStandardMaterial color="#252e3c" metalness={0.82} roughness={0.32} />
                </mesh>
                {/* Safety brake status collar on wrist */}
                <mesh position={[0.026, -0.01, 0]} rotation={[0, 0, -Math.PI / 2]}>
                  <cylinderGeometry args={[0.017, 0.017, 0.012, 18]} />
                  <meshBasicMaterial color={beaconColor} toneMapped={false} />
                </mesh>
                {/* Tool spindle / welding nozzle pointing downward */}
                <mesh position={[0.038, -0.042, 0]} rotation={[0, 0, 0.25]}>
                  <cylinderGeometry args={[0.013, 0.006, 0.065, 16]} />
                  <meshStandardMaterial color="#9aa6b5" metalness={0.92} roughness={0.22} />
                </mesh>

                {/* Active plasma / laser cutting beam (visible only in Normal 100% mode) */}
                <mesh ref={beamRef} position={[0.048, -0.105, 0]} rotation={[0, 0, 0.25]} visible={false}>
                  <cylinderGeometry args={[0.0022, 0.0045, 0.072, 10]} />
                  <meshBasicMaterial color="#fbbf24" transparent opacity={0.92} toneMapped={false} />
                </mesh>

                {/* Animated machining sparks */}
                <group ref={sparksRef} position={[0.055, -0.135, 0]} visible={false}>
                  {sparkSeeds.map((_, idx) => (
                    <mesh key={idx}>
                      <sphereGeometry args={[0.0035, 6, 6]} />
                      <meshBasicMaterial color="#fde047" toneMapped={false} />
                    </mesh>
                  ))}
                </group>
              </group>
            </group>
          </group>
        </group>
      </group>

      {/* === HIGH-SPEED CNC ROTARY CHUCK & WORKPIECE === */}
      <group position={[0.105, 0.031, 0.055]}>
        {/* Pedestal housing */}
        <mesh position={[0, 0.035, 0]}>
          <cylinderGeometry args={[0.058, 0.066, 0.07, 24]} />
          <meshStandardMaterial color="#1b222c" metalness={0.75} roughness={0.44} />
        </mesh>
        {/* Rotating 3-jaw chuck + aluminum workpiece */}
        <group ref={chuckRef} position={[0, 0.075, 0]}>
          <mesh>
            <cylinderGeometry args={[0.05, 0.052, 0.016, 24]} />
            <meshStandardMaterial color="#7d8999" metalness={0.88} roughness={0.26} />
          </mesh>
          {/* 3 radial jaws so rotation speed is immediately visible! */}
          {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((ang) => (
            <mesh key={ang} position={[Math.cos(ang) * 0.033, 0.013, Math.sin(ang) * 0.033]} rotation={[0, -ang, 0]}>
              <boxGeometry args={[0.024, 0.014, 0.013]} />
              <meshStandardMaterial color="#273140" metalness={0.8} roughness={0.35} />
            </mesh>
          ))}
          {/* Machined cylindrical billet with visual notch */}
          <mesh position={[0, 0.022, 0]}>
            <cylinderGeometry args={[0.022, 0.022, 0.028, 20]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
          </mesh>
          <mesh position={[0.018, 0.036, 0]}>
            <boxGeometry args={[0.012, 0.004, 0.006]} />
            <meshStandardMaterial color="#e5a618" roughness={0.4} />
          </mesh>
        </group>
      </group>

      {/* === 3-TIER INDUSTRIAL ANDON SIGNAL TOWER === */}
      <group position={[-0.14, 0.031, -0.14]}>
        {/* Steel mounting base & mast */}
        <mesh position={[0, 0.01, 0]}>
          <cylinderGeometry args={[0.024, 0.028, 0.02, 16]} />
          <meshStandardMaterial color="#1a212b" metalness={0.75} roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.145, 0]}>
          <cylinderGeometry args={[0.0085, 0.0085, 0.26, 14]} />
          <meshStandardMaterial color="#9aa6b5" metalness={0.9} roughness={0.25} />
        </mesh>
        {/* Bottom lamp: VERDE (Normal 100%) */}
        <mesh position={[0, 0.295, 0]}>
          <cylinderGeometry args={[0.021, 0.021, 0.038, 20]} />
          <meshStandardMaterial
            ref={greenLampRef}
            color="#263814"
            emissive={colors.signal}
            emissiveIntensity={1.6}
            roughness={0.25}
            toneMapped={false}
          />
        </mesh>
        {/* Middle lamp: ÁMBAR (Caution / Fail-Safe) */}
        <mesh position={[0, 0.335, 0]}>
          <cylinderGeometry args={[0.021, 0.021, 0.038, 20]} />
          <meshStandardMaterial
            ref={amberLampRef}
            color="#3d2c0f"
            emissive={colors.connecting}
            emissiveIntensity={0.05}
            roughness={0.25}
            toneMapped={false}
          />
        </mesh>
        {/* Top lamp: ROJO (E-STOP / Safe Stop) */}
        <mesh position={[0, 0.375, 0]}>
          <cylinderGeometry args={[0.021, 0.021, 0.038, 20]} />
          <meshStandardMaterial
            ref={redLampRef}
            color="#3f1714"
            emissive={colors.lost}
            emissiveIntensity={0.05}
            roughness={0.25}
            toneMapped={false}
          />
        </mesh>
        {/* Top cap */}
        <mesh position={[0, 0.398, 0]}>
          <cylinderGeometry args={[0.02, 0.022, 0.01, 20]} />
          <meshStandardMaterial color="#151a22" metalness={0.7} roughness={0.4} />
        </mesh>
        {/* Dynamic local beacon illumination */}
        <pointLight ref={andonLightRef} position={[0, 0.36, 0]} distance={1.6} decay={2} intensity={0.45} color={colors.signal} />
      </group>
    </group>
  );
}
