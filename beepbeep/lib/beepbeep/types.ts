import type { Peer, RoundAborted, RoundResult } from "@beep-beep/protocol";
import type { DeviceInfo } from "../motion/protocol";

/** A member as `session.state` reports it; `device` is a server addition the SDK types don't know. */
export type ServerPeer = Peer & { device?: DeviceInfo | null };

export interface ServerState {
  code: string;
  chirp?: { f0Hz: number; f1Hz: number; durationMs: number; fadeMs: number };
  peers: ServerPeer[];
  round: { phase: string } | null;
}

export type ServerMessage = { type: string; [key: string]: unknown };

export type { RoundAborted, RoundResult };

/** Server-side reasons, in the order the UI cares about. */
export function describeError(code: string): string {
  switch (code) {
    case "session-not-found":
      return "That room does not exist (or expired). Create a new one.";
    case "busy":
      return "A measurement is already running.";
    case "not-enough-peers":
      return "At least two devices must be ready to measure.";
    case "forbidden":
      return "This screen cannot start a measurement. Use a device that joined as a peer.";
    case "resume-failed":
      return "The seat expired; reconnecting as a new device.";
    default:
      return code;
  }
}
