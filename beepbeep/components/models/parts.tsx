"use client";

import { useMemo } from "react";
import { CanvasTexture, ExtrudeGeometry, Shape, ShapeGeometry, SRGBColorSpace, type BufferGeometry } from "three";

/*
 * Shared geometry for the device models. Conventions, in metres:
 *   x = width, y = thickness (up = the screen side), z = height with the top of the device at -z.
 * Plan-view shapes are drawn in XY and rotated onto the floor, so a shape's +y lands on -z.
 */

export function roundedRectShape(w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  const s = new Shape();
  const [x, y] = [-w / 2, -h / 2];
  s.moveTo(x + rr, y);
  s.lineTo(x + w - rr, y);
  s.absarc(x + w - rr, y + rr, rr, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - rr);
  s.absarc(x + w - rr, y + h - rr, rr, 0, Math.PI / 2, false);
  s.lineTo(x + rr, y + h);
  s.absarc(x + rr, y + h - rr, rr, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + rr);
  s.absarc(x + rr, y + rr, rr, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** Plan-view rounded slab with a bevelled edge, lying flat, centred on the origin. */
export function slabGeometry(w: number, h: number, d: number, radius: number, bevel: number): BufferGeometry {
  const b = Math.min(bevel, d / 2 - 0.0001);
  const shape = roundedRectShape(w - 2 * b, h - 2 * b, radius - b);
  const g = new ExtrudeGeometry(shape, {
    depth: d - 2 * b,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 4,
    curveSegments: 20,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -(d - 2 * b) / 2, 0);
  return g;
}

/** Flat rounded-rect face with UVs spanning 0..1, so a screen texture fits it exactly. */
export function faceGeometry(w: number, h: number, radius: number): BufferGeometry {
  const g = new ShapeGeometry(roundedRectShape(w, h, radius), 20);
  const uv = g.attributes.uv;
  const pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
  g.rotateX(-Math.PI / 2);
  return g;
}

export function Slab({
  w,
  h,
  d,
  radius,
  bevel = 0.0012,
  position,
  children,
}: {
  w: number;
  h: number;
  d: number;
  radius: number;
  bevel?: number;
  position?: [number, number, number];
  children: React.ReactNode;
}) {
  const geo = useMemo(() => slabGeometry(w, h, d, radius, bevel), [w, h, d, radius, bevel]);
  return (
    <mesh geometry={geo} position={position} castShadow>
      {children}
    </mesh>
  );
}

/** A face lying flat. `down` flips it to face the table; the caller positions it. */
export function Face({
  w,
  h,
  radius,
  position,
  down = false,
  children,
}: {
  w: number;
  h: number;
  radius: number;
  position: [number, number, number];
  down?: boolean;
  children: React.ReactNode;
}) {
  const geo = useMemo(() => faceGeometry(w, h, radius), [w, h, radius]);
  return (
    <mesh geometry={geo} position={position} rotation={down ? [Math.PI, 0, 0] : undefined}>
      {children}
    </mesh>
  );
}

/** Dark glass: glossy with a clearcoat so the environment reflects in it. */
export function GlassMaterial({ opacity = 1 }: { opacity?: number }) {
  return (
    <meshPhysicalMaterial
      color="#04060a"
      roughness={0.06}
      metalness={0}
      clearcoat={0.7}
      clearcoatRoughness={0.06}
      envMapIntensity={0.45}
      transparent={opacity < 1}
      opacity={opacity}
    />
  );
}

/** One camera lens: metal ring, black glass, a blue-violet-free coated centre. `dir` is -1 on the back. */
export function Lens({
  radius,
  position,
  dir = -1,
  ring = "#b9bec6",
}: {
  radius: number;
  position: [number, number, number];
  dir?: 1 | -1;
  ring?: string;
}) {
  return (
    <group position={position} scale={[1, dir, 1]}>
      <mesh position={[0, 0.0006, 0]}>
        <cylinderGeometry args={[radius, radius * 1.04, 0.0012, 40]} />
        <meshStandardMaterial color={ring} metalness={1} roughness={0.22} />
      </mesh>
      <mesh position={[0, 0.0013, 0]}>
        <cylinderGeometry args={[radius * 0.8, radius * 0.8, 0.0006, 40]} />
        <meshPhysicalMaterial color="#05070b" roughness={0.05} clearcoat={1} clearcoatRoughness={0.02} />
      </mesh>
      <mesh position={[0, 0.0017, 0]}>
        <cylinderGeometry args={[radius * 0.42, radius * 0.5, 0.0004, 32]} />
        <meshStandardMaterial color="#0b1220" roughness={0.15} metalness={0.6} emissive="#10204a" emissiveIntensity={0.35} />
      </mesh>
      <mesh position={[radius * 0.28, 0.002, -radius * 0.28]}>
        <sphereGeometry args={[radius * 0.1, 12, 12]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.65} />
      </mesh>
    </group>
  );
}

const cache = new Map<string, CanvasTexture>();

/**
 * What the screen shows: a dark ground with sonar rings in the state colour and the product
 * wordmark, so a phone on the map reads as running the product.
 */
export function useScreenTexture(color: string, aspect: number) {
  return useMemo(() => {
    const key = `${color}|${aspect.toFixed(3)}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const W = 320;
    const H = Math.round(W / aspect);
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d")!;
    g.fillStyle = "#05070a";
    g.fillRect(0, 0, W, H);

    const cx = W / 2;
    const cy = H * 0.52;
    const glow = g.createRadialGradient(cx, cy, 0, cx, cy, W * 0.8);
    glow.addColorStop(0, hexA(color, 0.28));
    glow.addColorStop(1, hexA(color, 0));
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);

    g.lineWidth = 2;
    for (let i = 1; i <= 5; i++) {
      g.strokeStyle = hexA(color, 0.62 - i * 0.095);
      g.beginPath();
      g.arc(cx, cy, i * W * 0.15, 0, Math.PI * 2);
      g.stroke();
    }
    g.fillStyle = color;
    g.beginPath();
    g.arc(cx, cy, W * 0.026, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = hexA("#e8edf3", 0.9);
    g.font = `500 ${Math.round(W * 0.075)}px system-ui, sans-serif`;
    g.textAlign = "center";
    g.fillText("BeepBeep", cx, H * 0.9);

    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    cache.set(key, t);
    return t;
  }, [color, aspect]);
}

function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
