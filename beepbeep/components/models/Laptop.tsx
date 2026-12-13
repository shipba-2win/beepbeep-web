"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { RoundedBox } from "@react-three/drei";
import { InstancedMesh, Object3D } from "three";
import { Face, GlassMaterial, Slab, useScreenTexture } from "./parts";

const W = 0.315;
const DEPTH = 0.215;
const THICK = 0.0177;
const LID_T = 0.0066;
const LID_OPEN = (104 * Math.PI) / 180;

const KEY = 0.0163;
const PITCH = 0.0188;
const ROWS = 6;
const COLS = 15;

/** A ThinkPad-style laptop, open: matte black base with keyboard, red TrackPoint, and a lit lid. */
export function Laptop({ tint, dim }: { tint: string; dim: boolean }) {
  const lidW = W;
  const lidH = DEPTH - 0.004;
  const bezelSide = 0.0065;
  const bezelTop = 0.012;
  const bezelBottom = 0.014;
  const sw = lidW - 2 * bezelSide;
  const sh = lidH - bezelTop - bezelBottom;
  const tex = useScreenTexture(tint, sw / sh);

  return (
    <group>
      {/* Base. */}
      <Slab w={W} h={DEPTH} d={THICK} radius={0.008} bevel={0.0016}>
        <meshStandardMaterial color="#17191d" metalness={0.35} roughness={0.72} />
      </Slab>
      <Keyboard y={THICK / 2} />

      {/* Touchpad and its buttons. */}
      <Face w={0.108} h={0.064} radius={0.003} position={[0, THICK / 2 + 0.0003, 0.066]}>
        <meshPhysicalMaterial color="#0c0d10" roughness={0.18} clearcoat={0.6} />
      </Face>
      <Face w={0.108} h={0.0075} radius={0.002} position={[0, THICK / 2 + 0.0003, 0.0215]}>
        <meshStandardMaterial color="#0e0f12" roughness={0.6} />
      </Face>

      {/* Hinge barrels. */}
      {[-0.115, 0.115].map((x) => (
        <mesh key={x} position={[x, THICK / 2 + 0.0035, -DEPTH / 2 + 0.003]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.0042, 0.0042, 0.034, 20]} />
          <meshStandardMaterial color="#0f1013" metalness={0.6} roughness={0.45} />
        </mesh>
      ))}

      {/* Lid, pivoting on the back edge of the base. */}
      <group position={[0, THICK / 2 + 0.0035, -DEPTH / 2 + 0.004]} rotation={[-LID_OPEN, 0, 0]}>
        <Slab w={lidW} h={lidH} d={LID_T} radius={0.007} bevel={0.0014} position={[0, 0, lidH / 2]}>
          <meshStandardMaterial color="#1a1c20" metalness={0.45} roughness={0.62} />
        </Slab>
        {/* The inner face looks at -y in lid space, so the face is flipped to point there. */}
        <group position={[0, -LID_T / 2 - 0.0002, lidH / 2]} rotation={[Math.PI, 0, 0]}>
          <Face w={lidW - 0.002} h={lidH - 0.002} radius={0.006} position={[0, 0, 0]}>
            <GlassMaterial />
          </Face>
          <Face w={sw} h={sh} radius={0.002} position={[0, 0.0002, (bezelBottom - bezelTop) / 2]}>
            <meshBasicMaterial map={tex} color={dim ? "#4a4f57" : "#ffffff"} toneMapped={false} />
          </Face>
          <Face w={0.0042} h={0.0042} radius={0.0021} position={[0, 0.0004, -(lidH / 2 - 0.0064)]}>
            <meshBasicMaterial color="#000000" />
          </Face>
        </group>
      </group>
    </group>
  );
}

function Keyboard({ y }: { y: number }) {
  const ref = useRef<InstancedMesh>(null);
  const cells = useMemo(() => {
    const list: [number, number][] = [];
    for (let r = 0; r < ROWS; r++) {
      // The bottom row keeps a wide space bar in the middle.
      for (let c = 0; c < COLS; c++) {
        if (r === ROWS - 1 && c >= 4 && c <= 9) continue;
        list.push([(c - (COLS - 1) / 2) * PITCH, -0.0845 + r * PITCH]);
      }
    }
    return list;
  }, []);

  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new Object3D();
    cells.forEach(([x, z], i) => {
      o.position.set(x, y + 0.0012, z);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  }, [cells, y]);

  const space = -0.0845 + (ROWS - 1) * PITCH;
  return (
    <group>
      <instancedMesh ref={ref} args={[undefined, undefined, cells.length]}>
        <boxGeometry args={[KEY, 0.0024, KEY]} />
        <meshStandardMaterial color="#0a0b0d" roughness={0.55} metalness={0.1} />
      </instancedMesh>
      <RoundedBox args={[PITCH * 6 - 0.002, 0.0024, KEY]} radius={0.0008} position={[0, y + 0.0012, space]}>
        <meshStandardMaterial color="#0a0b0d" roughness={0.55} metalness={0.1} />
      </RoundedBox>
      {/* TrackPoint: the red nub between G, H and B. */}
      <mesh position={[0, y + 0.0032, -0.0845 + 2.5 * PITCH]}>
        <cylinderGeometry args={[0.0021, 0.0023, 0.0034, 18]} />
        <meshStandardMaterial color="#d4231f" roughness={0.5} emissive="#5a0a08" emissiveIntensity={0.4} />
      </mesh>
    </group>
  );
}
