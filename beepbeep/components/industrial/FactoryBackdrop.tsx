"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { Mesh } from "three";
import { colors } from "@/lib/theme";
import type { SafetyMode } from "./safetyEngine";

const SAFETY_LED: Record<SafetyMode, string> = {
  normal: colors.signal,
  caution: colors.connecting,
  failsafe: colors.connecting,
  estop: colors.lost,
};

interface FactoryBackdropProps {
  safetyMode: SafetyMode;
}

/**
 * Surrounding 3D manufacturing hall environment ("fondo industrial"):
 * structural steel I-beams, overhead gantry trusses & high-bay lights, rear corrugated steel
 * bay wall with yellow safety stripe, PLC electrical cabinet, guard bollards, and distant pallet racking.
 */
export function FactoryBackdrop({ safetyMode }: FactoryBackdropProps) {
  const ledColor = SAFETY_LED[safetyMode];

  return (
    <group>
      {/* Structural I-Beam factory columns along left & right bay perimeter */}
      {[-2.25, 2.25].map((x) =>
        [-1.85, -0.45, 0.95].map((z) => (
          <SteelColumn key={`col-${x}-${z}`} position={[x, 0, z]} />
        )),
      )}

      {/* Overhead gantry steel trusses + industrial high-bay LED luminaires */}
      {[-1.85, -0.45, 0.95].map((z) => (
        <OverheadTruss key={`truss-${z}`} z={z} />
      ))}

      {/* Longitudinal overhead crane rails */}
      {[-1.35, 1.35].map((x) => (
        <mesh key={`rail-${x}`} position={[x, 1.62, -0.45]}>
          <boxGeometry args={[0.06, 0.09, 3.6]} />
          <meshStandardMaterial color="#1d2430" metalness={0.75} roughness={0.45} />
        </mesh>
      ))}

      {/* Rear factory bay corrugated steel wall & industrial safety band */}
      <group position={[0, 0, -1.96]}>
        <mesh position={[0, 0.92, 0]}>
          <boxGeometry args={[5.4, 1.84, 0.06]} />
          <meshStandardMaterial color="#11161f" metalness={0.55} roughness={0.75} />
        </mesh>
        {/* Architectural wall ribs */}
        {Array.from({ length: 19 }, (_, i) => -2.25 + i * 0.25).map((rx) => (
          <mesh key={`rib-${rx}`} position={[rx, 0.92, 0.036]}>
            <boxGeometry args={[0.035, 1.84, 0.02]} />
            <meshStandardMaterial color="#171e29" metalness={0.6} roughness={0.65} />
          </mesh>
        ))}
        {/* Industrial safety yellow horizontal wall band */}
        <mesh position={[0, 0.36, 0.048]}>
          <boxGeometry args={[4.6, 0.045, 0.008]} />
          <meshStandardMaterial color="#c99316" metalness={0.25} roughness={0.55} />
        </mesh>
      </group>

      {/* Rear workcell safety guard rails & yellow steel bollards */}
      <GuardRail position={[-0.55, 0, -1.06]} length={1.1} />
      <GuardRail position={[0.78, 0, -1.06]} length={1.25} />
      <SafetyBollard position={[-1.48, 0, -1.06]} />
      <SafetyBollard position={[1.48, 0, -1.06]} />
      <SafetyBollard position={[-1.48, 0, 1.25]} />
      <SafetyBollard position={[1.48, 0, 1.25]} />

      {/* PLC Electrical Control Cabinet behind left rear of workcell */}
      <PlcCabinet position={[-1.12, 0, -1.48]} ledColor={ledColor} safetyMode={safetyMode} />

      {/* Distant industrial pallet storage rack on far right rear */}
      <PalletRack position={[1.52, 0, -1.52]} />
    </group>
  );
}

function SteelColumn({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      {/* Concrete plinth */}
      <mesh position={[0, 0.045, 0]}>
        <boxGeometry args={[0.24, 0.09, 0.24]} />
        <meshStandardMaterial color="#202631" roughness={0.88} metalness={0.1} />
      </mesh>
      {/* Yellow safety bumper base */}
      <mesh position={[0, 0.16, 0]}>
        <boxGeometry args={[0.17, 0.15, 0.17]} />
        <meshStandardMaterial color="#ca9314" roughness={0.5} metalness={0.25} />
      </mesh>
      {/* I-Beam flanges & web */}
      <mesh position={[0, 0.98, 0]}>
        <boxGeometry args={[0.13, 1.65, 0.025]} />
        <meshStandardMaterial color="#1a212c" metalness={0.78} roughness={0.44} />
      </mesh>
      <mesh position={[0, 0.98, -0.055]}>
        <boxGeometry args={[0.13, 1.65, 0.02]} />
        <meshStandardMaterial color="#1e2633" metalness={0.78} roughness={0.44} />
      </mesh>
      <mesh position={[0, 0.98, 0.055]}>
        <boxGeometry args={[0.13, 1.65, 0.02]} />
        <meshStandardMaterial color="#1e2633" metalness={0.78} roughness={0.44} />
      </mesh>
    </group>
  );
}

