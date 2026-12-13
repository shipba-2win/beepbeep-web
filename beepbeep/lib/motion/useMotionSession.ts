"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type ConnectionState, MotionClient, stablePeerId } from "./MotionClient";
import type {
  DeviceInfo,
  DinoEventPayload,
  DinoStatePayload,
  Member,
  MemberRole,
  MotionSample,
  PeerId,
  RoomDistancePayload,
  SessionCode,
} from "./protocol";
import { type LiveSample, recordSample } from "./samples";

export type { LiveSample } from "./samples";

export type { ConnectionState } from "./MotionClient";

export type MotionSessionOptions = {
  code: SessionCode;
  name: string;
  role: MemberRole;
  device: DeviceInfo | null;
  /** Don't connect until true (e.g. until the user tapped "start"). */
  enabled?: boolean;
};

export type MotionSession = {
  connection: ConnectionState;
  selfId: PeerId;
  members: Member[];
  /** Latest sample per Peer. A ref so 60 Hz updates don't re-render React; read it in useFrame. */
  samples: React.RefObject<Map<PeerId, LiveSample>>;
  /** Latest Tamagotchi dino state per Peer. */
  dinoStates: Record<PeerId, DinoStatePayload>;
  /** Shared pair distances broadcast over the relay (keyed by sorted "a|b"). */
  pairDistances: React.RefObject<Map<string, RoomDistancePayload>>;
  /** Send this device's Motion. No-op while not connected. */
  sendMotion: (sample: MotionSample) => void;
  /** Broadcast this device's Dino state. */
  sendDinoState: (state: DinoStatePayload) => void;
  /** Broadcast a Dino interaction or cross-screen visit event. */
  sendDinoEvent: (event: DinoEventPayload) => void;
  /** Broadcast a pair distance to the session. */
  sendRoomDistance: (distance: RoomDistancePayload) => void;
  /** Subscribe to incoming Dino events from other devices or the relay. */
  subscribeDinoEvents: (listener: (peerId: PeerId, event: DinoEventPayload) => void) => () => void;
};

export function useMotionSession(opts: MotionSessionOptions): MotionSession {
  const { code, name, role, device, enabled = true } = opts;
  const [connection, setConnection] = useState<ConnectionState>("connecting");
  const [members, setMembers] = useState<Member[]>([]);
  const [dinoStates, setDinoStates] = useState<Record<PeerId, DinoStatePayload>>({});
  const [selfId, setSelfId] = useState(stablePeerId);
  const samples = useRef(new Map<PeerId, LiveSample>());
  const pairDistances = useRef(new Map<string, RoomDistancePayload>());
  const dinoEventListeners = useRef(new Set<(peerId: PeerId, event: DinoEventPayload) => void>());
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

  const recordDinoState = useCallback((peerId: PeerId, state: DinoStatePayload) => {
    setDinoStates((prev) => ({ ...prev, [peerId]: state }));
  }, []);

  const dispatchDinoEvent = useCallback((peerId: PeerId, event: DinoEventPayload) => {
    for (const l of dinoEventListeners.current) l(peerId, event);
  }, []);

  const recordRoomDistance = useCallback((d: RoomDistancePayload) => {
    const key = d.a < d.b ? `${d.a}|${d.b}` : `${d.b}|${d.a}`;
    pairDistances.current.set(key, d);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const client = new MotionClient(code, joinRef.current);
    clientRef.current = client;
    const offs = [
      client.on("connection", setConnection),
      client.on("members", setMembers),
      client.on("self", (id) => setSelfId(id)),
      client.on("motion", record),
      client.on("dinoState", recordDinoState),
      client.on("dinoEvent", dispatchDinoEvent),
      client.on("roomDistance", recordRoomDistance),
    ];
    client.start();
    return () => {
      offs.forEach((off) => off());
      client.stop();
      clientRef.current = null;
    };
  }, [code, enabled, record, recordDinoState, dispatchDinoEvent, recordRoomDistance]);

  const sendMotion = useCallback((sample: MotionSample) => clientRef.current?.sendMotion(sample), []);
  const sendDinoState = useCallback((state: DinoStatePayload) => clientRef.current?.sendDinoState(state), []);
  const sendDinoEvent = useCallback((event: DinoEventPayload) => clientRef.current?.sendDinoEvent(event), []);
  const sendRoomDistance = useCallback((d: RoomDistancePayload) => clientRef.current?.sendRoomDistance(d), []);
  const subscribeDinoEvents = useCallback((listener: (peerId: PeerId, event: DinoEventPayload) => void) => {
    dinoEventListeners.current.add(listener);
    return () => void dinoEventListeners.current.delete(listener);
  }, []);

  return {
    connection,
    selfId,
    members,
    samples,
    dinoStates,
    pairDistances,
    sendMotion,
    sendDinoState,
    sendDinoEvent,
    sendRoomDistance,
    subscribeDinoEvents,
  };
}
