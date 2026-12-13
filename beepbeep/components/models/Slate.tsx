"use client";

import { RoundedBox } from "@react-three/drei";
import { Face, GlassMaterial, Lens, Slab, useScreenTexture } from "./parts";

/** A phone or tablet: bevelled metal frame, glass front with a live screen, glass back with its camera. */
export interface SlateConfig {
  /** Metres. */
  w: number;
  h: number;
  d: number;
  radius: number;
  bezel: number;
  frame: { color: string; metalness: number; roughness: number };
  back: { color: string; roughness: number; metalness: number; clearcoat: number };
  front: "island" | "notch" | "punch" | "dot";
  camera: "plateau" | "square" | "round" | "single";
}

export const SLATES: Record<"iphone17" | "iphone14" | "android" | "tablet", SlateConfig> = {
  iphone17: {
    w: 0.0719,
    h: 0.15,
    d: 0.00875,
    radius: 0.0105,
    bezel: 0.0017,
    frame: { color: "#aab2bd", metalness: 1, roughness: 0.26 },
    back: { color: "#22304d", roughness: 0.42, metalness: 0.15, clearcoat: 0.3 },
    front: "island",
    camera: "plateau",
  },
  iphone14: {
    w: 0.0715,
    h: 0.1467,
    d: 0.0078,
    radius: 0.0095,
    bezel: 0.0024,
    frame: { color: "#30333b", metalness: 1, roughness: 0.3 },
    back: { color: "#2b303b", roughness: 0.14, metalness: 0.25, clearcoat: 1 },
    front: "notch",
    camera: "square",
  },
  android: {
    w: 0.0715,
    h: 0.1528,
    d: 0.0082,
    radius: 0.0125,
    bezel: 0.0015,
    frame: { color: "#2b2f34", metalness: 0.9, roughness: 0.38 },
    back: { color: "#4f7360", roughness: 0.62, metalness: 0.05, clearcoat: 0.15 },
    front: "punch",
    camera: "round",
  },
  tablet: {
    w: 0.1785,
    h: 0.2476,
    d: 0.0053,
    radius: 0.0105,
    bezel: 0.0062,
    frame: { color: "#cfd4db", metalness: 1, roughness: 0.3 },
    back: { color: "#c3c8cf", roughness: 0.38, metalness: 0.9, clearcoat: 0 },
    front: "dot",
    camera: "single",
  },
};

interface Props {
  config: SlateConfig;
  /** State colour: tints the screen's rings. */
  tint: string;
  /** Not live: the screen darkens. */
  dim: boolean;
}

export function Slate({ config: c, tint, dim }: Props) {
  const { w, h, d } = c;
  const top = d / 2;
  const sw = w - 2 * c.bezel;
  const sh = h - 2 * c.bezel;
  const tex = useScreenTexture(tint, sw / sh);
  const bottom = -d / 2;

  return (
    <group>
      {/* Frame and body. */}
      <Slab w={w} h={h} d={d} radius={c.radius} bevel={Math.min(0.0013, d * 0.18)}>
        <meshStandardMaterial color={c.frame.color} metalness={c.frame.metalness} roughness={c.frame.roughness} />
      </Slab>

      {/* Front glass, then the screen. */}
      <Face w={w - 0.0009} h={h - 0.0009} radius={c.radius - 0.0005} position={[0, top + 0.00018, 0]}>
        <GlassMaterial />
      </Face>
      <Face w={sw} h={sh} radius={Math.max(c.radius - c.bezel * 0.9, 0.003)} position={[0, top + 0.00034, 0]}>
        <meshBasicMaterial map={tex} color={dim ? "#4a4f57" : "#ffffff"} toneMapped={false} />
      </Face>

      <FrontCamera config={c} y={top + 0.0005} />

      {/* Back glass. */}
      <Face w={w - 0.0009} h={h - 0.0009} radius={c.radius - 0.0005} position={[0, bottom - 0.00018, 0]} down>
        <meshPhysicalMaterial
          color={c.back.color}
          roughness={c.back.roughness}
          metalness={c.back.metalness}
          clearcoat={c.back.clearcoat}
          clearcoatRoughness={0.1}
        />
      </Face>
      <BackCamera config={c} y={bottom - 0.00018} />

      {/* Side buttons. */}
      {c.camera !== "single" ? (
        <>
          <Button x={w / 2 + 0.0002} z={-h * 0.13} len={0.0165} d={d} color={c.frame.color} rough={c.frame.roughness} />
          <Button x={-w / 2 - 0.0002} z={-h * 0.17} len={0.0095} d={d} color={c.frame.color} rough={c.frame.roughness} />
          <Button x={-w / 2 - 0.0002} z={-h * 0.07} len={0.0125} d={d} color={c.frame.color} rough={c.frame.roughness} />
          <Button x={-w / 2 - 0.0002} z={h * 0.01} len={0.0125} d={d} color={c.frame.color} rough={c.frame.roughness} />
        </>
      ) : (
        <>
          <Button x={w / 2 + 0.0002} z={h * 0.12} len={0.018} d={d} color={c.frame.color} rough={c.frame.roughness} />
          <Button z={-h / 2 - 0.0002} x={w * 0.25} len={0.014} d={d} color={c.frame.color} rough={c.frame.roughness} along="x" />
        </>
      )}
    </group>
  );
}

