"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AcousticRippleGrid } from "@/components/bits/AcousticRippleGrid";
import { DinoIcon, HostRadarIcon, LiquidOrbsIcon, MonitorIcon, PhoneSensorIcon, WavePulseIcon } from "@/components/bits/Icons";
import { SpotlightCard } from "@/components/bits/SpotlightCard";
import { StarBorder } from "@/components/bits/StarBorder";
import { DinoPhoneView } from "@/components/dino/DinoPhoneView";
import { IDLE_TELEMETRY, type PhoneTelemetryInput } from "@/components/dino/types";
import { LiquidRadarView } from "@/components/radar/LiquidRadarView";
import { AttitudeIndicator } from "@/components/ui/AttitudeIndicator";
import { Mark } from "@/components/ui/Mark";
import { copy } from "@/lib/copy";
import type { BeepBeepSession } from "@beep-beep/sdk";
import { peerClient, setDevice as setPeerDevice } from "@/lib/beepbeep/peerClient";
import { serverUrl } from "@/lib/beepbeep/config";
import { describeError } from "@/lib/beepbeep/types";
import { usePeerSession } from "@/lib/beepbeep/usePeerSession";
import { readBattery, readDeviceInfo, requestMotionPermission } from "@/lib/motion/device";
import { attitude, flatOrientationToQuat, POSE_LABEL } from "@/lib/motion/orientation";
import { type DeviceInfo, type MotionSample, SessionCode } from "@/lib/motion/protocol";
import type { ConnectionState } from "@/lib/motion/useMotionSession";
import { rememberSession, useLastSession } from "@/lib/sessionMemory";

/** Sample rate sent to the server. Orientation events fire at ~60 Hz; 20 Hz looks smooth after damping. */
const SEND_HZ = 20;
const NAME_KEY = "beepbeep.name";
const noopSubscribe = () => () => {};
const sanitize = (v: string) => v.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "").slice(0, 6);

const input =
  "h-12 w-full rounded-[8px] border border-line bg-ink-2 px-3.5 text-[16px] text-text placeholder:text-text-faint transition-colors focus:border-signal";