function OverheadTruss({ z }: { z: number }) {
  return (
    <group position={[0, 1.72, z]}>
      {/* Main horizontal steel beam */}
      <mesh>
        <boxGeometry args={[4.7, 0.08, 0.08]} />
        <meshStandardMaterial color="#1a202b" metalness={0.75} roughness={0.48} />
      </mesh>
      {/* High-bay industrial LED fixtures */}
      {[-1.1, 0, 1.1].map((x) => (
        <group key={x} position={[x, -0.06, 0]}>
          <mesh>
            <boxGeometry args={[0.42, 0.028, 0.11]} />
            <meshStandardMaterial color="#232b38" metalness={0.7} roughness={0.4} />
          </mesh>
          <mesh position={[0, -0.016, 0]}>
            <boxGeometry args={[0.36, 0.008, 0.07]} />
            <meshBasicMaterial color="#d8e6f8" toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function GuardRail({ position, length }: { position: [number, number, number]; length: number }) {
  const half = length / 2;
  return (
    <group position={position}>
      {[-half, 0, half].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh position={[0, 0.008, 0]}>
            <boxGeometry args={[0.06, 0.016, 0.06]} />
            <meshStandardMaterial color="#1f2631" metalness={0.7} roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.16, 0]}>
            <cylinderGeometry args={[0.012, 0.012, 0.3, 12]} />
            <meshStandardMaterial color="#d99f18" metalness={0.35} roughness={0.42} />
          </mesh>
        </group>
      ))}
      {/* Top & mid horizontal rails */}
      {[0.29, 0.16].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.01, 0.01, length, 12]} />
          <meshStandardMaterial color="#d99f18" metalness={0.35} roughness={0.42} />
        </mesh>
      ))}
    </group>
  );
}

function SafetyBollard({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.01, 0]}>
        <cylinderGeometry args={[0.042, 0.046, 0.02, 16]} />
        <meshStandardMaterial color="#1f2631" metalness={0.7} roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.145, 0]}>
        <cylinderGeometry args={[0.024, 0.024, 0.27, 16]} />
        <meshStandardMaterial color="#d99f18" metalness={0.3} roughness={0.42} />
      </mesh>
      {/* Black warning band */}
      <mesh position={[0, 0.21, 0]}>
        <cylinderGeometry args={[0.025, 0.025, 0.035, 16]} />
        <meshStandardMaterial color="#101318" roughness={0.6} />
      </mesh>
    </group>
  );
}

function PlcCabinet({
  position,
  ledColor,
  safetyMode,
}: {
  position: [number, number, number];
  ledColor: string;
  safetyMode: SafetyMode;
}) {
  const ledRef = useRef<Mesh>(null);
  useFrame((state) => {
    if (!ledRef.current) return;
    const mat = ledRef.current.material as { opacity?: number };
    if (safetyMode === "estop") {
      mat.opacity = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 11));
    } else if (safetyMode === "caution" || safetyMode === "failsafe") {
      mat.opacity = 0.5 + 0.5 * (0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 5));
    } else {
      mat.opacity = 1;
    }
  });

  return (
    <group position={position}>
      {/* Steel cabinet enclosure */}
      <mesh position={[0, 0.36, 0]}>
        <boxGeometry args={[0.42, 0.72, 0.26]} />
        <meshStandardMaterial color="#1a212b" metalness={0.62} roughness={0.52} />
      </mesh>
      {/* Front panel door */}
      <mesh position={[0, 0.37, 0.132]}>
        <boxGeometry args={[0.37, 0.64, 0.012]} />
        <meshStandardMaterial color="#232b38" metalness={0.55} roughness={0.48} />
      </mesh>
      {/* HMI diagnostic screen on cabinet */}
      <mesh position={[-0.06, 0.5, 0.141]}>
        <planeGeometry args={[0.15, 0.1]} />
        <meshBasicMaterial color="#0e1722" />
      </mesh>
      <mesh position={[-0.06, 0.5, 0.143]}>
        <planeGeometry args={[0.12, 0.012]} />
        <meshBasicMaterial color={ledColor} toneMapped={false} />
      </mesh>
      {/* Live PLC status beacon */}
      <mesh ref={ledRef} position={[0.1, 0.52, 0.145]}>
        <sphereGeometry args={[0.014, 14, 14]} />
        <meshBasicMaterial color={ledColor} transparent toneMapped={false} />
      </mesh>
      {/* Yellow hazard plate */}
      <mesh position={[0.1, 0.43, 0.141]}>
        <boxGeometry args={[0.05, 0.05, 0.005]} />
        <meshStandardMaterial color="#eab308" roughness={0.45} />
      </mesh>
      {/* Rotary disconnect switch */}
      <mesh position={[0.1, 0.43, 0.149]}>
        <boxGeometry args={[0.014, 0.036, 0.014]} />
        <meshStandardMaterial color="#dc2626" roughness={0.4} />
      </mesh>
    </group>
  );
}

function PalletRack({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      {/* Uprights */}
      {[-0.36, 0.36].map((x) =>
        [-0.14, 0.14].map((z) => (
          <mesh key={`up-${x}-${z}`} position={[x, 0.55, z]}>
            <boxGeometry args={[0.026, 1.1, 0.026]} />
            <meshStandardMaterial color="#1f3147" metalness={0.6} roughness={0.5} />
          </mesh>
        )),
      )}
      {/* Cross shelves */}
      {[0.36, 0.76].map((y) => (
        <group key={y} position={[0, y, 0]}>
          <mesh>
            <boxGeometry args={[0.76, 0.024, 0.3]} />
            <meshStandardMaterial color="#b45309" metalness={0.45} roughness={0.5} />
          </mesh>
          {/* Industrial parts crates */}
          <mesh position={[-0.17, 0.09, 0]}>
            <boxGeometry args={[0.26, 0.15, 0.22]} />
            <meshStandardMaterial color="#222a36" metalness={0.35} roughness={0.65} />
          </mesh>
          <mesh position={[0.17, 0.075, 0]}>
            <boxGeometry args={[0.24, 0.12, 0.22]} />
            <meshStandardMaterial color="#283241" metalness={0.35} roughness={0.65} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
