"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AttitudeIndicator } from "@/components/ui/AttitudeIndicator";
import { Mark } from "@/components/ui/Mark";
import { copy } from "@/lib/copy";
import { readBattery, readDeviceInfo, requestMotionPermission } from "@/lib/motion/device";
import { attitude, flatOrientationToQuat, POSE_LABEL } from "@/lib/motion/orientation";
import { type DeviceInfo, type MotionSample, SessionCode } from "@/lib/motion/protocol";
import { type ConnectionState, useMotionSession } from "@/lib/motion/useMotionSession";

/** Sample rate sent to the server. Orientation events fire at ~60 Hz; 20 Hz looks smooth after damping. */
const SEND_HZ = 20;
const NAME_KEY = "beepbeep.name";
const noopSubscribe = () => () => {};
const sanitize = (v: string) => v.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "").slice(0, 6);

const input =
  "h-11 w-full rounded-[6px] border border-line bg-ink-2 px-3 text-[16px] placeholder:text-text-faint";

export default function PhoneView() {
  const params = useSearchParams();
  const [code, setCode] = useState(sanitize(params.get("code") ?? ""));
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

  async function start() {
    setProblem(null);
    if (!window.isSecureContext) setProblem(copy.phone.insecure);
    // Must run inside the tap handler: iOS only shows the prompt from a user gesture.
    const permission = await requestMotionPermission();
    if (permission === "denied") setProblem(copy.phone.denied);
    if (permission === "unsupported") setProblem(copy.phone.unsupported);
    localStorage.setItem(NAME_KEY, name);
    setDevice(await readDeviceInfo(permission === "granted"));
    setStarted(true);
  }

  if (!started) {
    return (
      <main className="flex h-dvh items-center justify-center overflow-y-auto p-6">
        <form
          className="w-full max-w-[380px] space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (validCode && name.trim()) start();
          }}
        >
          <Link href="/" className="flex items-center gap-2 text-[14px] font-medium">
            <Mark />
            {copy.appName}
          </Link>
          <h1 className="text-[20px] font-medium">{copy.phone.title}</h1>
          <label className="block space-y-2">
            <span className="text-[12px] text-text-dim">{copy.session}</span>
            <input
              className={`${input} num tracking-[0.24em]`}
              value={code}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setCode(sanitize(e.target.value))}
              placeholder="K7PX2M"
            />
          </label>
          <label className="block space-y-2">
            <span className="text-[12px] text-text-dim">{copy.phone.name}</span>
            <input
              className={input}
              value={name}
              maxLength={40}
              onChange={(e) => setName(e.target.value)}
              placeholder={copy.phone.namePlaceholder}
            />
          </label>
          <button
            type="submit"
            disabled={!validCode || !name.trim()}
            className="h-12 w-full rounded-[6px] bg-signal text-[14px] font-medium text-ink-0 transition-opacity duration-150 hover:opacity-90 disabled:opacity-40"
          >
            {copy.phone.start}
          </button>
        </form>
      </main>
    );
  }

  return <Streaming code={code} name={name.trim()} device={device} problem={problem} />;
}

function Streaming({
  code,
  name,
  device: initialDevice,
  problem,
}: {
  code: string;
  name: string;
  device: DeviceInfo | null;
  problem: string | null;
}) {
  const [device, setDevice] = useState(initialDevice);
  const session = useMotionSession({ code, name, role: "peer", device });
  const [last, setLast] = useState<MotionSample | null>(null);
  const latest = useRef<{ alpha: number; beta: number; gamma: number } | null>(null);
  const motion = useRef<{ accel: number | null; rotationRate: number | null }>({ accel: null, rotationRate: null });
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

  return (
    <main className="h-dvh overflow-y-auto">
    <div className="mx-auto flex min-h-dvh w-full max-w-[420px] flex-col gap-6 p-5">
      <header className="flex h-11 items-center justify-between">
        <span className="flex items-center gap-2 text-[14px] font-medium">
          <Mark />
          {name}
        </span>
        <span className="num text-[14px] tracking-[0.14em] text-text-dim">{code}</span>
      </header>

      <ConnectionLine state={session.connection} streaming={streaming} />

      {problem && !a && <p className="rounded-[6px] border border-line bg-ink-1 p-3 text-[13px] text-connecting">{problem}</p>}

      <div className="flex flex-1 flex-col items-center justify-center gap-6">
        {a ? (
          <>
            <AttitudeIndicator attitude={a} color="var(--signal)" size={280} />
            <p className="text-[28px] font-medium leading-none">{POSE_LABEL[a.pose]}</p>
            <dl className="grid w-full grid-cols-3 divide-x divide-line rounded-[10px] border border-line bg-ink-1">
              <Readout label={copy.pitch} value={`${signed(a.pitch)}°`} />
              <Readout label={copy.roll} value={`${signed(a.roll)}°`} />
              <Readout label={copy.heading} value={`${Math.round(a.heading).toString().padStart(3, "0")}°`} />
            </dl>
          </>
        ) : (
          <p className="text-center text-text-dim">{copy.phone.waiting}</p>
        )}
      </div>

      <p className="text-center text-[12px] text-text-faint">
        {device?.label ? `${device.label} · ` : ""}
        {copy.phone.keepOn}
      </p>
    </div>
    </main>
  );
}

function ConnectionLine({ state, streaming }: { state: ConnectionState; streaming: boolean }) {
  const dot = state === "connected" ? (streaming ? "ready" : "connecting") : state === "closed" ? "lost" : state;
  return (
    <p className="flex items-center gap-2 text-[13px] text-text-dim" role="status">
      <span className="state-dot" data-state={dot} aria-hidden />
      {copy.phone.connection[state]}
    </p>
  );
}

function Readout({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-3 py-3 text-center">
      <dt className="text-[12px] text-text-dim">{label}</dt>
      <dd className="num mt-1 text-[20px]">{value}</dd>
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
