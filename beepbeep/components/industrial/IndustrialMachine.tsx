"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PointLight,
  Vector3,
} from "three";
import { labels } from "@/lib/labels";
import { colors } from "@/lib/theme";
import { machineTelemetry } from "./machineTelemetry";
import type { SafetyMode } from "./safetyEngine";

interface IndustrialMachineProps {
  mode: SafetyMode;
  targetSpeedRatio: number;
  targetRpm: number;
  toolActive: boolean;
  stopRadiusCm: number;
  reduced: boolean;
}

const MODE_LIGHT: Record<SafetyMode, string> = {
  normal: colors.signal,
  caution: colors.connecting,
  failsafe: colors.connecting,
  estop: colors.lost,
};

const HALO_Y: Record<SafetyMode, number> = {
  normal: 0.295,
  caution: 0.335,
  failsafe: 0.335,
  estop: 0.375,
};

/**
 * Hero 3D procedural industrial workcell anchored at (0, 0):
 * - 6-axis articulated robotic arm with bold production sweep & instant E-STOP vertical retract
 * - High-contrast CNC rotary saw/milling table so 2400 RPM -> 480 RPM -> 0 RPM braking is unmistakable
 * - Active glowing welding laser + workpiece hot-spot + sparks that extinguish instantly on slowdown/stop
 * - 3-tier Andon stack light tower + translucent safety barrier curtain around the stop perimeter
 * - Shared materials + zero post-processing cost for locked 60 FPS
 */
