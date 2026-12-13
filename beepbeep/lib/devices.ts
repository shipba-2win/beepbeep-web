import type { DeviceSnapshot, ModelKind } from "./types";

export interface ModelSpec {
  kind: ModelKind;
  /** Display name, also used as the device label in the simulator. */
  name: string;
  /** Body size in mm: width, height (long side), thickness. Laptops: width, depth, base thickness. */
  sizeMm: DeviceSnapshot["sizeMm"];
  isHost: boolean;
  /** Metres above the device centre where its tag floats. */
  tagLift: number;
}

/** Browsers cannot report physical size, so sizes come from this table by model kind. */
export const MODELS: Record<ModelKind, ModelSpec> = {
  iphone17: { kind: "iphone17", name: "iPhone 17", sizeMm: { w: 71.9, h: 150, d: 8.75 }, isHost: false, tagLift: 0.1 },
  iphone14: { kind: "iphone14", name: "iPhone 14", sizeMm: { w: 71.5, h: 146.7, d: 7.8 }, isHost: false, tagLift: 0.1 },
  android: { kind: "android", name: "Xiaomi 14", sizeMm: { w: 71.5, h: 152.8, d: 8.2 }, isHost: false, tagLift: 0.1 },
  tablet: { kind: "tablet", name: "Tablet", sizeMm: { w: 178.5, h: 247.6, d: 5.3 }, isHost: false, tagLift: 0.16 },
  laptop: { kind: "laptop", name: "ThinkPad", sizeMm: { w: 315, h: 215, d: 17.7 }, isHost: true, tagLift: 0.27 },
};

export const PHONE_KINDS: ModelKind[] = ["iphone17", "iphone14", "android", "tablet"];

/** Best guess of a model from a user-agent style label, for real devices that do not name a kind. */
export function kindFromLabel(label: string): ModelKind {
  if (/iPad|tablet/i.test(label)) return "tablet";
  if (/iPhone/i.test(label)) return /iOS 1[0-6]\b/.test(label) ? "iphone14" : "iphone17";
  if (/Android/i.test(label)) return "android";
  if (/Mac|Windows|Linux|ThinkPad/i.test(label)) return "laptop";
  return "android";
}
