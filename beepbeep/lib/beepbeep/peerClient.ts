import { type BeepBeepClient, createBeepBeepClient } from "@beep-beep/sdk";
import type { DeviceInfo, MotionSample } from "../motion/protocol";
import { serverUrl } from "./config";

/**
 * One SDK client per page for this device acting as a Peer (audio, Rounds). The SDK cannot send
 * `device`, `device.update` or `peer.motion`, so it gets a WebSocket subclass that adds `device`
 * to the join and lets us write those messages on the same seat.
 */
let client: BeepBeepClient | undefined;
let socket: WebSocket | undefined;
let device: DeviceInfo | null = null;

export function setDevice(next: DeviceInfo | null) {
  device = next;
}

export function peerClient(): BeepBeepClient {
  if (client) return client;
  class BridgedSocket extends WebSocket {
    constructor(url: string) {
      super(url);
      socket = this;
    }
    override send(data: Parameters<WebSocket["send"]>[0]) {
      if (typeof data !== "string") return super.send(data);
      const msg = JSON.parse(data);
      if ((msg.type === "session.join" || msg.type === "session.create") && device) msg.device = device;
      super.send(JSON.stringify(msg));
    }
  }
  client = createBeepBeepClient(
    // The server holds a seat for 60 s; 20 attempts keep trying for about as long.
    { serverUrl: serverUrl(), reconnect: { maxAttempts: 20 } },
    { WebSocket: BridgedSocket },
  );
  return client;
}

function raw(msg: object) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
}

export const sendMotionRaw = (sample: MotionSample) => raw({ type: "peer.motion", sample });
export const sendDeviceUpdate = (d: DeviceInfo) => {
  device = d;
  raw({ type: "device.update", device: d });
};
