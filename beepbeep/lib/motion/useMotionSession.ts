"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type ConnectionState, MotionClient, stablePeerId } from "./MotionClient";
import type { DeviceInfo, Member, MemberRole, MotionSample, PeerId, SessionCode } from "./protocol";

export type { ConnectionState } from "./MotionClient";

export type LiveSample = {
  sample: MotionSample;
  /** Local clock when it arrived. */
  receivedAt: number;
  /** Samples per second over the last full second, for the monitor. */
  hz: number;
  windowStart: number;
  windowCount: number;
};

export type MotionSessionOptions = {
  code: SessionCode;
  name: string;
  role: MemberRole;
  device: DeviceInfo | null;
  /** Use fake Peers instead of the relay. Number of fake phones. */
  mock?: number;
  /** Don't connect until true (e.g. until the user tapped "start"). */
  enabled?: boolean;
};

export type MotionSession = {
  connection: ConnectionState;
  selfId: PeerId;
  members: Member[];
  /** Latest sample per Peer. A ref so 60 Hz updates don't re-render React; read it in useFrame. */
  samples: React.RefObject<Map<PeerId, LiveSample>>;
  /** Send this device's Motion. No-op while not connected. */
  sendMotion: (sample: MotionSample) => void;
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

export function useMotionSession(opts: MotionSessionOptions): MotionSession {
  const { code, name, role, device, mock = 0, enabled = true } = opts;
  const [connection, setConnection] = useState<ConnectionState>("connecting");
  const [members, setMembers] = useState<Member[]>([]);
  const [selfId] = useState(stablePeerId);
  const samples = useRef(new Map<PeerId, LiveSample>());
  const clientRef = useRef<MotionClient | null>(null);
  // Keep the latest join payload without reconnecting when e.g. battery changes.
  const joinRef = useRef({ name, role, device });
  useEffect(() => {
    joinRef.current = { name, role, device };
    clientRef.current?.updateJoin(joinRef.current);
  }, [name, role, device]);

  const record = useCallback((peerId: PeerId, sample: MotionSample) => {
    recordSample(samples.current, peerId, sample);
  }, []);

  useEffect(() => {
    if (!enabled || mock) return;
    const client = new MotionClient(code, joinRef.current, selfId);
    clientRef.current = client;
    const offs = [client.on("connection", setConnection), client.on("members", setMembers), client.on("motion", record)];
    client.start();
    return () => {
      offs.forEach((off) => off());
      client.stop();
      clientRef.current = null;
    };
  }, [code, enabled, mock, selfId, record]);

  // Fake phones for building the monitor without devices.
  const fakes = useMemo(() => makeFakeMembers(mock), [mock]);
  useEffect(() => {
    if (!enabled || !mock) return;
    const start = performance.now();
    const timer = setInterval(() => {
      const t = (performance.now() - start) / 1000;
      fakes.forEach((m, i) => record(m.id, fakeSample(t, i)));
    }, 50);
    return () => clearInterval(timer);
  }, [enabled, mock, fakes, record]);

  const sendMotion = useCallback((sample: MotionSample) => clientRef.current?.sendMotion(sample), []);

  if (mock) {
    const self: Member = { id: selfId, name, role, status: "connected", device };
    return { connection: "connected", selfId, members: [self, ...fakes], samples, sendMotion };
  }
  return { connection, selfId, members, samples, sendMotion };
}

// --- mock --------------------------------------------------------------------

const FAKE = [
  { name: "Pixel 8", label: "Android 14 · Pixel 8" },
  { name: "iPhone", label: "iPhone · iOS 18" },
  { name: "Galaxy S24", label: "Android 14 · SM-S921B" },
  { name: "Moto G", label: "Android 13 · moto g84" },
  { name: "iPhone SE", label: "iPhone · iOS 17" },
];

function makeFakeMembers(n: number): Member[] {
  return Array.from({ length: n }, (_, i) => {
    const f = FAKE[i % FAKE.length];
    return {
      id: `p_fake${i + 1}`,
      name: f.name,
      role: "peer",
      status: "connected",
      device: {
        label: f.label,
        userAgent: "mock",
        screen: { w: 390, h: 844, dpr: 3 },
        hasOrientation: true,
        battery: Math.round((0.3 + 0.6 * ((i * 37) % 10) / 10) * 100) / 100,
      },
    };
  });
}

/** Each fake phone does something different so poses and flips are easy to eyeball. */
function fakeSample(t: number, i: number): MotionSample {
  const s = t * (0.6 + i * 0.15);
  let alpha = (s * 30 + i * 70) % 360;
  let beta = 20 * Math.sin(s);
  let gamma = 25 * Math.sin(s * 1.3);
  if (i % 3 === 1) beta = (s * 45) % 360 > 180 ? ((s * 45) % 360) - 360 : (s * 45) % 360; // flips over
  if (i % 3 === 2) {
    beta = 70 + 15 * Math.sin(s * 2); // held upright, swaying
    alpha = 30 * Math.sin(s * 0.5);
  }
  if (i % 3 === 0) gamma = 80 * Math.sin(s * 0.7); // rolls onto its side
  const shake = i % 2 === 0 && Math.sin(t * 0.5 + i) > 0.9 ? 6 + 4 * Math.random() : 0.1;
  return {
    orientation: { alpha: (alpha + 360) % 360, beta, gamma, screenAngle: 0 },
    accel: shake,
    rotationRate: Math.abs(45 * Math.cos(s)),
    t: Date.now(),
  };
}
