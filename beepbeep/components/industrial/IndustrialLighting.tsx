"use client";

import { memo } from "react";
import { Environment, Lightformer } from "@react-three/drei";

/**
 * Bright, crisp industrial high-bay lighting rig:
 * 64px single-frame PMREM environment + strong directional key/fill lights
 * so concrete, hazard stripes, steel columns, robot arm, and phones read clearly on projectors.
 */
export const IndustrialLighting = memo(function IndustrialLighting() {
  return (
    <>
      <ambientLight intensity={0.68} />
      <hemisphereLight args={["#dbeafe", "#141921", 0.55]} />
      <directionalLight position={[2.2, 3.8, 1.8]} intensity={1.65} color="#eef5ff" />
      <directionalLight position={[-2.5, 2.2, -1.5]} intensity={0.75} color="#ffdba8" />
      <Environment resolution={64} frames={1} environmentIntensity={1.25}>
        <Lightformer form="rect" intensity={3.6} position={[-1.4, 4.5, 0]} rotation-x={Math.PI / 2} scale={[1.6, 8, 1]} color="#edf4ff" />
        <Lightformer form="rect" intensity={3.6} position={[1.4, 4.5, 0]} rotation-x={Math.PI / 2} scale={[1.6, 8, 1]} color="#edf4ff" />
        <Lightformer form="rect" intensity={2.0} position={[-5, 1.8, 1]} rotation-y={Math.PI / 2} scale={[6, 2.8, 1]} color="#ffe1b0" />
      </Environment>
    </>
  );
});
