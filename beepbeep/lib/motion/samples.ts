import type { MotionSample, PeerId } from "./protocol";

export type LiveSample = {
  sample: MotionSample;
  /** Local clock when it arrived. */
  receivedAt: number;
  /** Samples per second over the last full second, for the monitor. */
  hz: number;
  windowStart: number;
  windowCount: number;
};

/** Updates the per-Peer sample map, counting samples per one-second window for the rate readout. */
export function recordSample(map: Map<PeerId, LiveSample>, peerId: PeerId, sample: MotionSample) {
  const now = performance.now();
  // Count per window: averaging 1/dt overestimates when network delivery is bursty.
  let { hz, windowStart, windowCount } = map.get(peerId) ?? { hz: 0, windowStart: now, windowCount: 0 };
  windowCount++;
  if (now - windowStart >= 1000) {
    hz = (windowCount * 1000) / (now - windowStart);
    windowStart = now;
    windowCount = 0;
  }
  map.set(peerId, { sample, receivedAt: now, hz, windowStart, windowCount });
}
