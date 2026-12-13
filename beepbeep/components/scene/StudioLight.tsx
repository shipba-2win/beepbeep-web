"use client";

import { Environment, Lightformer } from "@react-three/drei";

/** Soft studio reflections built from light panels, so metal and glass have something to mirror (no network fetch). */
export function StudioLight() {
  return (
    <>
      <ambientLight intensity={0.45} />
      <Environment resolution={256} environmentIntensity={1.35}>
        <Lightformer form="rect" intensity={3} position={[0, 5, 0]} rotation-x={Math.PI / 2} scale={[9, 9, 1]} />
        <Lightformer form="rect" intensity={2.2} position={[-5, 2, 2]} rotation-y={Math.PI / 2} scale={[7, 4, 1]} />
        <Lightformer form="rect" intensity={1.8} position={[5, 1.5, -1]} rotation-y={-Math.PI / 2} scale={[7, 3, 1]} />
        <Lightformer form="rect" intensity={1.4} position={[0, 1, 5]} rotation-y={Math.PI} scale={[8, 3, 1]} />
        <Lightformer form="ring" intensity={1.6} position={[0, 2.5, -5]} scale={3} color="#d8e6a8" />
      </Environment>
    </>
  );
}
