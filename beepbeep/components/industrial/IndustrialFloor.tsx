"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { DoubleSide, type Mesh, ShaderMaterial, Vector2 } from "three";
import type { SafetyMode } from "./safetyEngine";

const vertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const fragment = /* glsl */ `
  varying vec3 vWorld;
  uniform vec2 uCenter;
  uniform float uStopR;
  uniform float uCautionR;
  uniform float uState; // 0=normal, 1=caution, 2=estop, 3=failsafe
  uniform float uTime;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float gridLines(vec2 p, float size) {
    vec2 c = p / size;
    vec2 g = abs(fract(c - 0.5) - 0.5) / max(fwidth(c), 0.0001);
    return 1.0 - min(min(g.x, g.y), 1.0);
  }

  void main() {
    vec2 p = vWorld.xz;
    float d = length(p);
    float distFade = 1.0 - smoothstep(1.8, 5.2, distance(p, uCenter));

    // Procedural brushed dark industrial epoxy concrete
    float n1 = noise(p * 8.0);
    float n2 = noise(p * 34.0);
    float slabSeam = gridLines(p, 1.0);
    vec3 concrete = vec3(0.058, 0.068, 0.084) + (n1 * 0.018 + n2 * 0.010);
    concrete = mix(concrete, vec3(0.032, 0.038, 0.048), slabSeam * 0.65);

    // Subtle BeepBeep precision measurement grid (10 cm minor, 50 cm major)
    float minor = gridLines(p, 0.1) * 0.045;
    float major = gridLines(p, 0.5) * 0.11;
    vec3 col = concrete + vec3(0.55, 0.66, 0.78) * max(minor, major) * distFade;

    // Painted factory aisle lane stripes outside the workcell
    float laneOuter = smoothstep(0.018, 0.005, abs(abs(p.x) - 1.52)) * step(abs(p.y), 1.55);
    float laneFront = smoothstep(0.018, 0.005, abs(p.y - 1.32)) * step(abs(p.x), 1.52);
    float laneBack = smoothstep(0.018, 0.005, abs(p.y + 1.08)) * step(abs(p.x), 1.52);
    float aisle = max(max(laneOuter, laneFront), laneBack);
    col = mix(col, vec3(0.58, 0.45, 0.12), aisle * 0.42 * distFade);

    // Inner workcell steel floor mat
    float matMask = step(max(abs(p.x), abs(p.y)), 0.19);
    col = mix(col, vec3(0.09, 0.105, 0.128), matMask * 0.6);

    // Yellow/black diagonal ANSI safety hazard chevron band right on the critical border
    float chevBand = smoothstep(0.024, 0.016, abs(d - uStopR));
    float angle = atan(p.y, p.x);
    float stripe = step(0.0, sin((p.x + p.y) * 52.0));
    vec3 hazardCol = mix(vec3(0.05, 0.055, 0.065), vec3(0.86, 0.64, 0.10), stripe);
    col = mix(col, hazardCol, chevBand * 0.82);

    // Critical stop zone interior fill & pulsing warning
    float isEstop = step(1.5, uState) * step(uState, 2.5);
    float estopPulse = 0.5 + 0.5 * sin(uTime * 7.5);
    float insideStop = 1.0 - smoothstep(uStopR - 0.015, uStopR + 0.005, d);
    vec3 redCol = vec3(1.0, 0.42, 0.37);
    col = mix(col, redCol, insideStop * (0.045 + isEstop * (0.14 + 0.10 * estopPulse)));

    // Crisp inner stop ring glow
    float stopStroke = smoothstep(0.009, 0.002, abs(d - uStopR));
    col = mix(col, redCol, stopStroke * (0.45 + isEstop * 0.55));

    // Caution collaborative zone fill & dashed amber boundary
    float isCaution = step(0.5, uState) * step(uState, 1.5);
    float isFailsafe = step(2.5, uState);
    float warnActive = max(isCaution, isFailsafe);
    float warnPulse = 0.5 + 0.5 * sin(uTime * 4.2);
    float inCautionRing = smoothstep(uStopR, uStopR + 0.02, d) * (1.0 - smoothstep(uCautionR - 0.01, uCautionR + 0.01, d));
    vec3 amberCol = vec3(0.95, 0.72, 0.29);
    col = mix(col, amberCol, inCautionRing * (0.028 + warnActive * (0.085 + 0.045 * warnPulse)));

    // Dashed outer caution perimeter circle
    float dash = smoothstep(-0.1, 0.1, sin(angle * 36.0 + uTime * (warnActive > 0.5 ? 1.4 : 0.0)));
    float cautionStroke = smoothstep(0.009, 0.002, abs(d - uCautionR));
    vec3 perimeterCol = mix(vec3(0.78, 0.94, 0.21), amberCol, max(warnActive, isEstop));
    col = mix(col, perimeterCol, cautionStroke * mix(0.28, 0.92, max(warnActive, dash * 0.7)));

    // Radial industrial vignette to blend floor cleanly into fog
    vec3 fogBg = vec3(0.031, 0.039, 0.051);
    col = mix(fogBg, col, clamp(distFade + 0.15, 0.0, 1.0));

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
  center: [number, number];
  stopRadiusCm: number;
  cautionRadiusCm: number;
  safetyMode: SafetyMode;
}

/**
 * Brushed dark industrial epoxy-concrete factory floor with metric grid, aisle lane markings,
 * ANSI diagonal hazard chevron border, and live reactive safety perimeter zones.
 */
export function IndustrialFloor({
  center,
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
          uCenter: { value: new Vector2(0, 0) },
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
    (mat.uniforms.uCenter.value as Vector2).set(center[0], center[1]);
    mat.uniforms.uStopR.value = stopRadiusCm / 100;
    mat.uniforms.uCautionR.value = cautionRadiusCm / 100;
    mat.uniforms.uState.value = STATE_INDEX[safetyMode];
    mat.uniforms.uTime.value = state.clock.elapsedTime;
  });

  return (
    <mesh ref={meshRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.0005, 0]} material={material} receiveShadow renderOrder={-2}>
      <planeGeometry args={[16, 16]} />
    </mesh>
  );
}
