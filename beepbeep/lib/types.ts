/**
 * Data shapes the UI consumes. They mirror what the ranging SDK will emit
 * (see GLOSSARY.md in beepbeep-sdk). When `packages/protocol` ships, replace
 * these with its zod-derived types; nothing else in the UI should need to change.
 */

export type ModelKind = "iphone17" | "iphone14" | "android" | "tablet" | "laptop";

export type DeviceState = "connecting" | "ready" | "reconnecting" | "lost";

/** Quaternion as [x, y, z, w], device frame to world frame. */
export type Quat = readonly [number, number, number, number];

export interface DeviceSnapshot {
  id: string;
  label: string;
  state: DeviceState;
  /** Which 3D model represents this device. */
  kind: ModelKind;
  /** Physical body size in millimetres: width, height, thickness. */
  sizeMm: { w: number; h: number; d: number };
  orientation: Quat;
  /** Laptop running the session, as opposed to a phone. */
  isHost: boolean;
  /** Acceleration magnitude without gravity, m/s², from the device's motion sensor. Drives the shake. */
  accel?: number | null;
  /** Colour of the lit screen, so the same phone keeps its colour in every view. */
  color?: string;
  /** Live sensor facts from a real device. Absent for simulated devices: never invent them. */
  telemetry?: Telemetry;
  /**
   * Whether the device can take part in Rounds (the server counts it ready: mic and speaker on).
   * Absent for simulated devices.
   */
  mic?: "ready" | "off";
}

export interface Telemetry {
  /** Motion samples per second actually received. */
  hz: number;
  /** Milliseconds since the last Motion sample. */
  ageMs: number;
  /** 0 to 1, when the browser exposes the Battery API. */
  battery: number | null;
  /** Rotation rate magnitude, degrees per second. */
  rotationRate: number | null;
  /** Best-effort platform label, e.g. "Android 14 · Pixel 8". */
  platform: string | null;
}

/** One pair distance. `cm: null` means the pair was not detected this round. */
export interface PairDistance {
  a: string;
  b: string;
  cm: number | null;
  /** 0 to 1. Low values are drawn dimmer. */
  confidence: number;
}

export interface RangingSnapshot {
  /** Milliseconds since epoch. */
  t: number;
  devices: DeviceSnapshot[];
  distances: PairDistance[];
}

export interface RangingSource {
  subscribe(listener: (snapshot: RangingSnapshot) => void): () => void;
  /** Fires when a device emits its chirp, so the scene can draw the ring. */
  subscribeChirps(listener: (deviceId: string) => void): () => void;
  getSnapshot(): RangingSnapshot;
}

export const DEFAULT_PHONE_MM = { w: 71, h: 147, d: 8 } as const;
