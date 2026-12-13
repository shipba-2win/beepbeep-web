"use client";

import { Environment, Lightformer } from "@react-three/drei";

/**
 * Industrial factory-floor lighting rig: overhead high-bay LED strip reflections
 * plus subtle warm industrial side fill so brushed steel, glass phones and robot armor pop.
 */
export function IndustrialLighting() {
  return (
    <>
      <ambientLight intensity={0.42} />
      <directionalLight position={[2.2, 3.8, 1.8]} intensity={1.3} color="#e8f0fa" />
      <directionalLight position={[-2.5, 2.2, -1.5]} intensity={0.55} color="#ffdba8" />
      <Environment resolution={256} environmentIntensity={1.25}>
        {/* High-bay industrial overhead luminaire strips */}
        <Lightformer form="rect" intensity={3.2} position={[-1.4, 4.5, 0]} rotation-x={Math.PI / 2} scale={[1.2, 8, 1]} color="#e6effc" />
        <Lightformer form="rect" intensity={3.2} position={[1.4, 4.5, 0]} rotation-x={Math.PI / 2} scale={[1.2, 8, 1]} color="#e6effc" />
        {/* Warm factory side reflection */}
        <Lightformer form="rect" intensity={1.7} position={[-5, 1.8, 1]} rotation-y={Math.PI / 2} scale={[6, 2.5, 1]} color="#ffe1b0" />
        <Lightformer form="rect" intensity={1.5} position={[5, 1.6, -1]} rotation-y={-Math.PI / 2} scale={[6, 2.5, 1]} color="#cdddf0" />
        <Lightformer form="rect" intensity={1.2} position={[0, 1.2, 5]} rotation-y={Math.PI} scale={[7, 2.5, 1]} color="#dbe6f5" />
      </Environment>
    </>
  );
}
