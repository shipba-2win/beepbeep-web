"use client";

import { memo, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { DoubleSide, type Mesh, ShaderMaterial } from "three";
import type { SafetyMode } from "./safetyEngine";

const vertex = /* glsl */ `
  varying vec2 vXZ;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vXZ = w.xz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

/**
 * Lightweight GPU-friendly industrial concrete floor shader:
 * avoids expensive multi-octave trig noise and atan() per pixel while keeping
 * concrete slab seams, BeepBeep metric grid, aisle lines, ANSI hazard chevron,
 * and live reactive safety perimeters razor sharp.
 */
const fragment = /* glsl */ `
  varying vec2 vXZ;
  uniform float uStopR;
  uniform float uCautionR;
  uniform float uState; // 0=normal, 1=caution, 2=estop, 3=failsafe
  uniform float uTime;

  float gridLines(vec2 p, float invSize) {
    vec2 c = p * invSize;
    vec2 g = abs(fract(c - 0.5) - 0.5) / max(fwidth(c), 0.0001);
    return 1.0 - min(min(g.x, g.y), 1.0);
  }

  void main() {
    vec2 p = vXZ;
    float d = length(p);
    float distFade = 1.0 - smoothstep(1.9, 4.8, d);

    // Subtle epoxy-concrete slabs (cheap tiled tone modulation, zero trig noise)
    vec2 slabId = floor(p);
    float slabVar = fract(dot(slabId, vec2(0.37, 0.71))) * 0.012;
    float slabSeam = gridLines(p, 1.0);
    vec3 col = vec3(0.058, 0.068, 0.084) + slabVar;
    col = mix(col, vec3(0.032, 0.038, 0.048), slabSeam * 0.65);

    // BeepBeep metric measurement grid (10 cm minor, 50 cm major)
    float minor = gridLines(p, 10.0) * 0.042;
    float major = gridLines(p, 2.0) * 0.105;
    col += vec3(0.55, 0.66, 0.78) * max(minor, major) * distFade;

    // Factory aisle lane stripes outside the workcell
    float ax = abs(p.x);
    float laneOuter = smoothstep(0.018, 0.005, abs(ax - 1.52)) * step(abs(p.y), 1.55);
    float laneFront = smoothstep(0.018, 0.005, abs(p.y - 1.32)) * step(ax, 1.52);
    float laneBack = smoothstep(0.018, 0.005, abs(p.y + 1.08)) * step(ax, 1.52);
    float aisle = max(max(laneOuter, laneFront), laneBack);
    col = mix(col, vec3(0.62, 0.48, 0.12), aisle * 0.42 * distFade);

    // Inner workcell steel floor pad
    float matMask = step(max(ax, abs(p.y)), 0.19);
    col = mix(col, vec3(0.09, 0.105, 0.128), matMask * 0.6);

    // Yellow/black diagonal ANSI safety hazard chevron band right on critical stop perimeter
    float chevBand = smoothstep(0.024, 0.016, abs(d - uStopR));
    if (chevBand > 0.01) {
      float stripe = step(0.5, fract((p.x + p.y) * 8.5));
      vec3 hazardCol = mix(vec3(0.05, 0.055, 0.065), vec3(0.86, 0.64, 0.10), stripe);
      col = mix(col, hazardCol, chevBand * 0.84);
    }

    // Critical stop zone fill & pulsing warning
    float isEstop = step(1.5, uState) * step(uState, 2.5);
    float estopPulse = 0.5 + 0.5 * sin(uTime * 7.5);
    float insideStop = 1.0 - smoothstep(uStopR - 0.015, uStopR + 0.005, d);
    vec3 redCol = vec3(1.0, 0.42, 0.37);
    col = mix(col, redCol, insideStop * (0.045 + isEstop * (0.14 + 0.10 * estopPulse)));

    float stopStroke = smoothstep(0.009, 0.002, abs(d - uStopR));
    col = mix(col, redCol, stopStroke * (0.45 + isEstop * 0.55));

    // Caution collaborative zone fill & outer perimeter ring
    float isCaution = step(0.5, uState) * step(uState, 1.5);
    float isFailsafe = step(2.5, uState);
    float warnActive = max(isCaution, isFailsafe);
    float warnPulse = 0.5 + 0.5 * sin(uTime * 4.2);
    float inCautionRing = smoothstep(uStopR, uStopR + 0.02, d) * (1.0 - smoothstep(uCautionR - 0.01, uCautionR + 0.01, d));
    vec3 amberCol = vec3(0.95, 0.72, 0.29);
    col = mix(col, amberCol, inCautionRing * (0.026 + warnActive * (0.085 + 0.04 * warnPulse)));

    float cautionStroke = smoothstep(0.009, 0.002, abs(d - uCautionR));
    vec3 perimeterCol = mix(vec3(0.78, 0.94, 0.21), amberCol, max(warnActive, isEstop));
    col = mix(col, perimeterCol, cautionStroke * mix(0.42, 0.92, warnActive));

    // Blend smoothly into dark factory floor fog
    col = mix(vec3(0.031, 0.039, 0.051), col, clamp(distFade + 0.14, 0.0, 1.0));

    gl_FragColor = vec4(col, 1.0);
  }
`;

const STATE_INDEX: Record<SafetyMode, number> = {
  normal: 0,
  caution: 1,
  estop: 2,
  failsafe: 3,
};

interface IndustrialFloorProps {
  stopRadiusCm: number;
  cautionRadiusCm: number;
  safetyMode: SafetyMode;
}

export const IndustrialFloor = memo(function IndustrialFloor({
  stopRadiusCm,
  cautionRadiusCm,
  safetyMode,
}: IndustrialFloorProps) {
  const meshRef = useRef<Mesh>(null);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        side: DoubleSide,
        uniforms: {
          uStopR: { value: stopRadiusCm / 100 },
          uCautionR: { value: cautionRadiusCm / 100 },
          uState: { value: 0 },
          uTime: { value: 0 },
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useFrame((state) => {
    const mat = meshRef.current?.material as ShaderMaterial | undefined;
    if (!mat) return;
    mat.uniforms.uStopR.value = stopRadiusCm / 100;
    mat.uniforms.uCautionR.value = cautionRadiusCm / 100;
    mat.uniforms.uState.value = STATE_INDEX[safetyMode];
    // Only advance uTime when a zone is actively pulsing, saving unnecessary visual churn
    if (safetyMode !== "normal") {
      mat.uniforms.uTime.value = state.clock.elapsedTime;
    }
  });

  return (
    <mesh
      ref={meshRef}
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, -0.0005, 0]}
      material={material}
      renderOrder={-2}
    >
      <planeGeometry args={[14, 14]} />
    </mesh>
  );
});