function Button({
  x,
  z,
  len,
  d,
  color,
  rough,
  along = "z",
}: {
  x: number;
  z: number;
  len: number;
  d: number;
  color: string;
  rough: number;
  along?: "x" | "z";
}) {
  const args: [number, number, number] = along === "z" ? [0.0016, d * 0.4, len] : [len, d * 0.4, 0.0016];
  return (
    <RoundedBox args={args} radius={0.0006} smoothness={2} position={[x, 0, z]}>
      <meshStandardMaterial color={color} metalness={1} roughness={Math.min(rough + 0.1, 1)} />
    </RoundedBox>
  );
}

function FrontCamera({ config: c, y }: { config: SlateConfig; y: number }) {
  const { h, bezel } = c;
  if (c.front === "island") {
    return (
      <Face w={0.0208} h={0.0062} radius={0.0031} position={[0, y, -(h / 2 - 0.0074)]}>
        <meshBasicMaterial color="#000000" />
      </Face>
    );
  }
  if (c.front === "notch") {
    return (
      <Face w={0.0262} h={0.0074} radius={0.0034} position={[0, y, -(h / 2 - bezel - 0.0037 + 0.0008)]}>
        <meshBasicMaterial color="#000000" />
      </Face>
    );
  }
  if (c.front === "punch") {
    return (
      <Face w={0.0036} h={0.0036} radius={0.0018} position={[0, y, -(h / 2 - bezel - 0.0034)]}>
        <meshBasicMaterial color="#000000" />
      </Face>
    );
  }
  return (
    <Face w={0.0028} h={0.0028} radius={0.0014} position={[0, y, -(h / 2 - bezel / 2)]}>
      <meshStandardMaterial color="#05070a" roughness={0.1} />
    </Face>
  );
}

