"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ConnectionBadge } from "@/components/motion/ConnectionBadge";
import { readBattery, readDeviceInfo, requestMotionPermission } from "@/lib/motion/device";
import { POSE_LABEL, poseOf } from "@/lib/motion/orientation";
import { type DeviceInfo, type MotionSample, SessionCode } from "@/lib/motion/protocol";
import { useMotionSession } from "@/lib/motion/useMotionSession";

/** Sample rate sent to the server. Orientation events fire at ~60 Hz; 20 Hz looks smooth after slerp. */
const SEND_HZ = 20;
const NAME_KEY = "beepbeep.name";
const noopSubscribe = () => () => {};

export default function PhoneView() {
  const params = useSearchParams();
  const [code, setCode] = useState(params.get("code")?.toUpperCase() ?? "");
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
    if (!window.isSecureContext) {
      setProblem("Los sensores solo funcionan con HTTPS. Abrí esta página por el túnel https (ver README).");
    }
    // Must run inside the tap handler: iOS only shows the prompt from a user gesture.
    const permission = await requestMotionPermission();
    if (permission === "denied") setProblem("Sin permiso para el giroscopio. Revisá los permisos del navegador.");
    if (permission === "unsupported") setProblem("Este navegador no expone el giroscopio.");
    localStorage.setItem(NAME_KEY, name);
    setDevice(await readDeviceInfo(permission === "granted"));
    setStarted(true);
  }

  if (!started) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-4 p-6">
        <h1 className="text-2xl font-bold">Unirme como celular</h1>
        <label className="flex flex-col gap-1 text-sm">
          Código de sesión
          <input
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-3 font-mono text-2xl uppercase tracking-widest"
            value={code}
            maxLength={6}
            autoCapitalize="characters"
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="K7PX2M"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Nombre
          <input
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-3"
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            placeholder="Celu de Bauti"
          />
        </label>
        <button
          type="button"
          disabled={!validCode || !name.trim()}
          onClick={start}
          className="rounded-xl bg-emerald-500 px-4 py-4 text-lg font-semibold text-black disabled:opacity-40"
        >
          Empezar
        </button>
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

    // Battery changes slowly; refresh it now and then so the monitor stays honest.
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
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col gap-4 p-6">
      <div className="flex items-center justify-between">
        <ConnectionBadge state={session.connection} />
        <span className="font-mono text-lg tracking-widest text-slate-400">{code}</span>
      </div>
      <h1 className="text-3xl font-bold">{name}</h1>
      {problem && !o && <p className="rounded-lg bg-amber-900/60 p-3 text-sm text-amber-100">{problem}</p>}
      {o ? (
        <>
          <p className="text-5xl font-bold">{POSE_LABEL[poseOf(o.alpha, o.beta, o.gamma)]}</p>
          <dl className="grid grid-cols-3 gap-2 text-center font-mono">
            {(["alpha", "beta", "gamma"] as const).map((k) => (
              <div key={k} className="rounded-lg bg-slate-900 p-3">
                <dt className="text-xs text-slate-500">{k}</dt>
                <dd className="text-xl">{o[k].toFixed(0)}°</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-slate-400">Girá, inclinalo o dalo vuelta: el monitor lo muestra en 3D.</p>
        </>
      ) : (
        <p className="text-slate-400">Esperando datos del giroscopio… mové el celular.</p>
      )}
      <p className="mt-auto text-xs text-slate-600">
        {device?.label} · id {session.selfId}. Dejá la pantalla prendida: si se bloquea, deja de transmitir.
      </p>
    </main>
  );
}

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
