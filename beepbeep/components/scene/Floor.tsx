"use client";

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { DoubleSide, ShaderMaterial, Vector2 } from "three";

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
  float lines(vec2 p, float size) {
    vec2 c = p / size;
    vec2 g = abs(fract(c - 0.5) - 0.5) / fwidth(c);
    return 1.0 - min(min(g.x, g.y), 1.0);
  }
  void main() {
    vec2 p = vWorld.xz;
    float minor = lines(p, 0.1) * 0.035;
    float major = lines(p, 0.5) * 0.11;
    float fade = 1.0 - smoothstep(0.7, 2.6, distance(p, uCenter));
    float a = max(minor, major) * fade;
    gl_FragColor = vec4(vec3(0.80, 0.87, 0.95), a);
  }
`;

/** A measured floor: 10 cm minor lines, 50 cm major lines, fading to nothing at the horizon. */
export function Floor({ center }: { center: [number, number] }) {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: { uCenter: { value: new Vector2() } },
      }),
    [],
  );
  useFrame(() => (material.uniforms.uCenter.value as Vector2).set(center[0], center[1]));

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} material={material} renderOrder={-1}>
      <planeGeometry args={[14, 14]} />
    </mesh>
  );
}
