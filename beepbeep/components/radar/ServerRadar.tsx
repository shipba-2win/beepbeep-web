"use client";

import { createDistanceTracker, NEAR_ULTRASONIC_CHIRP_SPEC } from "@beep-beep/sdk";
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createRoundLoop } from "@/lib/beepbeep/roundLoop";
import { alignTo, type Positions, positionsOf } from "@/lib/beepbeep/radarModel";
import { createRoom, type LinkStatus, watch } from "@/lib/beepbeep/screenClient";
import { describeError, type RoundResult, type ServerPeer, type ServerState } from "@/lib/beepbeep/types";

const COLORS = ["#c6f135", "#38bdf8", "#fb7185", "#fbbf24", "#34d399", "#f97316", "#2dd4bf", "#e2e8f0"];

type Chirp = { f0Hz: number; f1Hz: number; durationMs: number; fadeMs: number };
type Preset = "default" | "ultra" | "custom";
const PRESETS: Record<Exclude<Preset, "custom">, Chirp> = { default: { f0Hz: 2000, f1Hz: 6000, durationMs: 50, fadeMs: 5 }, ultra: NEAR_ULTRASONIC_CHIRP_SPEC };

/** Same limits as the protocol's ChirpSpec; returns the problem or null. */
function chirpProblem(c: Chirp): string | null {
  if (![c.f0Hz, c.f1Hz].every((f) => f >= 100 && f <= 23000)) return "Frequencies must be 100 to 23000 Hz.";
  if (c.f0Hz === c.f1Hz) return "Low and high must differ.";
  if (c.durationMs < 5 || c.durationMs > 500) return "Duration must be 5 to 500 ms.";
  if (c.fadeMs * 2 > c.durationMs) return "Fades must fit in the duration.";
  return null;
}
const sameChirp = (a: Chirp | null, b: Chirp | null) =>
  a !== null && b !== null && a.f0Hz === b.f0Hz && a.f1Hz === b.f1Hz && a.durationMs === b.durationMs && a.fadeMs === b.fadeMs;
const khz = (c: Chirp) => `${(Math.min(c.f0Hz, c.f1Hz) / 1000).toFixed(1)}-${(Math.max(c.f0Hz, c.f1Hz) / 1000).toFixed(1)} kHz, ${c.durationMs} ms`;

interface PairLine {
  a: string;
  b: string;
  cm: number | null;
}

const fmt = (cm: number) => (cm >= 100 ? `${(cm / 100).toFixed(2)} m` : `${Math.round(cm)} cm`);
const chip = "h-8 rounded-full border border-white/15 bg-black/55 px-3 text-[11px] font-medium text-white/85 backdrop-blur-md";

export interface ServerNode {
  id: string;
  name: string;
  /** Aligned room position in cm (y is the radar's Z axis). */
  x: number;
  y: number;
  status: string;
}

/**
 * Data source for the original Liquid Glass radar, fed by beepbeep-server. This screen is the
 * observer: it joins or creates the room, watches it and requests Rounds itself (no microphone,
 * no audio). The radar view reads `getNodes()` every frame; `ServerPanel` renders the controls.
 */
/**
 * `seatKey` names where this controller keeps its resume token: two controllers in one tab (the
 * layout's Rounds and this radar) must not resume each other's seat (4001 never reconnects).
 */
