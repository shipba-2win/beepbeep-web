import type { DeviceSnapshot } from "./types";

/** One colour per device, used for its screen, floor ring, name and list row. No violet. */
const PALETTE = ["#60a5fa", "#f472b6", "#34d399", "#fbbf24", "#22d3ee", "#f87171"] as const;

/** The host laptop stays neutral so the phones carry the colour. */
export const HOST_COLOR = "#aeb8c6";

export function identityColor(device: DeviceSnapshot, devices: DeviceSnapshot[]): string {
  if (device.isHost) return HOST_COLOR;
  if (device.color) return device.color;
  const phones = devices.filter((d) => !d.isHost);
  return PALETTE[Math.max(0, phones.findIndex((d) => d.id === device.id)) % PALETTE.length];
}