export default function PhoneView() {
  const params = useSearchParams();
  const lastSession = useLastSession();
  const initialParam = sanitize(params.get("code") ?? "");
  const [code, setCode] = useState(initialParam);
  const storedName = useSyncExternalStore(
    noopSubscribe,
    () => localStorage.getItem(NAME_KEY) ?? "",
    () => "",
  );
  const [typedName, setName] = useState<string | null>(null);
  const name = typedName ?? storedName;
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [session, setSession] = useState<BeepBeepSession | null>(null);
  const [joining, setJoining] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const validCode = SessionCode.safeParse(code).success;
  const suggestedCode = !code && lastSession && lastSession !== "DEMO42" ? lastSession : null;

  // Leaving the page leaves the room; the ref is still null when Strict Mode replays the mount.
  const sessionRef = useRef<BeepBeepSession | null>(null);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  useEffect(() => () => void sessionRef.current?.leave(), []);

  async function start() {
    setProblem(null);
    setJoining(true);
    if (!window.isSecureContext) setProblem(copy.phone.insecure);
    // Both must start inside the tap handler: iOS only unlocks audio and shows the motion prompt
    // from a user gesture, so neither waits for the other.
    const audio = peerClient()
      .unlockAudio()
      .then(
        () => true,
        () => false,
      );
    const permission = await requestMotionPermission();
    if (permission === "denied") setProblem(copy.phone.denied);
    if (permission === "unsupported") setProblem(copy.phone.unsupported);
    localStorage.setItem(NAME_KEY, name);
    rememberSession(code);
    const info = await readDeviceInfo(permission === "granted");
    setDevice(info);
    // The join carries the device, so the map knows the model from the first frame.
    setPeerDevice(info);
    if (!(await audio)) setProblem(copy.phone.noMic);
    try {
      setSession(await joinRoom(code, name.trim()));
    } catch (e) {
      const err = e as { code?: string; message?: string };
      setProblem(
        err.message === JOIN_TIMEOUT
          ? `${copy.phone.serverUnreachable} ${serverUrl()}`
          : `${copy.phone.joinFailed}: ${describeError(err.code ?? err.message ?? "error")}`,
      );
    } finally {
      setJoining(false);
    }
  }

  const leave = () => {
    void session?.leave();
    setSession(null);
  };

  // The SDK resumes a dropped seat on its own; once it gives up (the server freed the seat
  // after a long outage) the phone joins again as a new seat. The mic stays unlocked.
  const [seat, setSeat] = useState(0);
  const [subMode, setSubMode] = useState<"dino" | "radar" | "sensor">("dino");
  const trimmedName = name.trim();
  const rejoin = useCallback(async () => {
    const next = await joinRoom(code, trimmedName);
    setSession(next);
    setSeat((n) => n + 1);
  }, [code, trimmedName]);

  if (!session) {
    return (
      <main className="relative flex h-dvh items-center justify-center overflow-y-auto bg-ink-0 px-4 pb-24 pt-8">
        <div className="pointer-events-none fixed inset-0">
          <AcousticRippleGrid gap={38} ambientPings interactive={false} />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(8,10,13,0.86)_75%)]" />
        </div>

        <SpotlightCard className="relative z-10 w-full max-w-[420px] bg-ink-1/95 shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
          <form
            className="space-y-5 p-6"
            onSubmit={(e) => {
              e.preventDefault();
              if (validCode && name.trim() && !joining) start();
            }}
          >
            <div className="flex items-center justify-between">
              <Link href="/" className="flex items-center gap-2 text-[14px] font-semibold">
                <Mark />
                {copy.appName}
              </Link>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-ink-2 px-2.5 py-1 text-[11px] text-signal">
                <PhoneSensorIcon size={12} />
                Modo Celular
              </span>
            </div>

            <div className="space-y-1">
              <h1 className="text-[22px] font-semibold tracking-tight">{copy.phone.title}</h1>
              <p className="text-[13px] text-text-dim">{copy.phone.subtitle}</p>
            </div>

            {suggestedCode && (
              <button
                type="button"
                onClick={() => setCode(suggestedCode)}
                className="flex w-full items-center justify-between rounded-[8px] border border-signal/35 bg-signal/10 px-3.5 py-2.5 text-[12px] text-text transition-colors hover:bg-signal/15"
              >
                <span>Usar sesión activa</span>
                <span className="num font-semibold tracking-[0.16em] text-signal">{suggestedCode}</span>
              </button>
            )}

            <label className="block space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-medium text-text-dim">{copy.session}</span>
                <span className="num text-[11px] text-text-faint">{code.length}/6</span>
              </div>
              <input
                className={`${input} num tracking-[0.26em]`}
                value={code}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => setCode(sanitize(e.target.value))}
                placeholder="K7PX2M"
              />
            </label>

            <label className="block space-y-2">
              <span className="text-[12px] font-medium text-text-dim">{copy.phone.name}</span>
              <input
                className={input}
                value={name}
                maxLength={40}
                onChange={(e) => setName(e.target.value)}
                placeholder={copy.phone.namePlaceholder}
              />
            </label>

            <StarBorder className="w-full" speedSec={4.2}>
              <button
                type="submit"
                disabled={!validCode || !name.trim() || joining}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-[7.5px] bg-signal text-[14px] font-semibold text-ink-0 transition-opacity duration-150 hover:opacity-95 disabled:opacity-35"
              >
                <WavePulseIcon size={16} />
                {joining ? copy.phone.connecting : copy.phone.start}
              </button>
            </StarBorder>

            {problem && (
              <p className="rounded-[8px] border border-connecting/40 bg-ink-2 p-3 text-[12px] text-connecting" role="alert">
                {problem}
              </p>
            )}

            <div className="space-y-3 border-t border-line pt-4 text-[12px]">
              <Link
                href={validCode ? `/dino?code=${code}` : "/dino"}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-[8px] border border-signal/45 bg-signal/15 font-semibold text-signal transition-colors hover:bg-signal/20"
              >
                <DinoIcon size={15} />
                Abrir Dino Tamagotchi
              </Link>
              <Link
                href={validCode ? `/radar?code=${code}` : "/radar"}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-[8px] border border-line bg-ink-2 font-medium text-text-dim transition-colors hover:border-signal/40 hover:text-text"
              >
                <LiquidOrbsIcon size={15} />
                Probar Radar Líquido de proximidad
              </Link>
              <div className="flex items-center justify-between text-text-dim">
                <Link href={validCode ? `/s/${code}` : "/s/DEMO42"} className="inline-flex items-center gap-1.5 hover:text-signal">
                  <HostRadarIcon size={13} />
                  Ver como Host
                </Link>
                <Link href={validCode ? `/monitor?code=${code}` : "/monitor"} className="inline-flex items-center gap-1.5 hover:text-signal">
                  <MonitorIcon size={13} />
                  Abrir Monitoreo
                </Link>
              </div>
            </div>
          </form>
        </SpotlightCard>
      </main>
    );
  }

  return (
    <Streaming
      // A new seat is a new member id: remount so every hook starts from it.
      key={seat}
      peer={session}
      code={code}
      name={trimmedName}
      device={device}
      problem={problem}
      onLeave={leave}
      onRejoin={rejoin}
      subMode={subMode}
      setSubMode={setSubMode}
    />
  );
}

