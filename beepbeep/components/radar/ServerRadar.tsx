"use client";

import { createDistanceTracker, DEFAULT_CHIRP_SPEC, NEAR_ULTRASONIC_CHIRP_SPEC } from "@beep-beep/sdk";
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { serverUrl } from "@/lib/beepbeep/config";
import { alignTo, type Positions, positionsOf } from "@/lib/beepbeep/radarModel";
import { createRoom, type LinkStatus, watch } from "@/lib/beepbeep/screenClient";
import { describeError, type RoundResult, type ServerPeer, type ServerState } from "@/lib/beepbeep/types";

const COLORS = ["#c6f135", "#38bdf8", "#fb7185", "#fbbf24", "#34d399", "#f97316", "#2dd4bf", "#e2e8f0"];

type Chirp = { f0Hz: number; f1Hz: number; durationMs: number; fadeMs: number };
type Preset = "default" | "ultra" | "custom";
const PRESETS: Record<Exclude<Preset, "custom">, Chirp> = { default: DEFAULT_CHIRP_SPEC, ultra: NEAR_ULTRASONIC_CHIRP_SPEC };

/** Same limits as the protocol's ChirpSpec; returns the problem or null. */
function chirpProblem(c: Chirp): string | null {
  if (![c.f0Hz, c.f1Hz].every((f) => f >= 100 && f <= 23000)) return "Frequencies must be 100 to 23000 Hz.";
  if (c.f0Hz === c.f1Hz) return "Low and high must differ.";
  if (c.durationMs < 5 || c.durationMs > 500) return "Duration must be 5 to 500 ms.";
  if (c.fadeMs * 2 > c.durationMs) return "Fades must fit in the duration.";
  return null;
}
const khz = (c: Chirp) => `${(Math.min(c.f0Hz, c.f1Hz) / 1000).toFixed(1)}-${(Math.max(c.f0Hz, c.f1Hz) / 1000).toFixed(1)} kHz, ${c.durationMs} ms`;

interface PairLine {
  a: string;
  b: string;
  cm: number | null;
}

const fmt = (cm: number) => (cm >= 100 ? `${(cm / 100).toFixed(2)} m` : `${Math.round(cm)} cm`);
const chip = "h-8 rounded-full border border-white/15 bg-black/55 px-3 text-[11px] font-medium text-white/85 backdrop-blur-md";

/**
 * Radar fed by beepbeep-server: this screen is the observer (it joins or creates the room and
 * only watches). Because an observer can't request a Round, it also opens a controller Peer that
 * does, and that Peer stays out of the measurement when the server supports `peers` subsets.
 */
