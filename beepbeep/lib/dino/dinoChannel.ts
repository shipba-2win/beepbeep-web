import {
  DINO_PATH,
  type DinoEventPayload,
  type DinoStatePayload,
  type MemberRole,
  type MotionSample,
  type PeerId,
  parseMotionServerMessage,
  type RoomDistancePayload,
  type SessionCode,
} from "../motion/protocol";

/** The web server's Dino relay (server.mjs), or NEXT_PUBLIC_DINO_URL where it lives elsewhere. */
export function dinoUrl(): string {
  const configured = process.env.NEXT_PUBLIC_DINO_URL;
  if (configured) return configured;
  const { protocol, host } = window.location;
  return `${protocol === "https:" ? "wss:" : "ws:"}//${host}${DINO_PATH}`;
}

type Handlers = {
  state: (peerId: PeerId, state: DinoStatePayload) => void;
  event: (peerId: PeerId, event: DinoEventPayload) => void;
  distance: (distance: RoomDistancePayload) => void;
  open: (open: boolean) => void;
};

/**
 * One seat on the Dino relay: what beepbeep-server does not carry. The seat's id must be the
 * member's id on beepbeep-server, so dino states, events and distances line up with the room.
 * Reconnects with backoff and re-sends the last state, so a dropped phone reappears whole.
 */
export class DinoChannel {
  private ws: WebSocket | null = null;
  private stopped = true;
  private attempt = 0;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private lastState: DinoStatePayload | null = null;
  private handlers: { [K in keyof Handlers]: Set<Handlers[K]> } = {
    state: new Set(),
    event: new Set(),
    distance: new Set(),
    open: new Set(),
  };

  constructor(
    private readonly code: SessionCode,
    private readonly peerId: PeerId,
    private readonly name: string,
    private readonly role: MemberRole,
  ) {}

  on<K extends keyof Handlers>(kind: K, handler: Handlers[K]): () => void {
    this.handlers[kind].add(handler);
    return () => void this.handlers[kind].delete(handler);
  }

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this.connect();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.retry);
    this.ws?.close();
    this.ws = null;
  }

  sendState(state: DinoStatePayload) {
    this.lastState = state;
    this.send({ type: "dino.state", state });
  }

  sendEvent(event: DinoEventPayload) {
    this.send({ type: "dino.event", event });
  }

  sendDistance(distance: RoomDistancePayload) {
    this.send({ type: "room.distance", distance });
  }

  /** The relay detects bumps from simultaneous acceleration spikes on two phones. */
  sendMotion(sample: MotionSample) {
    this.send({ type: "peer.motion", sample });
  }

  private connect() {
    let ws: WebSocket;
    try {
      ws = new WebSocket(dinoUrl());
    } catch {
      this.scheduleRetry();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.attempt = 0;
      this.send({
        type: "motion.join",
        code: this.code,
        peerId: this.peerId,
        name: this.name.slice(0, 40) || "Celu",
        role: this.role,
        device: null,
      });
      if (this.lastState) this.send({ type: "dino.state", state: this.lastState });
      this.emit("open", true);
    };
    ws.onmessage = (ev) => {
      const msg = parseMotionServerMessage(String(ev.data));
      if (!msg) return;
      if (msg.type === "dino.state") this.emit("state", msg.peerId, msg.state);
      else if (msg.type === "dino.event") this.emit("event", msg.peerId, msg.event);
      else if (msg.type === "room.distance") this.emit("distance", msg.distance);
    };
    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      this.emit("open", false);
      if (!this.stopped) this.scheduleRetry();
    };
  }

  private scheduleRetry() {
    this.attempt++;
    this.retry = setTimeout(() => this.connect(), Math.min(8000, 400 * 2 ** this.attempt));
  }

  private send(msg: object) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private emit<K extends keyof Handlers>(kind: K, ...args: Parameters<Handlers[K]>) {
    for (const h of this.handlers[kind]) (h as (...a: Parameters<Handlers[K]>) => void)(...args);
  }
}
