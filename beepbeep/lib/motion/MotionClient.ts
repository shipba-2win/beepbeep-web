import {
  type DeviceInfo,
  type DinoEventPayload,
  type DinoStatePayload,
  Member,
  type MemberRole,
  MOTION_PATH,
  type MotionSample,
  type PeerId,
  PeerMotionServerMessage,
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
  /** The server-assigned peer id (from `welcome`) and the Session code (from `session.state`). */
  self: (peerId: PeerId, code: SessionCode | null) => void;
  /** Server `error` message codes (e.g. "session-not-found"). */
  error: (code: string) => void;
};

/**
 * beepbeep-server WebSocket URL. NEXT_PUBLIC_BEEPBEEP_WS_URL, else ws://localhost:3000/ws.
 */
export function motionUrl(): string {
  const configured = process.env.NEXT_PUBLIC_BEEPBEEP_WS_URL;
  if (configured) return configured;
  return `ws://localhost:3000${MOTION_PATH}`;
}

const PEER_ID_KEY = "beepbeep.peerId";

/** Placeholder id until the server's `welcome` assigns the real one. */
export function stablePeerId(): PeerId {
  if (typeof window === "undefined") return "p_ssr";
  let id = sessionStorage.getItem(PEER_ID_KEY);
  if (!id) {
    id = `p_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(PEER_ID_KEY, id);
  }
  return id;
}

/** Never send faster than the server's MOTION_MAX_HZ (60); ~30 Hz is plenty for the scene. */
const MIN_MOTION_INTERVAL_MS = 33;
/** Wait this long before reconnecting after a 1008 (rate limit). */
const RATE_LIMIT_WAIT_MS = 30_000;

/**
 * One member's connection to beepbeep-server: hello -> welcome -> session.join (or create when
 * `code` is null) -> session.state / peer.motion. Exponential-backoff reconnect with resumeToken.
 * Browser only. The SDK client cannot send `device`, `capabilities` or `peer.motion`, so this is
 * the small own client the migration guide recommends.
 */
export class MotionClient {
  selfId: PeerId;
  private ws: WebSocket | null = null;
  private stopped = true;
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private resumeToken: string | null = null;
  private lastMotionAt = 0;
  private handlers: { [E in keyof MotionClientEvents]: Set<MotionClientEvents[E]> } = {
    connection: new Set(),
    members: new Set(),
    motion: new Set(),
    dinoState: new Set(),
    dinoEvent: new Set(),
    roomDistance: new Set(),
    self: new Set(),
    error: new Set(),
  };

  /** `code` null means "create a Session" (observer hosts); read it back from the `self` event. */
  constructor(
    public code: SessionCode | null,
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
    this.send({ type: "session.leave" });
    this.ws?.close();
    this.ws = null;
    this.emit("connection", "closed");
  }

  /** Update device (battery etc.) without re-joining. */
  updateJoin(join: JoinInfo) {
    this.join = join;
    if (join.role === "peer" && join.device) this.send({ type: "device.update", device: join.device });
  }

  /** Send this device's Motion. Dropped while not connected, and capped at ~30 Hz. */
  sendMotion(sample: MotionSample) {
    const now = performance.now();
    if (now - this.lastMotionAt < MIN_MOTION_INTERVAL_MS) return;
    this.lastMotionAt = now;
    this.send({ type: "peer.motion", sample });
  }

  // The server does not relay Dino or room-distance messages: kept as no-ops so the demo builds.
  sendDinoState(_state: DinoStatePayload) {}
  sendDinoEvent(_event: DinoEventPayload) {}
  sendRoomDistance(_distance: RoomDistancePayload) {}

  private connect() {
    this.emit("connection", this.attempt === 0 ? "connecting" : "reconnecting");
    const ws = new WebSocket(motionUrl());
    this.ws = ws;
    ws.onopen = () => {
      this.send({ type: "hello", v: 1, ...(this.resumeToken ? { resumeToken: this.resumeToken } : {}) });
    };
    ws.onmessage = (ev) => this.onMessage(String(ev.data));
    ws.onclose = (ev) => {
      if (this.ws === ws) this.ws = null;
      if (this.stopped) return;
      if (ev.code === 4001) {
        // Another socket resumed this seat: never reconnect.
        this.stopped = true;
        this.emit("connection", "closed");
        return;
      }
      this.attempt++;
      this.emit("connection", "reconnecting");
      const wait = ev.code === 1008 ? RATE_LIMIT_WAIT_MS : Math.min(8000, 300 * 2 ** this.attempt);
      this.retryTimer = setTimeout(() => this.connect(), wait);
    };
  }

  private onMessage(raw: string) {
    let msg: { type?: string; [k: string]: unknown };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    switch (msg.type) {
      case "welcome": {
        this.attempt = 0;
        this.resumeToken = String(msg.resumeToken);
        this.selfId = String(msg.peerId);
        this.emit("connection", "connected");
        this.emit("self", this.selfId, this.code);
        if (!msg.resumed) this.takeSeat();
        return;
      }
      case "session.state": {
        const state = msg.state as { code: string; peers: unknown[] };
        this.code = state.code;
        this.emit("self", this.selfId, this.code);
        const members: Member[] = [];
        for (const p of state.peers) {
          const parsed = Member.safeParse(p);
          if (parsed.success) members.push(parsed.data);
        }
        this.emit("members", members);
        return;
      }
      case "peer.motion": {
        const parsed = PeerMotionServerMessage.safeParse(msg);
        if (parsed.success) this.emit("motion", parsed.data.peerId, parsed.data.sample);
        return;
      }
      case "error": {
        const code = String(msg.code);
        if (code === "resume-failed") {
          this.resumeToken = null;
          this.send({ type: "hello", v: 1 });
          return;
        }
        this.emit("error", code);
        if (code === "session-not-found") {
          this.stopped = true;
          clearTimeout(this.retryTimer);
          this.ws?.close();
          this.emit("connection", "closed");
        }
        return;
      }
    }
  }

  private takeSeat() {
    const { name, role, device } = this.join;
    const base = { name, role, ...(device ? { device } : {}), ...(role === "observer" ? { capabilities: ["motion"] } : {}) };
    this.send(this.code ? { type: "session.join", code: this.code, ...base } : { type: "session.create", ...base });
  }

  private send(msg: object) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private emit<E extends keyof MotionClientEvents>(event: E, ...args: Parameters<MotionClientEvents[E]>) {
    for (const h of this.handlers[event]) (h as (...a: Parameters<MotionClientEvents[E]>) => void)(...args);
  }
}

// --- Creating a Session (the server generates the code) ----------------------

const HOLD_MS = 15_000;

/**
 * Ask the server for a new Session as an observer and resolve its code. The creating socket stays
 * open for a few seconds so the Session survives the page navigation until the host page joins.
 */
export function createSession(): Promise<SessionCode> {
  return new Promise((resolve, reject) => {
    const client = new MotionClient(null, { name: "Mapa", role: "observer", device: null });
    let done = false;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      fn();
    };
    client.on("self", (_id, code) => {
      if (!code) return;
      finish(() => {
        resolve(code);
        setTimeout(() => client.stop(), HOLD_MS);
      });
    });
    client.on("error", (code) =>
      finish(() => {
        client.stop();
        reject(new Error(code));
      }),
    );
    setTimeout(
      () =>
        finish(() => {
          client.stop();
          reject(new Error("timeout"));
        }),
      8000,
    );
    client.start();
  });
}
