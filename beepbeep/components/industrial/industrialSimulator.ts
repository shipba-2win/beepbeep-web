import { MODELS, PHONE_KINDS } from "@/lib/devices";
import type {
  DeviceSnapshot,
  DeviceState,
  ModelKind,
  PairDistance,
  Quat,
  RangingSnapshot,
  RangingSource,
} from "@/lib/types";

export type DemoScenario = "normal" | "caution" | "estop" | "patrol" | "manual";

interface IndustrialSimDevice {
  id: string;
  label: string;
  kind: ModelKind;
  isHost: boolean;
  /** Ground-truth position on the factory floor, centimetres. */
  x: number;
  z: number;
  /** Target position for smooth scenario transitions. */
  tx: number;
  tz: number;
  state: DeviceState;
  pitch: number;
  roll: number;
  yaw: number;
  wobble: number;
  phase: number;
  color: string;
}

const TICK_MS = 200;
const DRAG_EMIT_MIN_MS = 32;
const CHIRP_ROUND_MS = 2800;
const CHIRP_GAP_MS = 200;

const OPERATOR_ROSTER: { label: string; kind: ModelKind; color: string }[] = [
  { label: "Op. Lucía · iPhone 17", kind: "iphone17", color: "#38bdf8" },
  { label: "Op. Martín · Xiaomi 14", kind: "android", color: "#34d399" },
  { label: "Op. Sofía · iPhone 14", kind: "iphone14", color: "#fb923c" },
  { label: "Op. Diego · Tablet", kind: "tablet", color: "#22d3ee" },
  { label: "Op. Clara · iPhone 17", kind: "iphone17", color: "#f472b6" },
  { label: "Op. Tomás · Xiaomi 14", kind: "android", color: "#a3e635" },
];

export const MACHINE_ANCHOR_ID = "cnc-anchor";

/**
 * Industrial factory-floor RangingSource simulator.
 * Emits authentic BeepBeep pairwise distance matrices (cm) & 3D orientation quaternions
 * around an anchored industrial workcell at (0, 0), supporting interactive phone dragging
 * and scripted safety scenarios (Normal, Caution, E-STOP, Autonomous Patrol).
 */
export class IndustrialSimulator implements RangingSource {
  private devices: IndustrialSimDevice[] = [];
  private blocked = new Set<string>();
  private listeners = new Set<(s: RangingSnapshot) => void>();
  private chirpListeners = new Set<(id: string) => void>();
  private scenarioListeners = new Set<(s: DemoScenario) => void>();
  private snapshot: RangingSnapshot = { t: 0, devices: [], distances: [] };
  private tick?: ReturnType<typeof setInterval>;
  private round?: ReturnType<typeof setInterval>;
  private seed = 19;
  private counter = 0;
  private patrolPhase = 0;
  private draggingId: string | null = null;
  private lastDragEmit = 0;
  private pendingDragTimer?: ReturnType<typeof setTimeout>;

  scenario: DemoScenario = "patrol";
  noiseCm = 0.3;
  dropoutRate = 0.002;

  constructor() {
    // Machine acoustic transceiver fixed at origin (0, 0).
    this.devices.push({
      id: MACHINE_ANCHOR_ID,
      label: "Celda CNC-01 · Beacon",
      kind: "laptop",
      isHost: true,
      x: 0,
      z: 0,
      tx: 0,
      tz: 0,
      state: "ready",
      pitch: 0,
      roll: 0,
      yaw: 0,
      wobble: 0,
      phase: 0,
      color: "#c6f135",
    });

    // Three factory floor operators positioned around the workcell.
    // op1 lies on +X and op2/op3 on +Z so the MDS canonical frame matches world axes on boot.
    this.addOperator(96, 0, 0);
    this.addOperator(-62, 68, 1);
    this.addOperator(24, 94, 2);
    this.snapshot = this.build();
  }

  start() {
    if (this.tick) return;
    this.tick = setInterval(() => this.step(), TICK_MS);
    const runRound = () => {
      const ready = this.devices.filter((d) => d.state === "ready");
      ready.forEach((d, i) =>
        setTimeout(() => this.chirpListeners.forEach((l) => l(d.id)), i * CHIRP_GAP_MS),
      );
    };
    this.round = setInterval(runRound, CHIRP_ROUND_MS);
    setTimeout(runRound, 400);
    this.step();
  }

  stop() {
    clearInterval(this.tick);
    clearInterval(this.round);
    clearTimeout(this.pendingDragTimer);
    this.tick = this.round = this.pendingDragTimer = undefined;
  }

  subscribe(listener: (s: RangingSnapshot) => void) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  subscribeChirps(listener: (id: string) => void) {
    this.chirpListeners.add(listener);
    return () => void this.chirpListeners.delete(listener);
  }