const JOIN_TIMEOUT = "join-timeout";
const JOIN_TIMEOUT_MS = 12_000;

/**
 * Join the room, giving up after JOIN_TIMEOUT_MS: an unreachable server (wrong
 * NEXT_PUBLIC_BEEPBEEP_WS_URL, tunnel down) would otherwise leave "Entrando a la sala…" forever.
 * A join that lands after the timeout is left at once, so no ghost seat stays in the room.
 */
function joinRoom(code: string, name: string): Promise<BeepBeepSession> {
  return new Promise((resolve, reject) => {
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      reject(new Error(JOIN_TIMEOUT));
    }, JOIN_TIMEOUT_MS);
    peerClient()
      .join(code, { name })
      .then(
        (s) => {
          clearTimeout(timer);
          if (late) void s.leave();
          else resolve(s);
        },
        (e) => {
          clearTimeout(timer);
          if (!late) reject(e);
        },
      );
  });
}

/** Wait before joining again after the seat is lost, and between failed attempts. */
const REJOIN_MS = 3000;

function Streaming({
  peer,
  code,
  name,
  device: initialDevice,
  problem,
  onLeave,
  onRejoin,
  subMode,
  setSubMode,
}: {
  peer: BeepBeepSession;
  code: string;
  name: string;
  device: DeviceInfo | null;
  problem: string | null;
  onLeave: () => void;
  onRejoin: () => Promise<void>;
  subMode: "dino" | "radar" | "sensor";
  setSubMode: (mode: "dino" | "radar" | "sensor") => void;
}) {
  const [device, setDevice] = useState(initialDevice);
  const session = usePeerSession(peer, device, name);

  // Seat lost for good: keep trying to join again until it works or the user leaves.
  useEffect(() => {
    if (session.connection !== "closed") return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const attempt = () => {
      onRejoin().catch(() => {
        if (alive) timer = setTimeout(attempt, REJOIN_MS);
      });
    };
    timer = setTimeout(attempt, REJOIN_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [session.connection, onRejoin]);
  const linkBanner = <LinkBanner state={session.connection} />;
  const [roundPhase, setRoundPhase] = useState(peer.roundPhase);
  useEffect(() => peer.on("roundPhase", setRoundPhase), [peer]);
  // "ready" comes from the server once the SDK has the mic and speaker running.
  const micReady = session.members.find((m) => m.id === session.selfId)?.status === "ready";
  const micBanner = <MicBanner ready={micReady || session.connection !== "connected"} />;
  const [last, setLast] = useState<MotionSample | null>(null);
  const latest = useRef<{ alpha: number; beta: number; gamma: number } | null>(null);
  const motion = useRef<{ accel: number | null; rotationRate: number | null }>({ accel: null, rotationRate: null });
  const dinoTelemetryRef = useRef<PhoneTelemetryInput>({
    ...IDLE_TELEMETRY,
    battery: initialDevice?.battery ?? null,
    platform: initialDevice?.label ?? null,
  });
  const { sendMotion } = session;

  useEffect(() => {
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.alpha == null && e.beta == null) return; // desktop browsers fire one empty event
      latest.current = { alpha: e.alpha ?? 0, beta: e.beta ?? 0, gamma: e.gamma ?? 0 };
    };
    // devicemotion fires at ~60 Hz but samples go out at 20 Hz: keep the peak in between, so a
    // tap (a bump between two phones lasts ~50-100 ms) is never lost between samples.
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.acceleration;
      const r = e.rotationRate;
      const accel = a && a.x != null ? Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0) : null;
      const prevPeak = motion.current.accel;
      motion.current = {
        accel: accel === null ? prevPeak : Math.max(accel, prevPeak ?? 0),
        rotationRate: r && r.alpha != null ? Math.hypot(r.alpha ?? 0, r.beta ?? 0, r.gamma ?? 0) : null,
      };
    };
    window.addEventListener("deviceorientation", onOrientation);
    window.addEventListener("devicemotion", onMotion);

    const timer = setInterval(() => {
      const o = latest.current;
      if (!o) return;
      const sample: MotionSample = {
        orientation: { ...o, screenAngle: screen.orientation?.angle ?? 0 },
        accel: motion.current.accel,
        rotationRate: motion.current.rotationRate,
        t: Date.now(),
      };
      motion.current = { ...motion.current, accel: null };
      sendMotion(sample);
      setLast(sample);
      const att = attitude(flatOrientationToQuat(o.alpha, o.beta, o.gamma));
      dinoTelemetryRef.current.pitchDeg = att.pitch;
      dinoTelemetryRef.current.rollDeg = att.roll;
      dinoTelemetryRef.current.headingDeg = att.heading;
      dinoTelemetryRef.current.pose = att.pose;
      dinoTelemetryRef.current.accel = sample.accel;
      dinoTelemetryRef.current.rotationRate = sample.rotationRate;
      dinoTelemetryRef.current.hz = SEND_HZ;
    }, 1000 / SEND_HZ);

    // Battery changes slowly; refresh it now and then so the map stays honest.
    const battery = setInterval(async () => {
      const level = await readBattery();
      setDevice((d) => (d && d.battery !== level ? { ...d, battery: level } : d));
    }, 60_000);

    return () => {
      window.removeEventListener("deviceorientation", onOrientation);
      window.removeEventListener("devicemotion", onMotion);
      clearInterval(timer);
      clearInterval(battery);
    };
  }, [sendMotion]);

  useWakeLock();

  const o = last?.orientation;
  const a = o ? attitude(flatOrientationToQuat(o.alpha, o.beta, o.gamma)) : null;
  const streaming = session.connection === "connected" && a !== null;

  if (subMode === "dino") {
    return (
      <main className="relative h-dvh w-screen overflow-hidden bg-[#323e4f]">
        <DinoPhoneView
          sessionCode={code}
          externalSession={{
            selfId: session.selfId,
            selfName: name,
            members: session.members,
            connection: session.connection,
            dinoStates: session.dinoStates,
            pairDistances: session.pairDistances,
            sendDinoState: session.sendDinoState,
            sendDinoEvent: session.sendDinoEvent,
            sendRoomDistance: session.sendRoomDistance,
            subscribeDinoEvents: session.subscribeDinoEvents,
            telemetryRef: dinoTelemetryRef,
            battery: device?.battery ?? null,
            platform: device?.label ?? null,
          }}
          embedded
          activeSubMode="dino"
          onSubModeChange={setSubMode}
          onExit={onLeave}
        />
        {micBanner}
        {linkBanner}
      </main>
    );
  }

  if (subMode === "radar") {
    return (
      <main className="relative h-dvh w-screen overflow-hidden bg-black">
        <LiquidRadarView
          sessionCode={code}
          externalSession={{
            selfId: session.selfId,
            members: session.members,
            connection: session.connection,
            pairDistances: session.pairDistances,
          }}
          embedded
          activeSubMode="radar"
          onSubModeChange={setSubMode}
          onExit={onLeave}
        />
        {micBanner}
        {linkBanner}
      </main>
    );
  }

  return (
    <main className="relative h-dvh overflow-y-auto bg-ink-0 pb-24">
      <div className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col gap-5 p-5">
        <header className="flex items-center justify-between rounded-[12px] border border-line bg-ink-1 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Mark />
            <div className="min-w-0">
              <p className="truncate text-[14px] font-semibold leading-tight">{name}</p>
              <ConnectionLine state={session.connection} streaming={streaming} />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="num rounded-[6px] border border-line bg-ink-2 px-2.5 py-1 text-[13px] font-medium tracking-[0.14em] text-signal">
              {code}
            </span>
            <button
              type="button"
              onClick={onLeave}
              className="h-8 rounded-[6px] border border-line bg-ink-2 px-2.5 text-[11px] text-text-dim hover:text-text"
            >
              Salir
            </button>
          </div>
        </header>

        {problem && !a && (
          <p className="rounded-[10px] border border-connecting/40 bg-ink-1 p-3.5 text-[13px] text-connecting">
            {problem}
          </p>
        )}

        <SpotlightCard className="flex flex-1 flex-col items-center justify-center gap-6 bg-ink-1 p-6">
          {a ? (
            <>
              <AttitudeIndicator attitude={a} color="var(--signal)" size={260} />
              <div className="text-center">
                <span className="num text-[11px] text-text-faint">20 Hz · Orientación en vivo</span>
                <p className="mt-0.5 text-[28px] font-semibold leading-none">{POSE_LABEL[a.pose]}</p>
              </div>
              <dl className="grid w-full grid-cols-3 divide-x divide-line rounded-[10px] border border-line bg-ink-0">
                <Readout label={copy.pitch} value={`${signed(a.pitch)}°`} />
                <Readout label={copy.roll} value={`${signed(a.roll)}°`} />
                <Readout label={copy.heading} value={`${Math.round(a.heading).toString().padStart(3, "0")}°`} />
              </dl>
              {(last?.accel != null || last?.rotationRate != null) && (
                <div className="num flex w-full items-center justify-between rounded-[8px] border border-line bg-ink-0 px-3.5 py-2 text-[11px] text-text-dim">
                  <span>Aceleración: {last?.accel != null ? `${last.accel.toFixed(1)} m/s²` : "—"}</span>
                  <span>Giro: {last?.rotationRate != null ? `${last.rotationRate.toFixed(0)} °/s` : "—"}</span>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3 py-8 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-signal/35 bg-signal/10 text-signal">
                <WavePulseIcon size={22} />
              </div>
              <p className="max-w-[28ch] text-[14px] text-text-dim">{copy.phone.waiting}</p>
            </div>
          )}
        </SpotlightCard>

        <p className="num flex items-center justify-center gap-2 text-[12px] text-text-dim" role="status">
          <span className="state-dot" data-state={roundPhase === "idle" ? "connecting" : "ready"} aria-hidden />
          {roundPhase === "idle" ? copy.phone.roundIdle : copy.phone.roundActive} · {bandLabel(peer.chirp)}
        </p>

        <p className="text-center text-[12px] text-text-faint">
          {device?.label ? `${device.label} · ` : ""}
          {copy.phone.keepOn}
        </p>
      </div>

      {micBanner}
      {linkBanner}

      {/* Matching 3-way capsule switcher to flip between Dino, Proximity Radar, and Horizon */}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-4">
        <div
          role="tablist"
          aria-label="Modo del celular"
          className="pointer-events-auto grid grid-cols-3 rounded-full border border-line-strong bg-ink-1/95 p-1 shadow-[0_12px_40px_rgba(0,0,0,0.65)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={false}
            onClick={() => setSubMode("dino")}
            className="flex min-w-[88px] flex-col items-center justify-center gap-0.5 rounded-full px-3.5 py-2 text-[11px] font-medium text-text-dim transition-all hover:text-text"
          >
            <DinoIcon size={17} />
            Dino
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={false}
            onClick={() => setSubMode("radar")}
            className="flex min-w-[88px] flex-col items-center justify-center gap-0.5 rounded-full px-3.5 py-2 text-[11px] font-medium text-text-dim transition-all hover:text-text"
          >
            <LiquidOrbsIcon size={17} />
            Proximidad
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={true}
            onClick={() => setSubMode("sensor")}
            className="flex min-w-[88px] flex-col items-center justify-center gap-0.5 rounded-full bg-signal px-3.5 py-2 text-[11px] font-semibold text-ink-0"
          >
            <svg width="17" height="17" viewBox="0 0 24 18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
              <rect x="2" y="4" width="20" height="10" rx="5" />
              <circle cx="12" cy="9" r="2.2" fill="currentColor" stroke="none" />
            </svg>
            Horizonte
          </button>
        </div>
      </div>
    </main>
  );
}

function ConnectionLine({ state, streaming }: { state: ConnectionState; streaming: boolean }) {
  const dot = state === "connected" ? (streaming ? "ready" : "connecting") : state === "closed" ? "lost" : state;
  return (
    <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-text-dim" role="status">
      <span className="state-dot" data-state={dot} aria-hidden />
      {copy.phone.connection[state]}
    </p>
  );
}

function Readout({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-3 py-3 text-center">
      <dt className="text-[11px] text-text-dim">{label}</dt>
      <dd className="num mt-1 text-[19px] font-medium">{value}</dd>
    </div>
  );
}

/** Says the phone lost the room and is getting back in; nothing to do but wait. */
function LinkBanner({ state }: { state: ConnectionState }) {
  if (state === "connected" || state === "connecting") return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-4" role="status">
      <p className="flex items-center gap-2 rounded-full border border-connecting/50 bg-ink-1/95 px-3.5 py-2 text-[12px] text-text shadow-[0_12px_36px_rgba(0,0,0,0.6)]">
        <span className="state-dot" data-state="reconnecting" aria-hidden />
        {state === "closed" ? copy.phone.rejoining : copy.phone.reconnecting}
      </p>
    </div>
  );
}

