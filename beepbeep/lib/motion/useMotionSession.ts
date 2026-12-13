"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type ConnectionState, MotionClient, stablePeerId } from "./MotionClient";
import type { DeviceInfo, Member, MemberRole, MotionSample, PeerId, SessionCode } from "./protocol";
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
  /** Send this device's Motion. No-op while not connected. */
  sendMotion: (sample: MotionSample) => void;
};

export function useMotionSession(opts: MotionSessionOptions): MotionSession {
  const { code, name, role, device, enabled = true } = opts;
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
    if (!enabled) return;
    const client = new MotionClient(code, joinRef.current, selfId);
    clientRef.current = client;
    const offs = [client.on("connection", setConnection), client.on("members", setMembers), client.on("motion", record)];
    client.start();
    return () => {
      offs.forEach((off) => off());
      client.stop();
      clientRef.current = null;
    };
  }, [code, enabled, selfId, record]);

  const sendMotion = useCallback((sample: MotionSample) => clientRef.current?.sendMotion(sample), []);

  return { connection, selfId, members, samples, sendMotion };
}
