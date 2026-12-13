"use client";

import { type BeepBeepSession, createDistanceTracker } from "@beep-beep/sdk";
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { serverUrl } from "@/lib/beepbeep/config";
import { peerClient } from "@/lib/beepbeep/peerClient";
import { alignTo, type Positions, positionsOf } from "@/lib/beepbeep/radarModel";
import { createRoom, type LinkStatus, watch } from "@/lib/beepbeep/screenClient";
import { describeError, type RoundResult, type ServerPeer, type ServerState } from "@/lib/beepbeep/types";

const COLORS = ["#c6f135", "#38bdf8", "#fb7185", "#fbbf24", "#34d399", "#f97316", "#2dd4bf", "#e2e8f0"];
const SELF_NAME = "Radar";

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
  const [auto, setAuto] = useState(true);
  const [intervalS, setIntervalS] = useState(4);
  const [repeats, setRepeats] = useState(1);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [ctl, setCtl] = useState<BeepBeepSession | null>(null);
  const [measuring, setMeasuring] = useState(false);

  const target = useRef<Positions>({});
  const [shown, setShown] = useState<Positions>({});
  const shownRef = useRef<Positions>({});
  const view = useRef({ cx: 0, cy: 0, s: 1 });
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 800, h: 600 });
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
    return watch(
      { code: room },
      (msg) => {
        if (msg.type === "session.state") {
          const st = msg.state as ServerState;
          setPeers(st.peers);
          setPhase(st.round?.phase ?? "idle");
          const alive = new Set(st.peers.map((p) => p.id));
          for (const id of Object.keys(target.current)) if (!alive.has(id)) delete target.current[id];
        } else if (msg.type === "round.result") {
          const r = msg.result as RoundResult;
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
        } else if (msg.type === "round.aborted") setProblem(`Round aborted: ${String(msg.reason)}`);
        else if (msg.type === "error") setProblem(describeError(String(msg.code)));
      },
      (s) => {
        setStatus(s);
        if (s === "replaced") setProblem("Another tab took this seat (4001). Reload to take it back.");
      },
    );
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
  const selfId = ctl?.self.id ?? null;
  const members = peers.filter((p) => p.role === "peer" && p.id !== selfId);
  const ready = members.filter((p) => p.status === "ready");

  const measureOnce = useCallback(async () => {
    if (!ctl || measuring) return;
    setMeasuring(true);
    const ids = ready.filter((p) => !excluded.includes(p.id)).map((p) => p.id);
    const run = (peerIds?: string[]) => ctl.measure({ repeats, ...(peerIds ? { peers: peerIds } : {}) });
    try {
      try {
        // Leave this controller out of the Round when at least two others can take part.
        await run(ids.length >= 2 ? ids : undefined);
      } catch (e) {
        // Older servers don't know `peers`: measure with everybody instead.
        if ((e as { code?: string }).code === "invalid-message") await run();
        else throw e;
      }
    } catch (e) {
      const err = e as { code?: string; reason?: string; message?: string };
      setProblem(err.reason ? `Round aborted: ${err.reason}` : describeError(err.code ?? err.message ?? "error"));
    } finally {
      setMeasuring(false);
    }
  }, [ctl, measuring, ready, excluded, repeats]);

  const measureRef = useRef(measureOnce);
  useEffect(() => {
    measureRef.current = measureOnce;
  }, [measureOnce]);
  useEffect(() => {
    if (!auto || !ctl) return;
    const id = setInterval(() => void measureRef.current(), Math.max(2, intervalS) * 1000);
    return () => clearInterval(id);
  }, [auto, ctl, intervalS]);

  useEffect(
    () => () => {
      void ctl?.leave();
    },
    [ctl],
  );

  const startController = async () => {
    if (!room) return;
    try {
      // Inside the click: audio and the mic can only be unlocked from a user gesture.
      await peerClient().unlockAudio();
      setCtl(await peerClient().join(room, { name: SELF_NAME }));
    } catch (e) {
      setProblem(describeError((e as { code?: string; message?: string }).code ?? String((e as Error).message)));
    }
  };

  const create = async () => {
    try {
      const code = await createRoom();
      setCodeInput(code);
      setRoom(code);
    } catch (e) {
      setProblem(`Cannot create a room: ${(e as Error).message}`);
    }
  };

  const peerUrl = typeof window === "undefined" ? "" : `${window.location.origin}/peer?code=${room ?? ""}`;
  const toScreen = (p: { x: number; y: number }) => ({
    x: box.w / 2 + (p.x - view.current.cx) * view.current.s,
    y: box.h / 2 + 20 + (p.y - view.current.cy) * view.current.s,
  });
  const ids = Object.keys(shown).filter((id) => names.has(id) && id !== selfId);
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
            ? "Create a room or enter a code."
            : ctl
              ? `Waiting for at least 2 ready devices (${ready.length} ready).`
              : "Press \"Start measuring\" once the devices have joined."}
        </p>
      )}

      {/* Controls */}
      <div className="absolute left-3 top-14 z-50 flex max-w-[330px] flex-col gap-2 sm:left-4 sm:top-16">
        <button type="button" onClick={() => setPanel((v) => !v)} className={`${chip} self-start`}>
          {room ?? "No room"} · {status} · {rounds} rounds {panel ? "▾" : "▸"}
        </button>
        {panel && (
          <div className="flex flex-col gap-3 rounded-2xl border border-white/15 bg-black/70 p-3 text-[12px] backdrop-blur-md">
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
              <button type="button" className={chip} onClick={create}>
                New room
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

            {room && !ctl && (
              <button type="button" onClick={startController} className={`${chip} bg-signal text-ink-0`}>
                Start measuring
              </button>
            )}

            {ctl && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className={`${chip} bg-signal text-ink-0`} disabled={measuring} onClick={() => void measureOnce()}>
                    {measuring ? "Measuring..." : "Measure now"}
                  </button>
                  <label className="flex items-center gap-1 text-white/70">
                    <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
                    Auto every
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={60}
                    value={intervalS}
                    onChange={(e) => setIntervalS(Number(e.target.value) || 4)}
                    className="num h-8 w-14 rounded-lg border border-white/15 bg-white/5 px-2"
                  />
                  <span className="text-white/70">s</span>
                </div>
                <label className="flex items-center gap-2 text-white/70">
                  Repeats (median)
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={repeats}
                    onChange={(e) => setRepeats(Math.min(5, Math.max(1, Number(e.target.value) || 1)))}
                    className="num h-8 w-14 rounded-lg border border-white/15 bg-white/5 px-2"
                  />
                </label>
              </>
            )}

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
