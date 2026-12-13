"use client";

import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import type {
  DinoEventPayload,
  DinoStatePayload,
  MemberRole,
  MotionSample,
  PeerId,
  RoomDistancePayload,
} from "../motion/protocol";
import { SessionCode } from "../motion/protocol";
import { DinoChannel } from "./dinoChannel";

/** A measured distance (from a Round) outranks a hand-set one (the Dino table) for this long. */
export const MEASURED_FRESH_MS = 10_000;
/** Below this the relay's bump detector (6.5 m/s²) cannot fire, so no need to send the sample. */
const BUMP_SEND_ACCEL = 6;

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export interface DinoLink {
  /** Latest Dino state per member, replayed by the relay to whoever joins late. */
  dinoStates: Record<PeerId, DinoStatePayload>;
  /** Current distance per pair (`pairKey`): measured by Rounds, or set by hand on the Dino table. */
  pairDistances: RefObject<Map<string, RoomDistancePayload>>;
  sendDinoState: (state: DinoStatePayload) => void;
  sendDinoEvent: (event: DinoEventPayload) => void;
  /** Hand-set distance (the Dino table): goes to everyone, loses to a fresh measurement. */
  sendRoomDistance: (distance: RoomDistancePayload) => void;
  /** A distance measured by a Round, for this device only. */
  setMeasured: (distance: RoomDistancePayload) => void;
  /** Feed Motion so the relay can detect a bump between two phones. */
  sendBumpSample: (sample: MotionSample) => void;
  subscribeDinoEvents: (listener: (peerId: PeerId, event: DinoEventPayload) => void) => () => void;
  connected: boolean;
}

export function useDinoChannel(opts: {
  code: string;
  /** The member's id on beepbeep-server, so everything lines up with the room. */
  peerId: PeerId | null;
  name: string;
  role: MemberRole;
  enabled?: boolean;
}): DinoLink {
  const { code, peerId, name, role, enabled = true } = opts;
  const [dinoStates, setDinoStates] = useState<Record<PeerId, DinoStatePayload>>({});
  const [connected, setConnected] = useState(false);
  const pairDistances = useRef(new Map<string, RoomDistancePayload>());
  const measuredAt = useRef(new Map<string, number>());
  const listeners = useRef(new Set<(peerId: PeerId, event: DinoEventPayload) => void>());
  const channel = useRef<DinoChannel | null>(null);
  const nameRef = useRef(name);
  useEffect(() => {
    nameRef.current = name;
  }, [name]);

  const live = enabled && peerId !== null && SessionCode.safeParse(code).success;

  useEffect(() => {
    if (!live || !peerId) return;
    const ch = new DinoChannel(code, peerId, nameRef.current, role);
    channel.current = ch;
    const offs = [
      ch.on("open", setConnected),
      ch.on("state", (id, s) => setDinoStates((prev) => ({ ...prev, [id]: s }))),
      ch.on("event", (id, e) => listeners.current.forEach((l) => l(id, e))),
      ch.on("distance", (d) => {
        const key = pairKey(d.a, d.b);
        if (Date.now() - (measuredAt.current.get(key) ?? 0) < MEASURED_FRESH_MS) return;
        pairDistances.current.set(key, d);
      }),
    ];
    ch.start();
    return () => {
      offs.forEach((off) => off());
      ch.stop();
      if (channel.current === ch) channel.current = null;
    };
  }, [live, code, peerId, role]);

  const sendDinoState = useCallback((s: DinoStatePayload) => channel.current?.sendState(s), []);
  const sendDinoEvent = useCallback((e: DinoEventPayload) => channel.current?.sendEvent(e), []);
  const sendRoomDistance = useCallback((d: RoomDistancePayload) => {
    const key = pairKey(d.a, d.b);
    if (Date.now() - (measuredAt.current.get(key) ?? 0) >= MEASURED_FRESH_MS) pairDistances.current.set(key, d);
    channel.current?.sendDistance(d);
  }, []);
  const setMeasured = useCallback((d: RoomDistancePayload) => {
    const key = pairKey(d.a, d.b);
    measuredAt.current.set(key, Date.now());
    pairDistances.current.set(key, d);
  }, []);
  const sendBumpSample = useCallback((sample: MotionSample) => {
    if ((sample.accel ?? 0) >= BUMP_SEND_ACCEL) channel.current?.sendMotion(sample);
  }, []);
  const subscribeDinoEvents = useCallback((listener: (peerId: PeerId, event: DinoEventPayload) => void) => {
    listeners.current.add(listener);
    return () => void listeners.current.delete(listener);
  }, []);

  return {
    dinoStates,
    pairDistances,
    sendDinoState,
    sendDinoEvent,
    sendRoomDistance,
    setMeasured,
    sendBumpSample,
    subscribeDinoEvents,
    connected,
  };
}