/** What to do about a failed unlock, from the browser's error name inside the SDK's message. */
function micAdvice(reason: string | null): string {
  const r = reason ?? "";
  if (/NotAllowed|Permission|denied/i.test(r)) return copy.phone.micBlocked;
  if (/NotFound|Requested device not found/i.test(r)) return copy.phone.micMissing;
  if (/NotReadable|Could not start|in use/i.test(r)) return copy.phone.micBusy;
  if (/HTTPS|not available/i.test(r)) return copy.phone.insecure;
  return copy.phone.micFailed;
}

/** Grace before warning: right after joining, `peer.ready` is still on its way. */
const MIC_GRACE_MS = 2500;

/**
 * Shown in every phone view while the server does not count this device as ready to measure.
 * The retry calls `unlockAudio` straight from the tap, which is what browsers require.
 */
function MicBanner({ ready }: { ready: boolean }) {
  const [overdue, setOverdue] = useState(false);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  // The browser's own reason (NotAllowedError, NotFoundError, NotReadableError...), to tell
  // a denied permission from a missing or busy microphone.
  const [reason, setReason] = useState<string | null>(null);

  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setOverdue(true), MIC_GRACE_MS);
    return () => clearTimeout(timer);
  }, [ready]);

  if (ready || !overdue) return null;

  const retry = () => {
    setBusy(true);
    setBlocked(false);
    setReason(null);
    peerClient()
      .unlockAudio()
      .catch((e: unknown) => {
        setBlocked(true);
        setReason(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setBusy(false));
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[96px] z-50 flex justify-center px-4" role="alert">
      <div className="pointer-events-auto w-full max-w-[420px] space-y-2.5 rounded-[12px] border border-connecting/50 bg-ink-1/95 p-3.5 shadow-[0_16px_48px_rgba(0,0,0,0.6)]">
        <div className="flex items-start gap-2.5">
          <span className="state-dot mt-1.5" data-state="connecting" aria-hidden />
          <div className="min-w-0 space-y-0.5">
            <p className="text-[13px] font-semibold text-text">{copy.phone.micTitle}</p>
            <p className="text-[12px] text-text-dim">{blocked ? micAdvice(reason) : copy.phone.micBody}</p>
            {reason && <p className="num break-words text-[11px] text-text-faint">{reason}</p>}
          </div>
        </div>
        <button
          type="button"
          onClick={retry}
          disabled={busy}
          className="flex h-10 w-full items-center justify-center rounded-[8px] bg-signal text-[13px] font-semibold text-ink-0 transition-opacity hover:opacity-95 disabled:opacity-50"
        >
          {busy ? copy.phone.micRetrying : copy.phone.micRetry}
        </button>
      </div>
    </div>
  );
}

const bandLabel = (c: BeepBeepSession["chirp"]) =>
  `${(Math.min(c.f0Hz, c.f1Hz) / 1000).toFixed(1)}–${(Math.max(c.f0Hz, c.f1Hz) / 1000).toFixed(1)} kHz`;

const signed = (n: number) => {
  const r = Math.round(n);
  return r > 0 ? `+${r}` : `${r}`;
};

/** Keep the screen on while streaming; a locked phone stops firing sensor events. */
function useWakeLock() {
  useEffect(() => {
    type Sentinel = { release: () => Promise<void> };
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Sentinel> } };
    let sentinel: Sentinel | null = null;
    const acquire = async () => {
      try {
        sentinel = (await nav.wakeLock?.request("screen")) ?? null;
      } catch {
        // not supported or denied; nothing else to do
      }
    };
    const onVisible = () => document.visibilityState === "visible" && acquire();
    acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      sentinel?.release();
    };
  }, []);
}