  subscribeScenario(listener: (s: DemoScenario) => void) {
    this.scenarioListeners.add(listener);
    return () => void this.scenarioListeners.delete(listener);
  }

  getSnapshot() {
    return this.snapshot;
  }

  getGroundTruth(id: string): { x: number; z: number } | null {
    const d = this.devices.find((x) => x.id === id);
    return d ? { x: d.x, z: d.z } : null;
  }

  addOperator(x?: number, z?: number, rosterIndex?: number): string {
    const idx = rosterIndex ?? Math.max(0, this.devices.length - 1);
    const spec = OPERATOR_ROSTER[idx % OPERATOR_ROSTER.length];
    const id = `op${++this.counter}`;
    const angle = (idx * 2.1 + 0.35) % (Math.PI * 2);
    const radius = 84 + (idx % 3) * 14;
    const gx = x ?? Math.cos(angle) * radius;
    const gz = z ?? Math.sin(angle) * radius;
    const kind = spec?.kind ?? PHONE_KINDS[idx % PHONE_KINDS.length];
    const label =
      idx < OPERATOR_ROSTER.length
        ? spec.label
        : `Op. #${idx + 1} · ${MODELS[kind].name}`;

    this.devices.push({
      id,
      label,
      kind,
      isHost: false,
      x: gx,
      z: gz,
      tx: gx,
      tz: gz,
      state: "ready",
      pitch: 0.25,
      roll: 0,
      yaw: Math.atan2(-gx, -gz),
      wobble: 0.1 + this.rand() * 0.08,
      phase: this.rand() * 6,
      color: spec?.color ?? "#38bdf8",
    });
    this.emit();
    return id;
  }

  removeOperator(id: string) {
    if (id === MACHINE_ANCHOR_ID) return;
    this.devices = this.devices.filter((d) => d.id !== id);
    this.emit();
  }

  setScenario(next: DemoScenario) {
    this.scenario = next;
    this.scenarioListeners.forEach((l) => l(next));

    const ops = this.devices.filter((d) => !d.isHost);
    const primary = ops[0];
    if (!primary) return;

    if (next === "normal") {
      ops.forEach((op, i) => {
        const a = i === 0 ? 0.25 : i === 1 ? 2.45 : 1.3;
        const r = i === 0 ? 96 : i === 1 ? 92 : 102;
        op.tx = Math.cos(a) * r;
        op.tz = Math.sin(a) * r;
        op.state = "ready";
      });
      this.blocked.clear();
    } else if (next === "caution") {
      primary.tx = 48;
      primary.tz = 18;
      primary.state = "ready";
      ops.slice(1).forEach((op, i) => {
        const r = Math.hypot(op.x, op.z);
        if (r < 85) {
          const a = Math.atan2(op.z, op.x) || 2.2 + i;
          op.tx = Math.cos(a) * 94;
          op.tz = Math.sin(a) * 94;
        }
      });
    } else if (next === "estop") {
      primary.tx = 22;
      primary.tz = 10;
      primary.state = "ready";
    } else if (next === "patrol") {
      this.patrolPhase = 0;
      ops.slice(1).forEach((op, i) => {
        const a = i === 0 ? 2.45 : 1.25 + i * 0.7;
        op.tx = Math.cos(a) * 94;
        op.tz = Math.sin(a) * 94;
      });
    }
    this.emit();
  }

  beginDrag(id: string) {
    if (id === MACHINE_ANCHOR_ID) return;
    this.draggingId = id;
    if (this.scenario !== "manual") {
      this.scenario = "manual";
      this.scenarioListeners.forEach((l) => l("manual"));
    }
  }

  moveOperator(id: string, xCm: number, zCm: number) {
    const d = this.devices.find((item) => item.id === id);
    if (!d || d.isHost) return;
    // Clamp inside factory workbay (within 1.55m of cell center)
    const clampedX = Math.max(-155, Math.min(155, xCm));
    const clampedZ = Math.max(-145, Math.min(155, zCm));
    // Avoid overlapping dead center pedestal (< 18cm)
    const r = Math.hypot(clampedX, clampedZ);
    if (r < 18) {
      const a = Math.atan2(clampedZ || 1, clampedX || 1);
      d.x = Math.cos(a) * 18;
      d.z = Math.sin(a) * 18;
    } else {
      d.x = clampedX;
      d.z = clampedZ;
    }
    d.tx = d.x;
    d.tz = d.z;
    d.yaw = Math.atan2(-d.x, -d.z);

    // Throttle high-frequency pointermove events (~30 Hz max) so MDS solveLayout never stalls the main thread.
    const now = performance.now();
    const elapsed = now - this.lastDragEmit;
    if (elapsed >= DRAG_EMIT_MIN_MS) {
      this.lastDragEmit = now;
      clearTimeout(this.pendingDragTimer);
      this.pendingDragTimer = undefined;
      this.emit();
    } else if (!this.pendingDragTimer) {
      this.pendingDragTimer = setTimeout(() => {
        this.pendingDragTimer = undefined;
        this.lastDragEmit = performance.now();
        this.emit();
      }, DRAG_EMIT_MIN_MS - elapsed);
    }
  }