function BackCamera({ config: c, y }: { config: SlateConfig; y: number }) {
  const { w, h, d } = c;
  const edgeZ = -h / 2;

  if (c.camera === "plateau") {
    const ph = 0.0345;
    const th = 0.0017;
    const pz = edgeZ + ph / 2 + 0.0012;
    return (
      <group>
        <Slab w={w - 0.0008} h={ph} d={th} radius={0.0072} bevel={0.0005} position={[0, y - th / 2, pz]}>
          <meshStandardMaterial color={c.frame.color} metalness={1} roughness={0.34} />
        </Slab>
        <Lens radius={0.0068} position={[0.0215, y - th, pz - 0.0085]} />
        <Lens radius={0.0068} position={[0.0215, y - th, pz + 0.0085]} />
        <Lens radius={0.0068} position={[0.0058, y - th, pz]} />
        <mesh position={[-0.019, y - th - 0.0003, pz - 0.0078]} rotation={[Math.PI, 0, 0]}>
          <cylinderGeometry args={[0.0028, 0.0028, 0.0006, 20]} />
          <meshStandardMaterial color="#e9e3d2" roughness={0.3} />
        </mesh>
        <mesh position={[-0.019, y - th - 0.0003, pz + 0.0085]} rotation={[Math.PI, 0, 0]}>
          <cylinderGeometry args={[0.0026, 0.0026, 0.0006, 20]} />
          <meshStandardMaterial color="#05070a" roughness={0.1} />
        </mesh>
      </group>
    );
  }

  if (c.camera === "square") {
    const s = 0.0345;
    const th = 0.0012;
    const cx = w / 2 - 0.0042 - s / 2;
    const cz = edgeZ + 0.0042 + s / 2;
    return (
      <group>
        <Slab w={s} h={s} d={th} radius={0.0078} bevel={0.0004} position={[cx, y - th / 2, cz]}>
          <meshPhysicalMaterial color="#2c313b" roughness={0.12} clearcoat={1} metalness={0.2} />
        </Slab>
        <Lens radius={0.0069} position={[cx - 0.0082, y - th, cz - 0.0082]} />
        <Lens radius={0.0069} position={[cx + 0.0082, y - th, cz + 0.0082]} />
        <mesh position={[cx + 0.0095, y - th - 0.0003, cz - 0.0095]} rotation={[Math.PI, 0, 0]}>
          <cylinderGeometry args={[0.0024, 0.0024, 0.0006, 20]} />
          <meshStandardMaterial color="#efe9d8" roughness={0.3} />
        </mesh>
      </group>
    );
  }

  if (c.camera === "round") {
    const s = 0.0425;
    const th = 0.0016;
    const cx = w / 2 - 0.0036 - s / 2;
    const cz = edgeZ + 0.0036 + s / 2;
    return (
      <group>
        <Slab w={s} h={s} d={th} radius={0.0105} bevel={0.0005} position={[cx, y - th / 2, cz]}>
          <meshStandardMaterial color="#14181d" metalness={0.5} roughness={0.35} />
        </Slab>
        <mesh position={[cx, y - th - 0.0003, cz]} rotation={[Math.PI, 0, 0]}>
          <cylinderGeometry args={[0.0188, 0.0188, 0.0007, 56]} />
          <meshStandardMaterial color="#0b0e12" metalness={0.8} roughness={0.22} />
        </mesh>
        <Lens radius={0.0072} position={[cx - 0.0085, y - th - 0.0004, cz - 0.0085]} ring="#8c929a" />
        <Lens radius={0.0072} position={[cx + 0.0085, y - th - 0.0004, cz - 0.0085]} ring="#8c929a" />
        <Lens radius={0.0072} position={[cx - 0.0085, y - th - 0.0004, cz + 0.0085]} ring="#8c929a" />
        <mesh position={[cx + 0.0092, y - th - 0.0008, cz + 0.0092]} rotation={[Math.PI, 0, 0]}>
          <cylinderGeometry args={[0.0024, 0.0024, 0.0006, 20]} />
          <meshStandardMaterial color="#e6e0cd" roughness={0.3} />
        </mesh>
      </group>
    );
  }

  // Single lens in the corner.
  const cx = w / 2 - 0.0125;
  const cz = edgeZ + 0.0125;
  return (
    <group>
      <Lens radius={0.0046} position={[cx, y, cz]} ring="#9aa0a8" />
      <mesh position={[cx - 0.0125, y - 0.0003, cz]} rotation={[Math.PI, 0, 0]}>
        <cylinderGeometry args={[0.0018, 0.0018, 0.0006, 16]} />
        <meshStandardMaterial color="#05070a" roughness={0.1} />
      </mesh>
      <mesh position={[cx, y - 0.0001, cz + d * 0]} />
    </group>
  );
}
