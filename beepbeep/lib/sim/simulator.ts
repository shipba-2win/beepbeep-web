import { MODELS, PHONE_KINDS } from "../devices";
import type { DeviceSnapshot, DeviceState, ModelKind, PairDistance, Quat, RangingSnapshot, RangingSource } from "../types";

interface SimDevice {
  id: string;
  label: string;
  kind: ModelKind;
  isHost: boolean;
  /** Ground-truth position on the table, centimetres. */
  x: number;
  z: number;
  state: DeviceState;
  /** Base tilt in radians (pitch about X, roll about Z) plus yaw about Y. */
  pitch: number;
  roll: number;
  yaw: number;
  wobble: number;
  phase: number;
}

const TICK_MS = 250;
const CHIRP_ROUND_MS = 3200;
const CHIRP_GAP_MS = 220;

/**
 * Emits the same shape of data the ranging SDK will, from invented ground truth.
 * Used in development until the SDK is wired in; swap it for the real source in one place.
 */
export class Simulator implements RangingSource {
  private devices: SimDevice[] = [];
  private blocked = new Set<string>();
  private listeners = new Set<(s: RangingSnapshot) => void>();
  private chirpListeners = new Set<(id: string) => void>();
  private snapshot: RangingSnapshot = { t: 0, devices: [], distances: [] };
  private tick?: ReturnType<typeof setInterval>;
  private round?: ReturnType<typeof setInterval>;
  private seed = 7;
  noiseCm = 0.35;
  dropoutRate = 0.004;
  autoMotion = true;
  private counter = 0;

  constructor() {
    this.add("laptop", 0, 0);
    this.add("iphone17", 52, -12);
    this.add("android", 24, 42);
    this.add("iphone14", 82, 34);
    this.snapshot = this.build();
  }

  start() {
    if (this.tick) return;
    this.tick = setInterval(() => this.step(), TICK_MS);
    const runRound = () => {
      const ready = this.devices.filter((d) => d.state === "ready");
      ready.forEach((d, i) => setTimeout(() => this.chirpListeners.forEach((l) => l(d.id)), i * CHIRP_GAP_MS));
    };
    this.round = setInterval(runRound, CHIRP_ROUND_MS);
    setTimeout(runRound, 600);
    this.step();
  }

  stop() {
    clearInterval(this.tick);
    clearInterval(this.round);
    this.tick = this.round = undefined;
  }

  subscribe(listener: (s: RangingSnapshot) => void) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  subscribeChirps(listener: (id: string) => void) {
    this.chirpListeners.add(listener);
    return () => void this.chirpListeners.delete(listener);
  }

  getSnapshot() {
    return this.snapshot;
  }

  // Controls used by the developer panel.

  add(kind: ModelKind, x?: number, z?: number): string {
    const id = `d${++this.counter}`;
    this.devices.push({
      id,
      label: this.devices.some((x) => x.kind === kind) ? `${MODELS[kind].name} ${this.devices.filter((x) => x.kind === kind).length + 1}` : MODELS[kind].name,
      kind,
      isHost: MODELS[kind].isHost,
      x: x ?? 20 + this.rand() * 70,
      z: z ?? -10 + this.rand() * 55,
      state: "connecting",
      pitch: 0,
      roll: 0,
      yaw: this.rand() * Math.PI * 2,
      wobble: 0.08 + this.rand() * 0.1,
      phase: this.rand() * 6,
    });
    setTimeout(() => this.setState(id, "ready"), 900 + this.rand() * 900);
    return id;
  }

  addPhone() {
    return this.add(PHONE_KINDS[this.devices.length % PHONE_KINDS.length]);
  }

  remove(id: string) {
    this.devices = this.devices.filter((d) => d.id !== id);
    this.emit();
  }

  setState(id: string, state: DeviceState) {
    const d = this.devices.find((x) => x.id === id);
    if (d) d.state = state;
    this.emit();
  }

  /** Simulates a dropped connection that recovers on its own. */
  dropAndRecover(id: string, ms = 3500) {
    this.setState(id, "reconnecting");
    setTimeout(() => this.setState(id, "ready"), ms);
  }

  setTilt(id: string, pitchDeg: number, rollDeg: number) {
    const d = this.devices.find((x) => x.id === id);
    if (!d) return;
    this.autoMotion = false;
    d.pitch = (pitchDeg * Math.PI) / 180;
    d.roll = (rollDeg * Math.PI) / 180;
    this.emit();
  }

  toggleMotion() {
    this.autoMotion = !this.autoMotion;
  }

  togglePair(a: string, b: string) {
    const k = key(a, b);
    if (this.blocked.has(k)) this.blocked.delete(k);
    else this.blocked.add(k);
    this.emit();
  }

  isBlocked(a: string, b: string) {
    return this.blocked.has(key(a, b));
  }

  nudge(id: string, dx: number, dz: number) {
    const d = this.devices.find((x) => x.id === id);
    if (!d) return;
    d.x += dx;
    d.z += dz;
    this.emit();
  }

  // Internals.

  private step() {
    const t = Date.now() / 1000;
    for (const d of this.devices) {
      if (this.autoMotion) {
        d.yaw += 0.01;
        d.pitch += (Math.sin(t * 0.7 + d.phase) * d.wobble - d.pitch) * 0.15;
        d.roll += (Math.cos(t * 0.5 + d.phase * 1.3) * d.wobble - d.roll) * 0.15;
      }
    }
    this.emit();
  }

  private emit() {
    this.snapshot = this.build();
    this.listeners.forEach((l) => l(this.snapshot));
  }

  private build(): RangingSnapshot {
    const devices: DeviceSnapshot[] = this.devices.map((d) => ({
      id: d.id,
      label: d.label,
      state: d.state,
      kind: d.kind,
      sizeMm: MODELS[d.kind].sizeMm,
      orientation: eulerToQuat(d.pitch, d.yaw, d.roll),
      isHost: d.isHost,
    }));
    const distances: PairDistance[] = [];
    for (let i = 0; i < this.devices.length; i++)
      for (let j = i + 1; j < this.devices.length; j++) {
        const a = this.devices[i];
        const b = this.devices[j];
        const live = a.state === "ready" && b.state === "ready";
        const lost = !live || this.blocked.has(key(a.id, b.id)) || this.rand() < this.dropoutRate;
        const truth = Math.hypot(a.x - b.x, a.z - b.z);
        distances.push({
          a: a.id,
          b: b.id,
          cm: lost ? null : Math.max(1, truth + this.gauss() * this.noiseCm),
          confidence: lost ? 0 : 0.75 + this.rand() * 0.25,
        });
      }
    return { t: Date.now(), devices, distances };
  }

  private rand() {
    this.seed = (this.seed * 1664525 + 1013904223) % 4294967296;
    return this.seed / 4294967296;
  }

  private gauss() {
    return Math.sqrt(-2 * Math.log(this.rand() || 1e-9)) * Math.cos(2 * Math.PI * this.rand());
  }
}

const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Intrinsic Y (yaw), then X (pitch), then Z (roll). */
function eulerToQuat(pitch: number, yaw: number, roll: number): Quat {
  const [cx, sx] = [Math.cos(pitch / 2), Math.sin(pitch / 2)];
  const [cy, sy] = [Math.cos(yaw / 2), Math.sin(yaw / 2)];
  const [cz, sz] = [Math.cos(roll / 2), Math.sin(roll / 2)];
  return [
    sx * cy * cz + cx * sy * sz,
    cx * sy * cz - sx * cy * sz,
    cx * cy * sz + sx * sy * cz,
    cx * cy * cz - sx * sy * sz,
  ];
}