export function ServerRadar({ initialCode }: { initialCode: string }) {
  const [codeInput, setCodeInput] = useState(initialCode);
  const [room, setRoom] = useState<string | null>(null);
  const [status, setStatus] = useState<LinkStatus>("connecting");
  const [peers, setPeers] = useState<ServerPeer[]>([]);
  const [phase, setPhase] = useState("idle");
  const [pairs, setPairs] = useState<PairLine[]>([]);
  const [rounds, setRounds] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [panel, setPanel] = useState(true);
  // Settings of the controller
  const [running, setRunning] = useState(false);
  const [intervalMs, setIntervalMs] = useState(4000);
  const [preset, setPreset] = useState<Preset>("default");
  const [custom, setCustom] = useState<Chirp>({ f0Hz: 3000, f1Hz: 8000, durationMs: 60, fadeMs: 5 });
  const [roomChirp, setRoomChirp] = useState<Chirp | null>(null);
  const [roundSec, setRoundSec] = useState<number | null>(null);
  const [beepsPerRound, setBeepsPerRound] = useState(0);
  const [repeats, setRepeats] = useState(1);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [measuring, setMeasuring] = useState(false);
  const link = useRef<{ send: (msg: object) => void } | null>(null);
  const inflight = useRef(false);
  const repeatsLeft = useRef(0);
  const subset = useRef<string[] | undefined>(undefined);
  const requestRound = useRef<() => void>(() => {});

  const target = useRef<Positions>({});
  const [shown, setShown] = useState<Positions>({});
  const shownRef = useRef<Positions>({});
  const view = useRef({ cx: 0, cy: 0, s: 1 });
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 800, h: 600 });
  const phaseStart = useRef<number | null>(null);
  const tracker = useRef(createDistanceTracker());
  const colorOf = useRef(new Map<string, string>());

  const colorFor = (id: string) => {
    let c = colorOf.current.get(id);
    if (!c) colorOf.current.set(id, (c = COLORS[colorOf.current.size % COLORS.length]));
    return c;
  };

  // Observer connection
  useEffect(() => {
    if (!room) return;
    target.current = {};
    tracker.current.reset();
    inflight.current = false;
    setMeasuring(false);
    const finish = (again: boolean) => {
      inflight.current = false;
      setMeasuring(false);
      if (again && repeatsLeft.current > 0) {
        repeatsLeft.current -= 1;
        requestRound.current();
      } else repeatsLeft.current = 0;
    };
    const stop = watch(
      { code: room },
      (msg) => {
        if (msg.type === "session.state") {
          const st = msg.state as ServerState;
          setPeers(st.peers);
          setRoomChirp(st.chirp ?? null);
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
          finish(true);
        } else if (msg.type === "round.aborted") {
          phaseStart.current = null;
          setProblem(`Round aborted: ${String(msg.reason)}`);
          finish(false);
        } else if (msg.type === "error") {
          setProblem(describeError(String(msg.code)));
          finish(false);
        }
      },
      (s) => {
        setStatus(s);
        if (s === "replaced") setProblem("Another tab took this seat (4001). Reload to take it back.");
      },
    );
    link.current = stop;
    return () => {
      link.current = null;
      stop();
    };
  }, [room]);

  // Animation: bubbles glide to the latest aligned positions and the view refits smoothly.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    let raf = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      const k = Math.min(1, dt * 5);
      const next: Positions = {};
      for (const [id, t] of Object.entries(target.current)) {
        const cur = shownRef.current[id] ?? t;
        next[id] = { x: cur.x + (t.x - cur.x) * k, y: cur.y + (t.y - cur.y) * k };
      }
      shownRef.current = next;
      const pts = Object.values(next);
      if (pts.length > 0) {
        const xs = pts.map((p) => p.x);
        const ys = pts.map((p) => p.y);
        const spanX = Math.max(60, Math.max(...xs) - Math.min(...xs));
        const spanY = Math.max(60, Math.max(...ys) - Math.min(...ys));
        const s = Math.min((el.clientWidth - 220) / spanX, (el.clientHeight - 260) / spanY, 6);
        const v = view.current;
        v.cx += ((Math.max(...xs) + Math.min(...xs)) / 2 - v.cx) * k;
        v.cy += ((Math.max(...ys) + Math.min(...ys)) / 2 - v.cy) * k;
        v.s += (s - v.s) * k;
      }
      setShown(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  const names = useMemo(() => new Map(peers.map((p) => [p.id, p.name])), [peers]);
  const members = peers.filter((p) => p.role === "peer");
  const ready = members.filter((p) => p.status === "ready");

  // The observer asks for Rounds on its own seat: it never records, plays or unlocks audio.
  useEffect(() => {
    const ids = ready.filter((p) => !excluded.includes(p.id)).map((p) => p.id);
    subset.current = excluded.length > 0 ? ids : undefined;
  });
  useEffect(() => {
    requestRound.current = () => {
      if (!link.current || inflight.current) return;
      inflight.current = true;
      setMeasuring(true);
      link.current.send({ type: "round.request", ...(subset.current ? { peers: subset.current } : {}) });
      // Never stay locked if the server answers with nothing.
      setTimeout(() => {
        if (inflight.current) {
          inflight.current = false;
          setMeasuring(false);
        }
      }, 20_000);
    };
  });

  const measureOnce = useCallback(() => {
    repeatsLeft.current = repeats - 1;
    requestRound.current();
  }, [repeats]);

  useEffect(() => {
    if (!running || !room) return;
    measureOnce();
    const id = setInterval(measureOnce, Math.max(500, intervalMs));
    return () => clearInterval(id);
  }, [running, room, intervalMs, measureOnce]);

  const wanted: Chirp = preset === "custom" ? custom : PRESETS[preset];
  const wantedProblem = chirpProblem(wanted);
  const sameBand = roomChirp !== null && JSON.stringify(roomChirp) === JSON.stringify(wanted);

  /** The Chirp Spec is fixed per Session: a new band means a new room, so the devices must re-join. */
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

  const peerUrl = typeof window === "undefined" ? "" : `${window.location.origin}/peer?code=${room ?? ""}`;
  const toScreen = (p: { x: number; y: number }) => ({
    x: box.w / 2 + (p.x - view.current.cx) * view.current.s,
    y: box.h / 2 + 20 + (p.y - view.current.cy) * view.current.s,
  });
  const ids = Object.keys(shown).filter((id) => names.has(id) && id);
  const lines = pairs.filter((l) => shown[l.a] && shown[l.b] && names.has(l.a) && names.has(l.b));

  return (
    <div ref={boxRef} className="absolute inset-0 z-40 overflow-hidden bg-black text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(56,189,248,0.10),transparent_65%)]" />
      <svg className="absolute inset-0 h-full w-full" aria-label="Relative positions">
        <defs>
          {ids.map((id) => (
            <radialGradient key={id} id={`g-${id}`}>
              <stop offset="0%" stopColor={colorFor(id)} stopOpacity="0.95" />
              <stop offset="65%" stopColor={colorFor(id)} stopOpacity="0.55" />
              <stop offset="100%" stopColor={colorFor(id)} stopOpacity="0" />
            </radialGradient>
          ))}
        </defs>
        {lines.map((l) => {
          const a = toScreen(shown[l.a]);
          const b = toScreen(shown[l.b]);
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          const none = l.cm === null;
          return (
            <g key={`${l.a}|${l.b}`}>
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={none ? "#f87171" : "rgba(255,255,255,0.5)"}
                strokeWidth={none ? 1.5 : 2}
                strokeDasharray={none ? "6 6" : undefined}
              />
              <rect x={mx - 40} y={my - 12} width="80" height="24" rx="12" fill="rgba(0,0,0,0.78)" stroke="rgba(255,255,255,0.2)" />
              <text x={mx} y={my + 4} textAnchor="middle" fontSize="12" fill={none ? "#f87171" : "#fff"} className="num">
                {none ? "no signal" : fmt(l.cm as number)}
              </text>
            </g>
          );
        })}
        {ids.map((id) => {
          const p = toScreen(shown[id]);
          return (
            <g key={id}>
              <circle cx={p.x} cy={p.y} r={64} fill={`url(#g-${id})`} />
              <circle cx={p.x} cy={p.y} r={22} fill={colorFor(id)} stroke="rgba(255,255,255,0.8)" strokeWidth="2" />
              <text x={p.x} y={p.y + 52} textAnchor="middle" fontSize="14" fontWeight="600" fill="#fff">
                {names.get(id)}
              </text>
            </g>
          );
        })}
      </svg>

      {ids.length === 0 && (
        <p className="absolute inset-x-0 top-1/2 text-center text-[14px] text-white/60">
          {!room
            ? "Pick a band, then create a room (or enter a code)."
            : `Waiting for at least 2 ready devices (${ready.length} ready). Press Run once they joined.`}
        </p>
      )}

      {/* Controls */}
      <div className="absolute left-3 top-14 z-50 flex max-w-[330px] flex-col gap-2 sm:left-4 sm:top-16">
        <button type="button" onClick={() => setPanel((v) => !v)} className={`${chip} self-start`}>
          {room ?? "No room"} · {status} · {rounds} rounds {panel ? "▾" : "▸"}
        </button>
        {panel && (
          <div className="flex flex-col gap-3 rounded-2xl border border-white/15 bg-black/70 p-3 text-[12px] backdrop-blur-md">
            <div className="space-y-2 rounded-xl border border-white/10 p-2">
              <p className="text-[13px] font-semibold text-white">Chirp band</p>
              <p className="num text-white/70">{roomChirp ? `This room: ${khz(roomChirp)}` : "No room yet: the room is created with the band you pick."}</p>
              <div className="flex flex-col gap-1.5">
                {(["default", "ultra", "custom"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setPreset(k)}
                    className={`${chip} ${preset === k ? "border-signal bg-signal/20 text-signal" : ""}`}
                  >
                    {k === "default" ? "Audible 2-6 kHz" : k === "ultra" ? "Near-ultrasonic 17.5-20.5 kHz" : "Custom (up to 23 kHz)"}
                  </button>
                ))}
              </div>
              {preset === "custom" && (
                <div className="grid grid-cols-2 gap-2 text-white/70">
                  {(
                    [
                      ["f0Hz", "Low Hz"],
                      ["f1Hz", "High Hz"],
                      ["durationMs", "Duration ms"],
                      ["fadeMs", "Fade ms"],
                    ] as const
                  ).map(([k, label]) => (
                    <label key={k} className="flex flex-col gap-0.5">
                      {label}
                      <input
                        type="number"
                        value={custom[k]}
                        onChange={(e) => setCustom({ ...custom, [k]: Number(e.target.value) })}
                        className="num h-8 rounded-lg border border-white/15 bg-white/5 px-2"
                      />
                    </label>
                  ))}
                </div>
              )}
              {wantedProblem && <p className="text-[#fbbf24]">{wantedProblem}</p>}
              <button
                type="button"
                disabled={wantedProblem !== null || (room !== null && sameBand)}
                onClick={() => void create(wanted)}
                className={`${chip} w-full bg-signal text-ink-0 disabled:opacity-40`}
              >
                {!room ? `Create room (${khz(wanted)})` : sameBand ? "Room already uses this band" : "New room with this band"}
              </button>
              <p className="text-white/40">The band is fixed per room: a new band means a new code and the phones must re-join.</p>
            </div>

            <div className="flex gap-2">
              <input
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "").slice(0, 6))}
                placeholder="CODE"
                className="num h-8 w-24 rounded-lg border border-white/15 bg-white/5 px-2 tracking-[0.2em]"
              />
              <button type="button" className={chip} disabled={codeInput.length !== 6} onClick={() => setRoom(codeInput)}>
                Join
              </button>
            </div>
            <p className="num break-all text-white/45">{serverUrl()}</p>

            {room && (
              <div className="flex items-center gap-3">
                <div className="rounded-lg bg-white p-1.5">
                  <QRCodeSVG value={peerUrl} size={84} />
                </div>
                <p className="break-all text-white/60">
                  Devices join as peers:
                  <br />
                  <span className="num text-white/85">{peerUrl}</span>
                </p>
              </div>
            )}

            {room && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRunning((v) => !v)}
                  className={`h-10 flex-1 rounded-full text-[13px] font-semibold ${
                    running ? "border border-[#f87171] bg-[#f87171]/20 text-[#f87171]" : "bg-signal text-ink-0"
                  }`}
                >
                  {running ? "Stop" : "Run"}
                </button>
                <button type="button" className={chip} disabled={measuring} onClick={measureOnce}>
                  {measuring ? "Measuring..." : "Measure once"}
                </button>
              </div>
            )}

            <div className="space-y-2 rounded-xl border border-white/10 p-2">
              <p className="text-white/45">Rate</p>
              <div className="flex flex-wrap items-center gap-2 text-white/70">
                <label className="flex items-center gap-1">
                  Every
                  <input
                    type="number"
                    min={500}
                    step={250}
                    value={intervalMs}
                    onChange={(e) => setIntervalMs(Math.max(500, Number(e.target.value) || 4000))}
                    className="num h-8 w-20 rounded-lg border border-white/15 bg-white/5 px-2"
                  />
                  ms
                </label>
                <label className="flex items-center gap-1">
                  Repeats
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={repeats}
                    onChange={(e) => setRepeats(Math.min(5, Math.max(1, Number(e.target.value) || 1)))}
                    className="num h-8 w-14 rounded-lg border border-white/15 bg-white/5 px-2"
                  />
                </label>
              </div>
              <p className="num text-white/60">
                {roundSec
                  ? `Round ~${roundSec.toFixed(1)} s · ${beepsPerRound} beeps → ${(beepsPerRound / roundSec).toFixed(1)} beeps/s · ${(
                      1 / Math.max(intervalMs / 1000, roundSec * repeats)
                    ).toFixed(2)} measurements/s`
                  : "Beeps/s shows after the first round."}
              </p>
            </div>

            {members.length > 0 && (
              <div className="space-y-1">
                <p className="text-white/45">Devices (untick to leave out of Rounds)</p>
                {members.map((p) => (
                  <label key={p.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={!excluded.includes(p.id)}
                      onChange={(e) => setExcluded((x) => (e.target.checked ? x.filter((i) => i !== p.id) : [...x, p.id]))}
                    />
                    <span className="h-2 w-2 rounded-full" style={{ background: colorFor(p.id) }} />
                    <span>{p.name}</span>
                    <span className="text-white/45">{p.status}</span>
                  </label>
                ))}
              </div>
            )}
            <p className="num text-white/45">Round: {phase}</p>
            {problem && <p className="text-[#fbbf24]">{problem}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