export const IndustrialMachine = memo(function IndustrialMachine({
  mode,
  targetSpeedRatio,
  targetRpm,
  toolActive,
  stopRadiusCm,
  reduced,
}: IndustrialMachineProps) {
  const turretRef = useRef<Group>(null);
  const lowerArmRef = useRef<Group>(null);
  const upperArmRef = useRef<Group>(null);
  const wristRef = useRef<Group>(null);
  const chuckRef = useRef<Group>(null);
  const beamRef = useRef<Mesh>(null);
  const beamGlowRef = useRef<Mesh>(null);
  const weldSpotRef = useRef<Mesh>(null);
  const sparksRef = useRef<Group>(null);
  const andonLightRef = useRef<PointLight>(null);
  const haloRef = useRef<Mesh>(null);
  const curtainRef = useRef<Mesh>(null);

  const redLampRef = useRef<MeshStandardMaterial>(null);
  const amberLampRef = useRef<MeshStandardMaterial>(null);
  const greenLampRef = useRef<MeshStandardMaterial>(null);

  const speedRef = useRef(1);
  const phaseRef = useRef(0);
  const rpmRef = useRef(2400);
  const estopBlendRef = useRef(0);
  const reportAccRef = useRef(0);

  const mats = useMemo(
    () => ({
      steelDark: new MeshStandardMaterial({ color: "#1c2430", metalness: 0.74, roughness: 0.42 }),
      steelMid: new MeshStandardMaterial({ color: "#293444", metalness: 0.68, roughness: 0.36 }),
      yellowArmor: new MeshStandardMaterial({ color: "#eab308", metalness: 0.32, roughness: 0.34 }),
      chrome: new MeshStandardMaterial({ color: "#b4c0cf", metalness: 0.88, roughness: 0.22 }),
      billet: new MeshStandardMaterial({ color: "#dce4ee", metalness: 0.86, roughness: 0.2 }),
    }),
    [],
  );

  useEffect(() => {
    const anchor = new Vector3(0, 0.5, 0);
    return labels.setAnchor("machine:cell", () => anchor);
  }, []);

  const sparkSeeds = useMemo(
    () =>
      Array.from({ length: 8 }, (_, i) => ({
        angle: (i / 8) * Math.PI * 2 + 0.3,
        speed: 0.78 + (i % 3) * 0.34,
        phase: i * 0.85,
      })),
    [],
  );

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = state.clock.elapsedTime;
    const isEstop = mode === "estop";
    const isWarn = mode === "caution" || mode === "failsafe";

    // Hard emergency braking on E-STOP; controlled deceleration on Caution; smooth ramp on resume.
    const brakeRate = targetSpeedRatio < speedRef.current ? (isEstop ? 18 : 8) : 3.2;
    speedRef.current += (targetSpeedRatio - speedRef.current) * Math.min(1, dt * brakeRate);
    rpmRef.current += (targetRpm - rpmRef.current) * Math.min(1, dt * brakeRate);
    estopBlendRef.current += ((isEstop ? 1 : 0) - estopBlendRef.current) * Math.min(1, dt * (isEstop ? 10 : 3.5));

    if (!reduced) {
      phaseRef.current += dt * speedRef.current * 1.9;
    }
    const p = phaseRef.current;

    // Expressive industrial pick-and-weld work cycle
    const cycleTurret = -0.25 + Math.sin(p) * 0.85;
    const cycleLower = 0.32 + Math.sin(p * 2.0) * 0.26;
    const cycleUpper = -0.82 - Math.cos(p * 2.0) * 0.3;
    const cycleWrist = -0.45 + Math.sin(p * 2.0) * 0.24;

    // Immediate vertical safe-park lock during E-STOP
    const safeTurret = turretRef.current ? turretRef.current.rotation.y : 0;
    const e = estopBlendRef.current;
    if (turretRef.current) {
      const targetY = isEstop ? safeTurret : cycleTurret;
      turretRef.current.rotation.y += (targetY - turretRef.current.rotation.y) * Math.min(1, dt * 10);
    }
    if (lowerArmRef.current) {
      lowerArmRef.current.rotation.z +=
        (cycleLower * (1 - e) - 0.24 * e - lowerArmRef.current.rotation.z) * Math.min(1, dt * 12);
    }
    if (upperArmRef.current) {
      upperArmRef.current.rotation.z +=
        (cycleUpper * (1 - e) - 0.26 * e - upperArmRef.current.rotation.z) * Math.min(1, dt * 12);
    }
    if (wristRef.current) {
      wristRef.current.rotation.z +=
        (cycleWrist * (1 - e) + 0.25 * e - wristRef.current.rotation.z) * Math.min(1, dt * 12);
    }

    // High-contrast spinning rotary chuck/blade (dramatically slows & halts to 0 RPM)
    if (chuckRef.current && !reduced) {
      chuckRef.current.rotation.y += dt * (rpmRef.current / 2400) * 22;
    }

    // Active laser/welding beam + workpiece glow + sparks (extinguish instantly outside Normal 100%)
    const workingPhase = Math.sin(p) > -0.05;
    const showTool = toolActive && speedRef.current > 0.72 && workingPhase && !reduced;
    if (beamRef.current) {
      beamRef.current.visible = showTool;
      if (showTool) {
        const flicker = 0.85 + 0.3 * Math.sin(t * 50);
        beamRef.current.scale.set(flicker, 1, flicker);
      }
    }
    if (beamGlowRef.current) {
      beamGlowRef.current.visible = showTool;
      if (showTool) {
        const flicker = 0.9 + 0.25 * Math.sin(t * 42);
        beamGlowRef.current.scale.set(flicker, 1, flicker);
      }
    }
    if (weldSpotRef.current) {
      weldSpotRef.current.visible = showTool;
      if (showTool) {
        weldSpotRef.current.scale.setScalar(0.85 + 0.35 * Math.sin(t * 36));
      }
    }
    if (sparksRef.current) {
      sparksRef.current.visible = showTool;
      if (showTool) {
        sparksRef.current.children.forEach((child, i) => {
          const seed = sparkSeeds[i];
          const life = (t * 3.8 * seed.speed + seed.phase) % 1;
          const r = life * 0.068;
          const y = Math.sin(life * Math.PI) * 0.042 - life * 0.015;
          child.position.set(Math.cos(seed.angle) * r, y, Math.sin(seed.angle) * r);
          child.scale.setScalar(Math.max(0.01, 1 - life));
        });
      }
    }

    // Andon signal tower strobe + volumetric additive glow halo
    const redPulse = isEstop ? (reduced ? 2.2 : 0.4 + 2.4 * (0.5 + 0.5 * Math.sin(t * 12))) : 0.08;
    const amberPulse = isWarn ? (reduced ? 1.8 : 0.45 + 1.6 * (0.5 + 0.5 * Math.sin(t * 5.5))) : 0.08;
    const greenGlow = mode === "normal" ? 1.9 : 0.08;

    if (redLampRef.current) redLampRef.current.emissiveIntensity = redPulse;
    if (amberLampRef.current) amberLampRef.current.emissiveIntensity = amberPulse;
    if (greenLampRef.current) greenLampRef.current.emissiveIntensity = greenGlow;

    const haloIntensity = isEstop
      ? 0.28 + 0.4 * (0.5 + 0.5 * Math.sin(t * 12))
      : isWarn
        ? 0.22 + 0.24 * (0.5 + 0.5 * Math.sin(t * 5.5))
        : 0.28;

    if (haloRef.current) {
      (haloRef.current.material as MeshBasicMaterial).opacity = haloIntensity;
      haloRef.current.scale.setScalar(isEstop ? 1.1 + haloIntensity * 0.65 : 1.05);
    }

    // Translucent 3D Safety Light Curtain barrier rising around the stop perimeter on Caution/E-STOP
    if (curtainRef.current) {
      curtainRef.current.visible = isEstop || isWarn;
      if (isEstop || isWarn) {
        const mat = curtainRef.current.material as MeshBasicMaterial;
        mat.opacity = isEstop
          ? 0.14 + 0.14 * (0.5 + 0.5 * Math.sin(t * 10))
          : 0.08 + 0.06 * (0.5 + 0.5 * Math.sin(t * 4.5));
      }
    }

    if (andonLightRef.current) {
      andonLightRef.current.color.set(MODE_LIGHT[mode]);
      andonLightRef.current.intensity = haloIntensity * 2.5;
    }

    reportAccRef.current += dt;
    if (reportAccRef.current >= 0.08) {
      reportAccRef.current = 0;
      machineTelemetry.set(speedRef.current * 100, rpmRef.current);
    }
  });

  const beaconColor = MODE_LIGHT[mode];
  const stopR = stopRadiusCm / 100;

  return (
    <group position={[0, 0, 0]}>
      {/* Bolted Heavy Cast-Steel Workcell Baseplate */}
      <mesh position={[0, 0.012, 0]} material={mats.steelDark}>
        <boxGeometry args={[0.36, 0.024, 0.36]} />
      </mesh>
      <mesh position={[0, 0.027, 0]} material={mats.steelMid}>
        <boxGeometry args={[0.32, 0.008, 0.32]} />
      </mesh>

      {/* Translucent Safety Light Curtain rising around the critical perimeter when breached */}
      <mesh ref={curtainRef} position={[0, 0.055, 0]} visible={false}>
        <cylinderGeometry args={[stopR, stopR, 0.11, 48, 1, true]} />
        <meshBasicMaterial
          color={beaconColor}
          transparent
          opacity={0.18}
          side={DoubleSide}
          blending={AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Integrated BeepBeep Acoustic Beacon Module */}
      <group position={[0, 0.024, 0.17]}>
        <mesh material={mats.steelDark}>
          <boxGeometry args={[0.095, 0.028, 0.032]} />
        </mesh>
        <mesh position={[0, 0.002, 0.017]}>
          <boxGeometry args={[0.072, 0.008, 0.003]} />
          <meshBasicMaterial color={beaconColor} toneMapped={false} />
        </mesh>
      </group>

      {/* === 6-AXIS ARTICULATED INDUSTRIAL ROBOTIC ARM === */}
      <group position={[-0.04, 0.031, -0.02]}>
        <mesh position={[0, 0.032, 0]} material={mats.steelDark}>
          <cylinderGeometry args={[0.064, 0.074, 0.064, 16]} />
        </mesh>
        <mesh position={[0, 0.066, 0]} material={mats.yellowArmor}>
          <cylinderGeometry args={[0.066, 0.066, 0.01, 16]} />
        </mesh>

        {/* Axis 1: Rotating Base Turret */}
        <group ref={turretRef} position={[0, 0.072, 0]}>
          <mesh position={[0, 0.036, 0]} material={mats.yellowArmor}>
            <cylinderGeometry args={[0.058, 0.062, 0.072, 16]} />
          </mesh>
          <mesh position={[-0.036, 0.048, 0]} material={mats.steelDark}>
            <boxGeometry args={[0.068, 0.066, 0.074]} />
          </mesh>
          <mesh position={[0.015, 0.075, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.steelDark}>
            <cylinderGeometry args={[0.032, 0.032, 0.09, 14]} />
          </mesh>

          {/* Axis 2: Lower Articulated Boom */}
          <group ref={lowerArmRef} position={[0.015, 0.078, 0]}>
            <mesh position={[0, 0.092, 0]} material={mats.yellowArmor}>
              <boxGeometry args={[0.048, 0.184, 0.054]} />
            </mesh>
            {[-0.033, 0.033].map((zOff) => (
              <mesh key={zOff} position={[-0.022, 0.08, zOff]} rotation={[0, 0, -0.1]} material={mats.chrome}>
                <cylinderGeometry args={[0.007, 0.007, 0.15, 10]} />
              </mesh>
            ))}

            <mesh position={[0, 0.184, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.steelDark}>
              <cylinderGeometry args={[0.03, 0.03, 0.08, 14]} />
            </mesh>
            <mesh position={[0, 0.184, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.chrome}>
              <cylinderGeometry args={[0.018, 0.018, 0.086, 12]} />
            </mesh>

            {/* Axis 3: Upper Forearm */}
            <group ref={upperArmRef} position={[0, 0.184, 0]}>
              <mesh position={[0.088, 0, 0]} rotation={[0, 0, -Math.PI / 2]} material={mats.yellowArmor}>
                <cylinderGeometry args={[0.022, 0.028, 0.176, 12]} />
              </mesh>
              <mesh position={[-0.035, 0.006, 0]} material={mats.steelDark}>
                <boxGeometry args={[0.07, 0.046, 0.05]} />
              </mesh>

              {/* Axis 4-6: Wrist & Active Welding / Cutting Head */}
              <group ref={wristRef} position={[0.176, 0, 0]}>
                <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.steelMid}>
                  <cylinderGeometry args={[0.021, 0.021, 0.05, 12]} />
                </mesh>
                {/* Prominent safety status collar on wrist */}
                <mesh position={[0.027, -0.01, 0]} rotation={[0, 0, -Math.PI / 2]}>
                  <cylinderGeometry args={[0.018, 0.018, 0.015, 14]} />
                  <meshBasicMaterial color={beaconColor} toneMapped={false} />
                </mesh>
                <mesh position={[0.038, -0.044, 0]} rotation={[0, 0, 0.25]} material={mats.chrome}>
                  <cylinderGeometry args={[0.014, 0.0065, 0.068, 12]} />
                </mesh>

                {/* Active plasma/laser beam + outer additive glow sheath */}
                <mesh ref={beamRef} position={[0.048, -0.108, 0]} rotation={[0, 0, 0.25]} visible={false}>
                  <cylinderGeometry args={[0.0028, 0.0052, 0.076, 8]} />
                  <meshBasicMaterial color="#fef08a" transparent opacity={0.96} toneMapped={false} />
                </mesh>
                <mesh ref={beamGlowRef} position={[0.048, -0.108, 0]} rotation={[0, 0, 0.25]} visible={false}>
                  <cylinderGeometry args={[0.0085, 0.014, 0.078, 8]} />
                  <meshBasicMaterial
                    color="#f59e0b"
                    transparent
                    opacity={0.42}
                    blending={AdditiveBlending}
                    depthWrite={false}
                    toneMapped={false}
                  />
                </mesh>
                <mesh ref={weldSpotRef} position={[0.056, -0.142, 0]} visible={false}>
                  <sphereGeometry args={[0.016, 10, 10]} />
                  <meshBasicMaterial
                    color="#fbbf24"
                    transparent
                    opacity={0.75}
                    blending={AdditiveBlending}
                    depthWrite={false}
                    toneMapped={false}
                  />
                </mesh>

                <group ref={sparksRef} position={[0.056, -0.142, 0]} visible={false}>
                  {sparkSeeds.map((_, idx) => (
                    <mesh key={idx}>
                      <sphereGeometry args={[0.0042, 6, 6]} />
                      <meshBasicMaterial color="#fde047" toneMapped={false} />
                    </mesh>
                  ))}
                </group>
              </group>
            </group>
          </group>
        </group>
      </group>

      {/* === HIGH-CONTRAST CNC ROTARY CHUCK & SAW BLADES === */}
      <group position={[0.108, 0.031, 0.056]}>
        <mesh position={[0, 0.036, 0]} material={mats.steelDark}>
          <cylinderGeometry args={[0.062, 0.07, 0.072, 16]} />
        </mesh>
        <group ref={chuckRef} position={[0, 0.076, 0]}>
          <mesh material={mats.chrome}>
            <cylinderGeometry args={[0.056, 0.058, 0.016, 16]} />
          </mesh>
          {/* High-contrast spinning radial blades so RPM slowdown/halt is instantly visible */}
          {[0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2].map((ang, i) => (
            <mesh
              key={ang}
              position={[Math.cos(ang) * 0.036, 0.014, Math.sin(ang) * 0.036]}
              rotation={[0, -ang, 0]}
              material={i % 2 === 0 ? mats.yellowArmor : mats.steelDark}
            >
              <boxGeometry args={[0.034, 0.014, 0.014]} />
            </mesh>
          ))}
          <mesh position={[0, 0.024, 0]} material={mats.billet}>
            <cylinderGeometry args={[0.024, 0.024, 0.028, 14]} />
          </mesh>
          <mesh position={[0.02, 0.039, 0]} material={mats.yellowArmor}>
            <boxGeometry args={[0.018, 0.005, 0.008]} />
          </mesh>
        </group>
      </group>

      {/* === 3-TIER INDUSTRIAL ANDON SIGNAL TOWER === */}
      <group position={[-0.145, 0.031, -0.145]}>
        <mesh position={[0, 0.01, 0]} material={mats.steelDark}>
          <cylinderGeometry args={[0.024, 0.028, 0.02, 12]} />
        </mesh>
        <mesh position={[0, 0.145, 0]} material={mats.chrome}>
          <cylinderGeometry args={[0.0085, 0.0085, 0.26, 10]} />
        </mesh>
        <mesh position={[0, 0.295, 0]}>
          <cylinderGeometry args={[0.022, 0.022, 0.038, 14]} />
          <meshStandardMaterial
            ref={greenLampRef}
            color="#263814"
            emissive={colors.signal}
            emissiveIntensity={1.8}
            roughness={0.22}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0, 0.335, 0]}>
          <cylinderGeometry args={[0.022, 0.022, 0.038, 14]} />
          <meshStandardMaterial
            ref={amberLampRef}
            color="#3d2c0f"
            emissive={colors.connecting}
            emissiveIntensity={0.08}
            roughness={0.22}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0, 0.375, 0]}>
          <cylinderGeometry args={[0.022, 0.022, 0.038, 14]} />
          <meshStandardMaterial
            ref={redLampRef}
            color="#3f1714"
            emissive={colors.lost}
            emissiveIntensity={0.08}
            roughness={0.22}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0, 0.398, 0]} material={mats.steelDark}>
          <cylinderGeometry args={[0.021, 0.023, 0.01, 14]} />
        </mesh>

        {/* Zero-postprocessing additive glow aura around the active Andon lamp */}
        <mesh ref={haloRef} position={[0, HALO_Y[mode], 0]}>
          <sphereGeometry args={[0.072, 12, 12]} />
          <meshBasicMaterial
            color={beaconColor}
            transparent
            opacity={0.3}
            blending={AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>

        <pointLight ref={andonLightRef} position={[0, 0.36, 0]} distance={1.8} decay={2} intensity={0.65} color={beaconColor} />
      </group>
    </group>
  );
});
