import type { DeviceSnapshot } from "./types";

/** Body sizes in mm: width, height, thickness. Browsers cannot report physical size, so this is a lookup. */
export const KNOWN_MODELS: Record<string, DeviceSnapshot["sizeMm"]> = {
  "iPhone 15": { w: 71.6, h: 147.6, d: 7.8 },
  "iPhone 15 Pro Max": { w: 76.7, h: 159.9, d: 8.3 },
  "Pixel 8": { w: 70.8, h: 150.5, d: 8.9 },
  "Galaxy S24": { w: 70.6, h: 147, d: 7.6 },
  "Moto G": { w: 74.5, h: 162, d: 8.4 },
  "MacBook 14": { w: 312.6, h: 221.2, d: 15.5 },
};

export const DEFAULT_SIZE = { w: 71, h: 147, d: 8 } as const;

export function sizeFor(model: string | undefined): DeviceSnapshot["sizeMm"] {
  return (model && KNOWN_MODELS[model]) || { ...DEFAULT_SIZE };
}
