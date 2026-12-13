"use client";

import { type BeepBeepSession, createDistanceTracker } from "@beep-beep/sdk";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDinoChannel } from "../dino/useDinoChannel";
import type { ConnectionState } from "../motion/MotionClient";
import type { DeviceInfo, Member, MotionSample, PeerId } from "../motion/protocol";
import type { LiveSample } from "../motion/samples";
import type { MotionSession } from "../motion/useMotionSession";
import { sendDeviceUpdate, sendMotionRaw } from "./peerClient";

/** Never send faster than the server's MOTION_MAX_HZ (60); ~30 Hz is plenty for the map. */
const MIN_MOTION_INTERVAL_MS = 33;

const toMembers = (peers: BeepBeepSession["peers"]): Member[] =>
  peers.map((p) => ({ id: p.id, name: p.name, role: p.role, status: p.status, device: null }));

/**
 * The phone's seat in the room. The SDK Session plays and records the Chirps and the same socket
 * carries this device's Motion; the Dino relay carries the Dino's state, visits and bumps. Every
 * Round's distances (each member gets them) feed the Dino, smoothed. Shaped like
 * `useMotionSession` so the phone views keep working unchanged. The caller owns the Session.
 */
export function usePeerSession(session: BeepBeepSession, device: DeviceInfo | null, name: string): MotionSession {
  const [connection, setConnection] = useState<ConnectionState>(session.connection);
  const [members, setMembers] = useState(() => toMembers(session.peers));
  // The seat keeps its id through resumes; a Session that cannot resume is replaced by the caller.
  const [selfId] = useState<PeerId>(() => session.self.id);
  const samples = useRef(new Map<PeerId, LiveSample>());
  const lastMotionAt = useRef(0);
  const dino = useDinoChannel({ code: session.code, peerId: selfId, name, role: "peer" });
  const { setMeasured, sendBumpSample } = dino;

  useEffect(() => {
    const offs = [session.on("state", setConnection), session.on("peers", (p) => setMembers(toMembers(p)))];
    return () => offs.forEach((off) => off());
  }, [session]);

  // Measured distances: the same smoothing as the host (median window, outlier gate, Kalman).
  useEffect(() => {
    const tracker = createDistanceTracker({
      windowSize: 7,
      minGateCm: 5,
      gateSpreads: 3,
      followRounds: 3,
      measurementNoiseCm: 2,
      processNoiseCm: 0.25,
      staleAfterMs: 15_000,
    });
    return session.on("round", (r) => {
      tracker.update(r);
      for (const d of r.distances) {
        const cm = tracker.get(d.a, d.b)?.smoothedCm ?? d.cm;
        if (cm !== null) setMeasured({ a: d.a, b: d.b, cm });
      }
    });
  }, [session, setMeasured]);

  // Battery and the like: the join already carried the first value.
  const sentDevice = useRef(device);
  useEffect(() => {
    if (device && device !== sentDevice.current) sendDeviceUpdate(device);
    sentDevice.current = device;
  }, [device]);

  const sendMotion = useCallback(
    (sample: MotionSample) => {
      sendBumpSample(sample);
      const now = performance.now();
      if (now - lastMotionAt.current < MIN_MOTION_INTERVAL_MS) return;
      lastMotionAt.current = now;
      sendMotionRaw(sample);
    },
    [sendBumpSample],
  );

  return {
    connection,
    selfId,
    members,
    samples,
    dinoStates: dino.dinoStates,
    pairDistances: dino.pairDistances,
    sendMotion,
    sendDinoState: dino.sendDinoState,
    sendDinoEvent: dino.sendDinoEvent,
    sendRoomDistance: dino.sendRoomDistance,
    subscribeDinoEvents: dino.subscribeDinoEvents,
  };
}
