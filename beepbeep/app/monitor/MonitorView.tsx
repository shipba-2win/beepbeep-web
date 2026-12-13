"use client";

import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ConnectionBadge } from "@/components/motion/ConnectionBadge";
import { colorFor, STALE_MS } from "@/components/motion/PhoneScene";
import { POSE_LABEL, poseOf } from "@/lib/motion/orientation";
import { type Member, type PeerId, randomSessionCode, SessionCode } from "@/lib/motion/protocol";
import { type LiveSample, useMotionSession } from "@/lib/motion/useMotionSession";

const PhoneScene = dynamic(() => import("@/components/motion/PhoneScene"), { ssr: false });

export default function MonitorView() {
  const params = useSearchParams();
  const router = useRouter();
  const rawCode = params.get("code")?.toUpperCase() ?? "";
  const code = SessionCode.safeParse(rawCode).success ? rawCode : null;
  const mock = Number(params.get("mock") ?? 0) || 0;

  // A monitor without a code starts a new Session.
  useEffect(() => {
    if (code) return;
    const next = new URLSearchParams(params);
    next.set("code", randomSessionCode());
    router.replace(`/monitor?${next}`);
  }, [code, params, router]);

  if (!code) return null;
  return <Monitor code={code} mock={mock} />;
}

function Monitor({ code, mock }: { code: string; mock: number }) {
  const session = useMotionSession({
    code,
    name: "Monitor",
    role: "observer",
    device: null,
    mock,
  });
  const [tiltOnly, setTiltOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<PeerId | null>(null);
  const origin = useSyncExternalStore(noopSubscribe, () => window.location.origin, () => "");
  const joinUrl = origin ? `${origin}/phone?code=${code}` : "";
  const now = useTicker(250);

  // Observers (this monitor, other monitors) aren't drawn as phones.
  const peers = useMemo(() => session.members.filter((m) => m.role === "peer"), [session.members]);
  const observers = session.members.filter((m) => m.role === "observer" && m.status === "connected").length;

  return (
    <div className="flex h-dvh w-full flex-col bg-[#0b0d12] text-slate-100 lg:flex-row">
      <div className="relative min-h-[55vh] flex-1">
        <PhoneScene
          peers={peers}
          samples={session.samples}
          tiltOnly={tiltOnly}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
        {peers.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <p className="rounded-lg bg-slate-900/80 px-4 py-3 text-sm text-slate-300">
              Esperando celulares… escaneá el QR o entrá a <b>/phone</b> con el código <b>{code}</b>
            </p>
          </div>
        )}
        <div className="absolute left-3 top-3 flex flex-wrap items-center gap-2">
          <ConnectionBadge state={session.connection} />
          {mock > 0 && (
            <span className="rounded-full bg-fuchsia-900/70 px-3 py-1 text-xs text-fuchsia-200">
              Simulado · {mock} celulares
            </span>
          )}
          <label className="flex cursor-pointer items-center gap-2 rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-200">
            <input type="checkbox" checked={tiltOnly} onChange={(e) => setTiltOnly(e.target.checked)} />
            Ignorar brújula
          </label>
        </div>
      </div>

      <aside className="flex w-full shrink-0 flex-col gap-4 overflow-y-auto border-t border-slate-800 p-4 lg:w-96 lg:border-l lg:border-t-0">
        <section className="flex items-center gap-4">
          {joinUrl && (
            <a href={joinUrl} target="_blank" rel="noreferrer" className="rounded-lg bg-white p-2">
              <QRCodeSVG value={joinUrl} size={104} />
            </a>
          )}
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-slate-400">Sesión</p>
            <p className="font-mono text-3xl font-bold tracking-widest">{code}</p>
            <p className="mt-1 text-xs text-slate-400">
              {peers.length} celular{peers.length === 1 ? "" : "es"} · {observers} monitor
              {observers === 1 ? "" : "es"}
            </p>
          </div>
        </section>

        <ul className="flex flex-col gap-2">
          {peers.map((p, i) => (
            <PeerCard
              key={p.id}
              peer={p}
              color={colorFor(i)}
              live={session.samples.current.get(p.id)}
              now={now}
              selected={p.id === selectedId}
              onSelect={() => setSelectedId(p.id === selectedId ? null : p.id)}
            />
          ))}
        </ul>
      </aside>
    </div>
  );
}

function PeerCard({
  peer,
  color,
  live,
  now,
  selected,
  onSelect,
}: {
  peer: Member;
  color: string;
  live: LiveSample | undefined;
  now: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const age = live ? now - live.receivedAt : Infinity;
  const streaming = peer.status === "connected" && age < STALE_MS;
  const status =
    peer.status === "disconnected"
      ? { text: "Desconectado (esperando que vuelva)", cls: "text-orange-400" }
      : streaming
        ? { text: `Transmitiendo · ${live?.hz.toFixed(0)} Hz`, cls: "text-emerald-400" }
        : { text: live ? "Sin datos (¿pantalla bloqueada?)" : "Conectado, sin sensores todavía", cls: "text-amber-400" };
  const o = live?.sample.orientation;

  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        className={`w-full rounded-xl border bg-slate-900 p-3 text-left transition ${
          selected ? "border-slate-400" : "border-slate-800 hover:border-slate-600"
        }`}
        style={{ borderLeft: `4px solid ${color}` }}
      >
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate font-semibold">{peer.name}</span>
          {peer.device?.battery != null && (
            <span className="text-xs text-slate-400">🔋 {Math.round(peer.device.battery * 100)}%</span>
          )}
        </div>
        <p className={`text-xs ${status.cls}`}>{status.text}</p>
        <p className="truncate text-xs text-slate-500">{peer.device?.label ?? "Dispositivo desconocido"}</p>
        {o && (
          <div className="mt-2 grid grid-cols-4 gap-1 text-center font-mono text-[11px]">
            <Stat k="pose" v={POSE_LABEL[poseOf(o.alpha, o.beta, o.gamma)]} wide />
            <Stat k="α" v={`${o.alpha.toFixed(0)}°`} />
            <Stat k="β" v={`${o.beta.toFixed(0)}°`} />
            <Stat k="γ" v={`${o.gamma.toFixed(0)}°`} />
            <Stat k="accel" v={live?.sample.accel != null ? `${live.sample.accel.toFixed(1)}` : "–"} />
            <Stat k="giro °/s" v={live?.sample.rotationRate != null ? `${live.sample.rotationRate.toFixed(0)}` : "–"} />
            <Stat k="pantalla" v={`${o.screenAngle}°`} />
          </div>
        )}
        {selected && peer.device && (
          <p className="mt-2 break-all text-[10px] text-slate-500">
            {peer.id} · {peer.device.screen.w}×{peer.device.screen.h}@{peer.device.screen.dpr}x ·{" "}
            {peer.device.userAgent}
          </p>
        )}
      </button>
    </li>
  );
}

function Stat({ k, v, wide }: { k: string; v: string; wide?: boolean }) {
  return (
    <div className={`rounded bg-slate-800/70 px-1 py-1 ${wide ? "col-span-1" : ""}`}>
      <div className="text-[9px] uppercase text-slate-500">{k}</div>
      <div className="truncate text-slate-200">{v}</div>
    </div>
  );
}

const noopSubscribe = () => () => {};

/** Re-render every `ms` so the side panel shows fresh numbers from the samples ref. */
function useTicker(ms: number) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setNow(performance.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
