import {
  type DeviceInfo,
  type DinoEventPayload,
  type DinoStatePayload,
  type Member,
  type MemberRole,
  MOTION_PATH,
  type MotionClientMessage,
  type MotionSample,
  type PeerId,
  parseMotionServerMessage,
  type RoomDistancePayload,
  type SessionCode,
} from "./protocol";

/** Same names as @beepbeep/sdk's ConnectionState. */
export type ConnectionState = "connecting" | "connected" | "reconnecting" | "closed";

export type JoinInfo = { name: string; role: MemberRole; device: DeviceInfo | null };

export type MotionClientEvents = {
  connection: (state: ConnectionState) => void;
  members: (members: Member[]) => void;
  motion: (peerId: PeerId, sample: MotionSample) => void;
  dinoState: (peerId: PeerId, state: DinoStatePayload) => void;
  dinoEvent: (peerId: PeerId, event: DinoEventPayload) => void;
  roomDistance: (distance: RoomDistancePayload) => void;
};

/**
 * Where the Motion relay lives. Same origin by default (server.mjs serves pages and relay on one
 * port); set NEXT_PUBLIC_MOTION_URL when the web is hosted apart from it, e.g. on Vercel,
 * which cannot keep WebSockets open: wss://beepbeep-relay.onrender.com/motion
 */
export function motionUrl(): string {
  const configured = process.env.NEXT_PUBLIC_MOTION_URL;
  if (configured) return configured;
  const { protocol, host } = window.location;
  return `${protocol === "https:" ? "wss:" : "ws:"}//${host}${MOTION_PATH}`;
}

const PEER_ID_KEY = "beepbeep.peerId";

/** Stable per tab (sessionStorage) so a reconnect or reload keeps the same seat. */
export function stablePeerId(): PeerId {
  if (typeof window === "undefined") return "p_ssr";
  let id = sessionStorage.getItem(PEER_ID_KEY);
  if (!id) {
    id = `p_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(PEER_ID_KEY, id);
  }
  return id;
}

/**
 * One member's connection to the Motion relay, with exponential-backoff reconnect.
 * Browser only. Replace with the SDK's BeepBeepSession once it carries `peer.motion`.
 */
export class MotionClient {
  readonly selfId: PeerId;
  private ws: WebSocket | null = null;
  private stopped = true;
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private handlers: { [E in keyof MotionClientEvents]: Set<MotionClientEvents[E]> } = {
    connection: new Set(),
    members: new Set(),
    motion: new Set(),
    dinoState: new Set(),
    dinoEvent: new Set(),
    roomDistance: new Set(),
  };

  constructor(
    readonly code: SessionCode,
    private join: JoinInfo,
    selfId: PeerId = stablePeerId(),
  ) {
    this.selfId = selfId;
  }

  on<E extends keyof MotionClientEvents>(event: E, handler: MotionClientEvents[E]): () => void {
    this.handlers[event].add(handler);
    return () => void this.handlers[event].delete(handler);
  }

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this.attempt = 0;
    this.connect();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    this.ws?.close();
    this.ws = null;
    this.emit("connection", "closed");
  }

  /** Update name/role/device; re-announced right away if connected. */
  updateJoin(join: JoinInfo) {
    this.join = join;
    this.sendJoin();
  }

  /** Send this device's Motion. Dropped while not connected: a stale sample is worthless. */
  sendMotion(sample: MotionSample) {
    this.send({ type: "peer.motion", sample });
  }

  /** Broadcast this phone's Dino Tamagotchi state. */
  sendDinoState(state: DinoStatePayload) {
    this.send({ type: "dino.state", state });
  }

  /** Broadcast a Dino interaction or cross-screen visit event. */
  sendDinoEvent(event: DinoEventPayload) {
    this.send({ type: "dino.event", event });
  }

  /** Broadcast a measured or demo pair distance to all peers in the session. */
  sendRoomDistance(distance: RoomDistancePayload) {
    this.send({ type: "room.distance", distance });
  }

  private connect() {
    this.emit("connection", this.attempt === 0 ? "connecting" : "reconnecting");
    const ws = new WebSocket(motionUrl());
    this.ws = ws;
    ws.onopen = () => {
      this.attempt = 0;
      this.emit("connection", "connected");
      this.sendJoin();
    };
    ws.onmessage = (ev) => {
      const msg = parseMotionServerMessage(String(ev.data));
      if (!msg) return;
      if (msg.type === "motion.members") this.emit("members", msg.members);
      else if (msg.type === "peer.motion") this.emit("motion", msg.peerId, msg.sample);
      else if (msg.type === "dino.state") this.emit("dinoState", msg.peerId, msg.state);
      else if (msg.type === "dino.event") this.emit("dinoEvent", msg.peerId, msg.event);
      else if (msg.type === "room.distance") this.emit("roomDistance", msg.distance);
    };
    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      if (this.stopped) return;
      this.attempt++;
      this.emit("connection", "reconnecting");
      this.retryTimer = setTimeout(() => this.connect(), Math.min(8000, 300 * 2 ** this.attempt));
    };
  }

  private sendJoin() {
    this.send({ type: "motion.join", code: this.code, peerId: this.selfId, ...this.join });
  }

  private send(msg: MotionClientMessage) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private emit<E extends keyof MotionClientEvents>(event: E, ...args: Parameters<MotionClientEvents[E]>) {
    for (const h of this.handlers[event]) (h as (...a: Parameters<MotionClientEvents[E]>) => void)(...args);
  }
}
