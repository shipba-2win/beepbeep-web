"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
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
import { readBattery, readDeviceInfo, requestMotionPermission } from "@/lib/motion/device";
import { attitude, flatOrientationToQuat, POSE_LABEL } from "@/lib/motion/orientation";
import { type DeviceInfo, type MotionSample, SessionCode } from "@/lib/motion/protocol";
import { type ConnectionState, useMotionSession } from "@/lib/motion/useMotionSession";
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
  const [started, setStarted] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const validCode = SessionCode.safeParse(code).success;
  const suggestedCode = !code && lastSession && lastSession !== "DEMO42" ? lastSession : null;

  async function start() {
    setProblem(null);
    if (!window.isSecureContext) setProblem(copy.phone.insecure);
    // Must run inside the tap handler: iOS only shows the prompt from a user gesture.
    const permission = await requestMotionPermission();
    if (permission === "denied") setProblem(copy.phone.denied);
    if (permission === "unsupported") setProblem(copy.phone.unsupported);
    localStorage.setItem(NAME_KEY, name);
    rememberSession(code);
    setDevice(await readDeviceInfo(permission === "granted"));
    setStarted(true);
  }

  if (!started) {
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
              if (validCode && name.trim()) start();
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
                disabled={!validCode || !name.trim()}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-[7.5px] bg-signal text-[14px] font-semibold text-ink-0 transition-opacity duration-150 hover:opacity-95 disabled:opacity-35"
              >
                <WavePulseIcon size={16} />
                {copy.phone.start}
              </button>
            </StarBorder>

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
      code={code}
      name={name.trim()}
      device={device}
      problem={problem}
      onLeave={() => setStarted(false)}
    />
  );
}

function Streaming({
  code,
  name,
  device: initialDevice,
  problem,
  onLeave,
}: {
  code: string;
  name: string;
  device: DeviceInfo | null;
  problem: string | null;
  onLeave: () => void;
}) {
  const [device, setDevice] = useState(initialDevice);
  const [subMode, setSubMode] = useState<"dino" | "radar" | "sensor">("dino");
  const session = useMotionSession({ code, name, role: "peer", device });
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
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.acceleration;
      const r = e.rotationRate;
      motion.current = {
        accel: a && a.x != null ? Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0) : null,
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
          }}
          embedded
          activeSubMode="radar"
          onSubModeChange={setSubMode}
          onExit={onLeave}
        />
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

        <p className="text-center text-[12px] text-text-faint">
          {device?.label ? `${device.label} · ` : ""}
          {copy.phone.keepOn}
        </p>
      </div>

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