export function useServerRadar(enabled: boolean, initialCode: string, seatKey?: string) {
  const [codeInput, setCodeInput] = useState(initialCode);
  const [room, setRoom] = useState<string | null>(null);
  const [autoJoined, setAutoJoined] = useState(false);
  const [status, setStatus] = useState<LinkStatus>("connecting");
  const [peers, setPeers] = useState<ServerPeer[]>([]);
  const [phase, setPhase] = useState("idle");
  const [pairs, setPairs] = useState<PairLine[]>([]);
  const [rounds, setRounds] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  // Settings of the controller
  const [running, setRunning] = useState(false);
  const [intervalMs, setIntervalMs] = useState(1000);
  const [preset, setPreset] = useState<Preset>("default");
  const [custom, setCustom] = useState<Chirp>({ f0Hz: 3000, f1Hz: 8000, durationMs: 60, fadeMs: 5 });
  const [roomChirp, setRoomChirp] = useState<Chirp | null>(null);
  const [roundSec, setRoundSec] = useState<number | null>(null);
  const [beepsPerRound, setBeepsPerRound] = useState(0);
  const [repeats, setRepeats] = useState(1);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [measuring, setMeasuring] = useState(false);
  const link = useRef<{ send: (msg: object) => boolean } | null>(null);
  // A band change sent to the live room and not yet confirmed by a session.state.
  const pendingChirp = useRef<{ chirp: Chirp; tries: number } | null>(null);
  const subset = useRef<string[] | undefined>(undefined);
  const repeatsRef = useRef(3);
  repeatsRef.current = repeats;
  // The observer asks for Rounds on its own seat: it never records, plays or unlocks audio.
  const loop = useRef<ReturnType<typeof createRoundLoop> | null>(null);
  if (!loop.current) {
    loop.current = createRoundLoop({
      send: (msg) => link.current?.send(msg) ?? false,
      peers: () => subset.current,
      onBusy: setMeasuring,
    });
  }

  const target = useRef<Positions>({});
  const phaseStart = useRef<number | null>(null);
  const tracker = useRef(
    createDistanceTracker({ windowSize: 7, minGateCm: 5, gateSpreads: 3, followRounds: 3, measurementNoiseCm: 2, processNoiseCm: 0.25, staleAfterMs: 15_000 }),
  );
  const peersRef = useRef<ServerPeer[]>([]);
  const anchor = useRef<string | null>(null);
  const colorOf = useRef(new Map<string, string>());

  const colorFor = (id: string) => {
    let c = colorOf.current.get(id);
    if (!c) colorOf.current.set(id, (c = COLORS[colorOf.current.size % COLORS.length]));
    return c;
  };

  // Observer connection
  useEffect(() => {
    if (!enabled || !room) return;
    target.current = {};
    tracker.current.reset();
    // Fresh room: drop everything that belonged to the previous one.
    loop.current?.reset();
    peersRef.current = [];
    anchor.current = null;
    phaseStart.current = null;
    setPeers([]);
    setPhase("idle");
    setPairs([]);
    setRounds(0);
    setRoundSec(null);
    setExcluded([]);
    const stop = watch(
      { code: room },
      (msg) => {
        if (msg.type === "session.state") {
          const st = msg.state as ServerState;
          setPeers(st.peers);
          peersRef.current = st.peers;
          setRoomChirp(st.chirp ?? null);
          if (pendingChirp.current && sameChirp(pendingChirp.current.chirp, st.chirp ?? null)) {
            setProblem(`Room ${room} now uses ${khz(pendingChirp.current.chirp)}. Phones follow on their own; press Run.`);
            pendingChirp.current = null;
          }
          const ph = st.round?.phase ?? "idle";
          setPhase(ph);
          // Observers never see round.start, so time a Round from its first phase to its result.
          if (ph !== "idle" && phaseStart.current === null) phaseStart.current = performance.now();
          const alive = new Set(st.peers.map((p) => p.id));
          for (const id of Object.keys(target.current)) if (!alive.has(id)) delete target.current[id];
        } else if (msg.type === "round.result") {
          const r = msg.result as RoundResult;
          if (phaseStart.current !== null) {
            const sec = (performance.now() - phaseStart.current) / 1000;
            setRoundSec((prev) => (prev === null ? sec : prev * 0.6 + sec * 0.4));
          }
          phaseStart.current = null;
          setBeepsPerRound(r.order.length);
          const raw = positionsOf(r.order, r.layout, r.distances);
          target.current = alignTo(raw, target.current);
          // Smoothed per-pair values (median window + outlier gate + Kalman) keep labels from jumping.
          tracker.current.update(r);
          setPairs([
            ...r.distances.map((d) => ({ a: d.a, b: d.b, cm: tracker.current.get(d.a, d.b)?.smoothedCm ?? d.cm })),
            ...(r.dropped ?? []).map((d) => ({ a: d.a, b: d.b, cm: null })),
          ]);
          setRounds((n) => n + 1);
          setProblem(null);
          loop.current?.result();
        } else if (msg.type === "round.aborted") {
          phaseStart.current = null;
          setProblem(`Round aborted: ${String(msg.reason)}`);
          loop.current?.failed();
        } else if (msg.type === "error" && msg.inReplyTo === "session.chirp") {
          // A Round was still running: wait for it to end and ask again.
          const pending = pendingChirp.current;
          if (msg.code === "busy" && pending && pending.tries < 8) {
            pending.tries += 1;
            setTimeout(() => {
              if (pendingChirp.current === pending) link.current?.send({ type: "session.chirp", chirp: pending.chirp });
            }, 800);
          } else {
            pendingChirp.current = null;
            setProblem(describeError(String(msg.code)));
          }
        } else if (msg.type === "error") {
          // "busy" and "not-enough-peers" are transient: release and let the next tick retry.
          if (msg.code !== "busy") setProblem(describeError(String(msg.code)));
          loop.current?.failed();
        }
      },
      (s) => {
        setStatus(s);
        if (s === "replaced") setProblem("Another tab took this seat (4001). Reload to take it back.");
      },
      seatKey,
    );
    link.current = stop;
    return () => {
      loop.current?.reset();
      link.current = null;
      stop();
    };
  }, [room, enabled, seatKey]);

  const members = peers.filter((p) => p.role === "peer");
  const ready = members.filter((p) => p.status === "ready");

  useEffect(() => {
    const ids = ready.filter((p) => !excluded.includes(p.id)).map((p) => p.id);
    subset.current = excluded.length > 0 ? ids : undefined;
  });
  const measureOnce = useCallback(() => loop.current?.measure(repeatsRef.current), []);

  // Stop (or leaving server mode) must leave no pending lock and no chained repeats.
  useEffect(() => {
    if (!enabled || !running) loop.current?.reset();
  }, [enabled, running]);

  // Run: measure now, then on every tick. A new interval restarts the timer immediately.
  useEffect(() => {
    if (!enabled || !running || !room) return;
    measureOnce();
    const id = setInterval(measureOnce, Math.max(500, intervalMs));
    return () => clearInterval(id);
  }, [enabled, running, room, intervalMs, measureOnce]);

  const wanted: Chirp = preset === "custom" ? custom : PRESETS[preset];
  const wantedProblem = chirpProblem(wanted);
  const sameBand = roomChirp !== null && JSON.stringify(roomChirp) === JSON.stringify(wanted);

  /** Switch the band of the live room: every device follows through `session.state`, nobody re-joins. */
  const applyToRoom = (chirp: Chirp) => {
    if (!room) return;
    setRunning(false);
    loop.current?.reset();
    pendingChirp.current = { chirp, tries: 0 };
    if (link.current?.send({ type: "session.chirp", chirp })) setProblem(`Applying ${khz(chirp)} to room ${room}...`);
    else {
      pendingChirp.current = null;
      setProblem("Not connected to the room yet.");
    }
  };

  /** A new room is the other way: it keeps the old room untouched and gives the phones a new code. */
  const create = async (chirp: Chirp) => {
    setRunning(false);
    try {
      const code = await createRoom(chirp);
      setRounds(0);
      setPairs([]);
      setRoundSec(null);
      setExcluded([]);
      target.current = {};
      setCodeInput(code);
      setRoom(code);
      setProblem(`Room ${code} created with ${khz(chirp)}. Phones must join with this code or QR, then press Run.`);
    } catch (e) {
      setProblem(`Cannot create a room: ${(e as Error).message}`);
    }
  };

  // Auto-join the room named in the URL (?code=) once.
  useEffect(() => {
    if (enabled && !autoJoined && !room && initialCode.length === 6) {
      setAutoJoined(true);
      setRoom(initialCode);
    }
  }, [enabled, autoJoined, room, initialCode]);

  /** Current aligned positions. The first device still present is the radar's center ("self"). */
  const getNodes = useCallback((): ServerNode[] => {
    const nodes: ServerNode[] = [];
    for (const p of peersRef.current) {
      const pos = target.current[p.id];
      if (p.role === "peer" && pos) nodes.push({ id: p.id, name: p.name, x: pos.x, y: pos.y, status: p.status });
    }
    if (!nodes.some((n) => n.id === anchor.current)) anchor.current = nodes[0]?.id ?? null;
    nodes.sort((a, b) => (a.id === anchor.current ? -1 : b.id === anchor.current ? 1 : 0));
    return nodes;
  }, []);

  return {
    getNodes,
    colorFor,
    room,
    status,
    rounds,
    phase,
    problem,
    codeInput,
    setCodeInput,
    setRoom,
    members,
    ready,
    running,
    setRunning,
    intervalMs,
    setIntervalMs,
    preset,
    setPreset,
    custom,
    setCustom,
    roomChirp,
    roundSec,
    beepsPerRound,
    repeats,
    setRepeats,
    excluded,
    setExcluded,
    measuring,
    measureOnce,
    wanted,
    wantedProblem,
    sameBand,
    create,
    applyToRoom,
    pairs,
  };
}

