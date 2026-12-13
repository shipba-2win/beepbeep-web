"use client";

import { useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import type { Group } from "three";
import { colors } from "@/lib/theme";
import type { ModelKind } from "@/lib/types";
import { StudioLight } from "../scene/StudioLight";
import { DeviceBody } from "./DeviceBody";

const ORDER: ModelKind[] = ["iphone17", "iphone14", "android", "tablet", "laptop"];
const GAP = 0.34;

/** Every model, front row and back row, for judging the models themselves. */
export function Showcase({ spin }: { spin: boolean }) {
  return (
    <Canvas dpr={[1, 2]} camera={{ position: [0, 0.2, 2.1], fov: 32 }}>
      <color attach="background" args={[colors.ink0]} />
      <StudioLight />
      <directionalLight position={[1.5, 3, 2]} intensity={1.4} />
      {[false, true].map((back) =>
        ORDER.map((kind, i) => (
          <Stand key={`${kind}-${back}`} x={(i - (ORDER.length - 1) / 2) * GAP} y={back ? -0.2 : 0.2} kind={kind} back={back} spin={spin} />
        )),
      )}
      <OrbitControls target={[0, 0, 0]} enableDamping />
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur intensity={0.45} luminanceThreshold={0.7} luminanceSmoothing={0.2} />
      </EffectComposer>
    </Canvas>
  );
}

function Stand({ x, y, kind, back, spin }: { x: number; y: number; kind: ModelKind; back: boolean; spin: boolean }) {
  const yaw = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (yaw.current) yaw.current.rotation.y = (back ? Math.PI : 0) + (spin ? Math.sin(clock.elapsedTime * 0.5) * 0.5 : 0.18);
  });
  const scale = kind === "tablet" ? 0.78 : kind === "laptop" ? 0.72 : 1.2;
  return (
    <group position={[x, y, 0]} scale={scale}>
      <group ref={yaw}>
        <group rotation={[kind === "laptop" ? 0.28 : 1.0, 0, 0]}>
          <DeviceBody kind={kind} tint={colors.signal} dim={false} />
        </group>
      </group>
    </group>
  );
}
