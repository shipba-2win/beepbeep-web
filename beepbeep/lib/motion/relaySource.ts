import { kindFromLabel, MODELS } from "../devices";
import type { DeviceSnapshot, DeviceState, RangingSnapshot, RangingSource } from "../types";
import { type ConnectionState, MotionClient } from "./MotionClient";
import { flatOrientationToQuat } from "./orientation";
import type { Member, PeerId, SessionCode } from "./protocol";
import { type LiveSample, recordSample } from "./samples";

/** A sample older than this means the phone stopped streaming (locked, backgrounded). */
export const STALE_MS = 1500;
/** Snapshot rate to the map: phones send at 20 Hz and the scene damps between updates. */
const EMIT_MS = 50;

/** Screen colours for the phones; no violet (DESIGN.md). */
const SCREEN_COLORS = ["#60a5fa", "#f472b6", "#34d399", "#fbbf24", "#22d3ee", "#f87171", "#a3e635"];

/**
 * The map's data from real phones: members and their Motion from the relay.
 * Distances stay empty until the SDK sends Rounds; the solver then lays devices out in a row.
 */
export class RelaySource implements RangingSource {
  private client: MotionClient;
  private members: Member[] = [];
  private latest = new Map<PeerId, LiveSample>();
  private colors = new Map<PeerId, string>();
  private listeners = new Set<(s: RangingSnapshot) => void>();
  private connectionListeners = new Set<(s: ConnectionState) => void>();
  private snapshot: RangingSnapshot = { t: 0, devices: [], distances: [] };
  private timer?: ReturnType<typeof setInterval>;
  private offs: (() => void)[] = [];
  connection: ConnectionState = "connecting";

  constructor(code: SessionCode) {
    // Each observer gets its own ephemeral ID so it never collides with a peer socket or another tab.
    const observerId = `obs_${Math.random().toString(36).slice(2, 10)}`;
    this.client = new MotionClient(code, { name: "Mapa", role: "observer", device: null }, observerId);
  }

  start() {
    this.offs = [
      this.client.on("members", (m) => {
        this.members = m;
        this.emit();
      }),
      this.client.on("motion", (peerId, sample) => recordSample(this.latest, peerId, sample)),
      this.client.on("connection", (c) => {
        this.connection = c;
        this.connectionListeners.forEach((l) => l(c));
      }),
    ];
    this.client.start();
    // Re-emit on a clock so orientation streams and freshness (ready -> connecting) updates.
    this.timer = setInterval(() => this.emit(), EMIT_MS);
  }

  stop() {
    clearInterval(this.timer);
    this.offs.forEach((off) => off());
    this.client.stop();
  }

  subscribe(listener: (s: RangingSnapshot) => void) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  subscribeConnection(listener: (s: ConnectionState) => void) {
    this.connectionListeners.add(listener);
    return () => void this.connectionListeners.delete(listener);
  }

  /** No Chirps until the SDK runs Rounds. */
  subscribeChirps() {
    return () => {};
  }

  getSnapshot() {
    return this.snapshot;
  }

  private emit() {
    const now = performance.now();
    const devices = this.members
      .filter((m) => m.role === "peer")
      .map((m): DeviceSnapshot => {
        const live = this.latest.get(m.id);
        const ageMs = live ? now - live.receivedAt : Infinity;
        const fresh = ageMs < STALE_MS;
        const o = live?.sample.orientation;
        const q = o ? flatOrientationToQuat(o.alpha, o.beta, o.gamma) : { x: 0, y: 0, z: 0, w: 1 };
        const kind = kindFromLabel(`${m.device?.label ?? ""} ${m.name}`);
        return {
          id: m.id,
          label: m.name,
          state: stateOf(m, fresh),
          kind,
          sizeMm: MODELS[kind].sizeMm,
          orientation: [q.x, q.y, q.z, q.w],
          isHost: false,
          accel: fresh ? (live?.sample.accel ?? null) : null,
          color: this.colorFor(m.id),
          telemetry: {
            hz: fresh ? (live?.hz ?? 0) : 0,
            ageMs,
            battery: m.device?.battery ?? null,
            rotationRate: fresh ? (live?.sample.rotationRate ?? null) : null,
            platform: m.device?.label ?? null,
          },
        };
      });
    this.snapshot = { t: Date.now(), devices, distances: [] };
    this.listeners.forEach((l) => l(this.snapshot));
  }

  private colorFor(id: PeerId) {
    let c = this.colors.get(id);
    if (!c) {
      c = SCREEN_COLORS[this.colors.size % SCREEN_COLORS.length];
      this.colors.set(id, c);
    }
    return c;
  }
}

/** Disconnected = seat held while it reconnects; connected without fresh Motion = still connecting. */
function stateOf(m: Member, fresh: boolean): DeviceState {
  if (m.status === "disconnected") return "reconnecting";
  return fresh ? "ready" : "connecting";
}