export type ServerRadarState = ReturnType<typeof useServerRadar>;

const input = "num h-7 rounded-lg border border-white/15 bg-white/5 px-2";

/** Compact glass drawer with the server controls, in the radar's HUD style. */
export function ServerPanel({
  s,
  className = "absolute left-3 top-16 z-40 sm:left-4 sm:top-[72px]",
  fixedRoom = false,
}: {
  s: ServerRadarState;
  /** Where the drawer sits; the radar floats it over the canvas. */
  className?: string;
  /** The room comes from the page (the host map): no creating, joining or switching rooms here. */
  fixedRoom?: boolean;
}) {
  const [open, setOpen] = useState(true);
  // /phone joins as a Peer (Chirps) and streams its Motion on the same seat.
  const peerUrl = typeof window === "undefined" ? "" : `${window.location.origin}/phone?code=${s.room ?? ""}`;
  const names = new Map(s.members.map((p) => [p.id, p.name]));
  const lines = s.pairs.filter((l) => names.has(l.a) && names.has(l.b));
  return (
    <div className={`pointer-events-auto flex max-h-[calc(100dvh-14rem)] w-[min(300px,calc(100vw-1.5rem))] flex-col gap-2 ${className}`}>
      <button type="button" onClick={() => setOpen((v) => !v)} className={`${chip} self-start`}>
        {s.room ?? "Sin sala"} · {s.status} · {s.rounds} {open ? "▾" : "▸"}
      </button>
      {open && (
        <div className="flex min-h-0 flex-col gap-2.5 overflow-y-auto rounded-2xl border border-white/15 bg-black/55 p-3 text-[11px] text-white/80 backdrop-blur-md">
          {s.room && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => s.setRunning((v) => !v)}
                className={`h-8 flex-1 rounded-full text-[12px] font-semibold ${
                  s.running ? "border border-[#f87171] bg-[#f87171]/20 text-[#f87171]" : "bg-signal text-ink-0"
                }`}
              >
                {s.running ? "Stop" : "Run"}
              </button>
              <button type="button" className={chip} disabled={s.measuring} onClick={s.measureOnce}>
                {s.measuring ? "..." : "Once"}
              </button>
            </div>
          )}

          <div className="grid grid-cols-3 gap-1">
            {(["default", "ultra", "custom"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => s.setPreset(k)}
                title={k === "default" ? "Audible 2-6 kHz, 50 ms" : k === "ultra" ? "Near-ultrasonic 17.5-20.5 kHz" : "Custom (up to 23 kHz)"}
                className={`h-7 rounded-full border border-white/15 px-1 text-[10px] ${s.preset === k ? "border-signal bg-signal/20 text-signal" : ""}`}
              >
                {k === "default" ? "2-6 kHz" : k === "ultra" ? "17.5-20.5" : "Custom"}
              </button>
            ))}
          </div>
          {s.preset === "custom" && (
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ["f0Hz", "Low Hz"],
                  ["f1Hz", "High Hz"],
                  ["durationMs", "Dur ms"],
                  ["fadeMs", "Fade ms"],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="flex flex-col gap-0.5">
                  {label}
                  <input type="number" value={s.custom[k]} onChange={(e) => s.setCustom({ ...s.custom, [k]: Number(e.target.value) })} className={input} />
                </label>
              ))}
            </div>
          )}
          {s.wantedProblem && <p className="text-[#fbbf24]">{s.wantedProblem}</p>}
          <button
            type="button"
            disabled={s.wantedProblem !== null || (s.room !== null && s.sameBand)}
            onClick={() => (s.room ? s.applyToRoom(s.wanted) : void s.create(s.wanted))}
            className="h-8 rounded-full bg-signal text-[12px] font-semibold text-ink-0 disabled:opacity-40"
          >
            {!s.room ? "Create room" : s.sameBand ? "Room uses this band" : "Apply to room"}
          </button>
          {s.room && !fixedRoom && (
            <button type="button" className={chip} disabled={s.wantedProblem !== null} onClick={() => void s.create(s.wanted)}>
              New room with this band
            </button>
          )}
          <p className="num text-white/45">{s.roomChirp ? `Room band: ${khz(s.roomChirp)}` : "Pick a band, then create the room."}</p>

          <div className={fixedRoom ? "hidden" : "flex gap-1.5"}>
            <input
              value={s.codeInput}
              onChange={(e) => s.setCodeInput(e.target.value.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "").slice(0, 6))}
              placeholder="CODE"
              className={`${input} w-24 tracking-[0.2em]`}
            />
            <button type="button" className={chip} disabled={s.codeInput.length !== 6} onClick={() => s.setRoom(s.codeInput)}>
              Join
            </button>
          </div>

          {s.room && !fixedRoom && (
            <div className="flex items-center gap-2.5">
              <div className="rounded-lg bg-white p-1">
                <QRCodeSVG value={peerUrl} size={64} />
              </div>
              <p className="num break-all text-white/60">{peerUrl}</p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1">
              Every
              <input type="number" min={500} step={250} value={s.intervalMs} onChange={(e) => s.setIntervalMs(Math.max(500, Number(e.target.value) || 1000))} className={`${input} w-16`} />
              ms
            </label>
            <label className="flex items-center gap-1">
              Repeats
              <input type="number" min={1} max={5} value={s.repeats} onChange={(e) => s.setRepeats(Math.min(5, Math.max(1, Number(e.target.value) || 1)))} className={`${input} w-11`} />
            </label>
          </div>
          <p className="num text-white/55">
            {s.roundSec
              ? `Round ~${s.roundSec.toFixed(1)} s · ${(s.beepsPerRound / s.roundSec).toFixed(1)} beeps/s`
              : "Beeps/s shows after the first round."}
          </p>

          {s.members.length > 0 && (
            <div className="space-y-1">
              {s.members.map((p) => (
                <label key={p.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={!s.excluded.includes(p.id)}
                    onChange={(e) => s.setExcluded((x) => (e.target.checked ? x.filter((i) => i !== p.id) : [...x, p.id]))}
                  />
                  <span className="h-2 w-2 rounded-full" style={{ background: s.colorFor(p.id) }} />
                  <span>{p.name}</span>
                  <span className="text-white/45">{p.status}</span>
                </label>
              ))}
            </div>
          )}
          {lines.length > 0 && (
            <div className="num space-y-0.5 text-white/65">
              {lines.map((l) => (
                <p key={`${l.a}|${l.b}`} className={l.cm === null ? "text-[#f87171]" : ""}>
                  {names.get(l.a)} - {names.get(l.b)}: {l.cm === null ? "no signal" : fmt(l.cm)}
                </p>
              ))}
            </div>
          )}
          <p className="num text-white/45">Round: {s.phase}</p>
          {s.problem && <p className="text-[#fbbf24]">{s.problem}</p>}
        </div>
      )}
    </div>
  );
}