  endDrag() {
    this.draggingId = null;
    if (this.pendingDragTimer) {
      clearTimeout(this.pendingDragTimer);
      this.pendingDragTimer = undefined;
      this.emit();
    }
  }

  dropAndRecover(id: string, ms = 4200) {
    const d = this.devices.find((x) => x.id === id);
    if (!d || d.isHost) return;
    d.state = "reconnecting";
    this.emit();
    setTimeout(() => {
      const target = this.devices.find((x) => x.id === id);
      if (target) {
        target.state = "ready";
        this.emit();
      }
    }, ms);
  }

  toggleSignalBlock(id: string) {
    const k = pairKey(MACHINE_ANCHOR_ID, id);
    if (this.blocked.has(k)) this.blocked.delete(k);
    else this.blocked.add(k);
    this.emit();
  }

  isSignalBlocked(id: string) {
    return this.blocked.has(pairKey(MACHINE_ANCHOR_ID, id));
  }

  private step() {
    const now = Date.now() / 1000;
    const ops = this.devices.filter((d) => !d.isHost);

    // Autonomous patrol walks the primary operator smoothly from Safe -> Caution -> Critical -> Safe.
    if (this.scenario === "patrol" && ops[0] && this.draggingId !== ops[0].id) {
      this.patrolPhase += TICK_MS / 1000;
      const cycle = (this.patrolPhase % 20) / 20; // 20s full demonstration cycle
      let radius: number;
      if (cycle < 0.22) {
        // Safe zone (production 100%)
        radius = 96;
      } else if (cycle < 0.45) {
        // Walk into Caution zone (~52 cm)
        const u = smoothstep((cycle - 0.22) / 0.23);
        radius = 96 - u * 45;
      } else if (cycle < 0.58) {
        // Hold in Caution zone so judges see slow collaborative mode
        radius = 51;
      } else if (cycle < 0.72) {
        // Step into Critical zone (~24 cm) -> E-STOP!
        const u = smoothstep((cycle - 0.58) / 0.14);
        radius = 51 - u * 27;
      } else if (cycle < 0.84) {
        // Pause briefly in E-STOP
        radius = 24;
      } else {
        // Step safely back out -> resumes production
        const u = smoothstep((cycle - 0.84) / 0.16);
        radius = 24 + u * 72;
      }
      const angle = Math.sin(this.patrolPhase * 0.24) * 0.42;
      ops[0].tx = Math.cos(angle) * radius;
      ops[0].tz = Math.sin(angle) * radius;
    }

    for (const d of this.devices) {
      if (d.isHost) continue;
      if (this.draggingId !== d.id) {
        const dx = d.tx - d.x;
        const dz = d.tz - d.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.25) {
          const stepDist = Math.min(dist, 8.6);
          d.x += (dx / dist) * stepDist;
          d.z += (dz / dist) * stepDist;
          // Face toward movement / machine naturally
          const desiredYaw = Math.atan2(-d.x, -d.z);
          d.yaw += angleDiff(desiredYaw, d.yaw) * 0.28;
        }
      }
      // Subtle operator hand-held phone tilt motion
      d.pitch += (0.28 + Math.sin(now * 0.85 + d.phase) * d.wobble - d.pitch) * 0.18;
      d.roll += (Math.cos(now * 0.65 + d.phase * 1.4) * d.wobble - d.roll) * 0.18;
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
      color: d.color,
    }));

    const distances: PairDistance[] = [];
    for (let i = 0; i < this.devices.length; i++) {
      for (let j = i + 1; j < this.devices.length; j++) {
        const a = this.devices[i];
        const b = this.devices[j];
        const live = a.state === "ready" && b.state === "ready";
        const lost = !live || this.blocked.has(pairKey(a.id, b.id)) || this.rand() < this.dropoutRate;
        const truth = Math.hypot(a.x - b.x, a.z - b.z);
        distances.push({
          a: a.id,
          b: b.id,
          cm: lost ? null : Math.max(1, truth + this.gauss() * this.noiseCm),
          confidence: lost ? 0 : 0.82 + this.rand() * 0.18,
        });
      }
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

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function smoothstep(t: number) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function angleDiff(target: number, current: number) {
  let d = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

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
