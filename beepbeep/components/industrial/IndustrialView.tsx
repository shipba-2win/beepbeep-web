"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  FactoryIcon,
  PlusIcon,
  QrIcon,
  ShieldAlertIcon,
  VolumeIcon,
  VolumeMutedIcon,
} from "@/components/bits/Icons";
import { Hud } from "@/components/ui/Hud";
import { InvitePanel } from "@/components/ui/InvitePanel";
import { Mark } from "@/components/ui/Mark";
import { ViewSwitcher } from "@/components/ui/ViewSwitcher";
import { copy } from "@/lib/copy";
import { identityColor } from "@/lib/identity";
import { randomSessionCode, SessionCode } from "@/lib/motion/protocol";
import { rememberSession, useLastSession } from "@/lib/sessionMemory";
import { useMap } from "@/lib/store";
import { useRelaySource } from "@/lib/useRelaySource";
import { industrialAudio } from "./industrialAudio";
import { IndustrialLabels } from "./IndustrialLabels";
import { MACHINE_ANCHOR_ID, type DemoScenario } from "./industrialSimulator";
import { machineTelemetry } from "./machineTelemetry";
import {
  DEFAULT_THRESHOLDS,
  evaluateSafety,
  type OperatorZone,
  type SafetyMode,
  type SafetyThresholds,
} from "./safetyEngine";
import { useIndustrialSimulator } from "./useIndustrialSimulator";

const IndustrialScene = dynamic(() => import("./IndustrialScene").then((m) => m.IndustrialScene), {
  ssr: false,
});

let webglSupport: boolean | undefined;
const noSubscribe = () => () => {};
function hasWebgl() {
  if (webglSupport === undefined) {
    const c = document.createElement("canvas");
    webglSupport = Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  }
  return webglSupport;
}

interface SafetyEventEntry {
  id: number;
  time: string;
  mode: SafetyMode;
  text: string;
}

const MODE_STYLE: Record<
  SafetyMode,
  {
    dotState: "ready" | "reconnecting" | "lost";
    textClass: string;
    borderClass: string;
    bgClass: string;
  }
> = {
  normal: {
    dotState: "ready",
    textClass: "text-signal",
    borderClass: "border-signal/45",
    bgClass: "bg-ink-1/95",
  },
  caution: {
    dotState: "reconnecting",
    textClass: "text-connecting",
    borderClass: "border-connecting/65",
    bgClass: "bg-ink-1/95",
  },
  failsafe: {
    dotState: "reconnecting",
    textClass: "text-connecting",
    borderClass: "border-connecting/65",
    bgClass: "bg-ink-1/95",
  },
  estop: {
    dotState: "lost",
    textClass: "text-lost",
    borderClass: "border-lost/80",
    bgClass: "bg-ink-1/95",
  },
};

export function IndustrialView() {
  const params = useSearchParams();
  const lastSession = useLastSession();
  const urlCode = (params.get("code") ?? "").toUpperCase();
  const urlValidLive = SessionCode.safeParse(urlCode).success && urlCode !== "DEMO42";

  const [sourceMode, setSourceMode] = useState<"demo" | "live">("demo");
  const [liveCode, setLiveCode] = useState<string>(() => {
    if (urlValidLive) return urlCode;
    if (lastSession && lastSession !== "DEMO42" && SessionCode.safeParse(lastSession).success) {
      return lastSession;
    }
    return randomSessionCode();
  });

  const isDemo = sourceMode === "demo";
  const sim = useIndustrialSimulator(isDemo);
  const relay = useRelaySource(!isDemo ? liveCode : null);
  const source = sim ?? relay;

  const snapshot = useMap((s) => s.snapshot);
  const positions = useMap((s) => s.positions);
  const stale = useMap((s) => s.stale);
  const selectedId = useMap((s) => s.selectedId);
  const select = useMap((s) => s.select);

  const [thresholds, setThresholds] = useState<SafetyThresholds>(DEFAULT_THRESHOLDS);
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [audioOn, setAudioOn] = useState(false);
  const [events, setEvents] = useState<SafetyEventEntry[]>([]);
  const eventCounterRef = useRef(0);
  const prevModeRef = useRef<SafetyMode | null>(null);

  const scenario = useSyncExternalStore(
    (notify) => sim?.subscribeScenario(notify) ?? (() => {}),
    () => sim?.scenario ?? "manual",
    () => "patrol" as DemoScenario,
  );

  const webgl = useSyncExternalStore(noSubscribe, hasWebgl, () => null);

  useEffect(() => {
    if (!isDemo && SessionCode.safeParse(liveCode).success) {
      rememberSession(liveCode);
    }
  }, [isDemo, liveCode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.key === "Escape") useMap.getState().select(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const machineAnchorId = useMemo(() => {
    if (isDemo) return MACHINE_ANCHOR_ID;
    const host = snapshot.devices.find((d) => d.isHost);
    return host?.id ?? null;
  }, [isDemo, snapshot.devices]);

  const anchorOffset = useMemo(() => {
    if (!machineAnchorId) return { x: 0, z: 0 };
    return positions.get(machineAnchorId) ?? { x: 0, z: 0 };
  }, [machineAnchorId, positions]);

  const safety = useMemo(
    () =>
      evaluateSafety({
        devices: snapshot.devices,
        positions,
        distances: snapshot.distances,
        stale,
        machineAnchorId,
        machinePos: anchorOffset,
        thresholds,
      }),
    [snapshot.devices, snapshot.distances, positions, stale, machineAnchorId, anchorOffset, thresholds],
  );

  const operatorZonesKey = safety.operators.map((op) => `${op.id}:${op.zone}`).join("|");
  const zoneById = useMemo(() => {
    const map = new Map<string, OperatorZone>();
    for (const part of operatorZonesKey.split("|")) {
      if (!part) continue;
      const [id, zone] = part.split(":");
      map.set(id, zone as OperatorZone);
    }
    return map;
  }, [operatorZonesKey]);

  // Record safety transitions in the event log & play optional industrial alert audio
  useEffect(() => {
    if (prevModeRef.current === safety.mode) return;
    const isInitial = prevModeRef.current === null;
    prevModeRef.current = safety.mode;

    if (!isInitial) {
      industrialAudio.playTransition(safety.mode);
    }

    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const ss = String(now.getSeconds()).padStart(2, "0");
    const entry: SafetyEventEntry = {
      id: ++eventCounterRef.current,
      time: `${hh}:${mm}:${ss}`,
      mode: safety.mode,
      text: `${copy.industrial.modes[safety.mode]} · ${safety.reason}`,
    };
    setEvents((prev) => [entry, ...prev].slice(0, 5));
  }, [safety.mode, safety.reason]);

  const toggleAudio = () => {
    const next = !audioOn;
    setAudioOn(next);
    industrialAudio.setEnabled(next);
    if (next) industrialAudio.playTransition(safety.mode);
  };

  const switchToLive = () => {
    if (!SessionCode.safeParse(liveCode).success) {
      setLiveCode(randomSessionCode());
    }
    setSourceMode("live");
    setInviteOpen(true);
  };

  const style = MODE_STYLE[safety.mode];
  const toolLabel = safety.brakeEngaged
    ? copy.industrial.toolState.locked
    : safety.toolActive
      ? copy.industrial.toolState.active
      : copy.industrial.toolState.standby;

  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-ink-0">
      {/* Full-viewport 3D Industrial Factory Floor */}
      <div className="absolute inset-0">
        {webgl === null ? null : webgl === false ? (
          <p className="flex h-full items-center justify-center text-text-dim">{copy.noWebgl}</p>
        ) : (
          <IndustrialScene
            source={source}
            sim={sim}
            machineAnchorId={machineAnchorId}
            safetyMode={safety.mode}
            targetSpeedRatio={safety.targetSpeedRatio}
            targetRpm={safety.targetRpm}
            toolActive={safety.toolActive}
            zoneById={zoneById}
            thresholds={thresholds}
          />
        )}
      </div>

      {/* Projected 3D Labels (Machine status, perimeter rings, operator tags, rulers) */}
      {webgl && (
        <IndustrialLabels
          safety={safety}
          thresholds={thresholds}
          machineAnchorId={machineAnchorId}
          anchorOffset={anchorOffset}
        />
      )}

      {/* Floating Instrument Overlay */}
      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 pb-20 sm:p-4 sm:pb-20">
        <div className="flex flex-wrap items-start justify-between gap-3">
          {/* Left column: Top command bar + ViewSwitcher + Invite drawer */}
          <div className="flex max-w-full flex-col items-start gap-2">
            <header className="pointer-events-auto flex max-w-full flex-wrap items-center gap-2 rounded-[12px] border border-line-strong bg-ink-1/95 p-1.5 pl-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.55)]">
              <Link href="/" className="flex items-center gap-2 text-[14px] font-semibold">
                <Mark />
                <span className="hidden sm:inline">{copy.appName}</span>
              </Link>

              <span className="h-5 w-px bg-line" aria-hidden />

              <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-line bg-ink-2 px-2.5 py-1 text-[12px] font-medium text-text">
                <FactoryIcon size={14} className="text-signal" />
                {copy.industrial.title}
              </span>

              {/* Source Switcher: Demo Planta vs Sesión en Vivo */}
              <div
                role="radiogroup"
                aria-label="Origen de datos"
                className="flex items-center rounded-[7px] border border-line bg-ink-0 p-0.5 text-[12px]"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={isDemo}
                  onClick={() => {
                    setSourceMode("demo");
                    setInviteOpen(false);
                  }}
                  className={`h-7 rounded-[5px] px-2.5 transition-colors ${
                    isDemo ? "bg-ink-2 font-medium text-signal" : "text-text-dim hover:text-text"
                  }`}
                >
                  Simulador
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={!isDemo}
                  onClick={switchToLive}
                  className={`h-7 rounded-[5px] px-2.5 transition-colors ${
                    !isDemo ? "bg-ink-2 font-medium text-signal" : "text-text-dim hover:text-text"
                  }`}
                >
                  En vivo
                </button>
              </div>

              {!isDemo && (
                <button
                  type="button"
                  onClick={() => setInviteOpen((v) => !v)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[7px] bg-signal px-2.5 text-[12px] font-semibold text-ink-0 transition-opacity hover:opacity-90"
                >
                  <QrIcon size={13} />
                  <span className="num tracking-[0.1em]">{liveCode}</span>
                </button>
              )}

              <button
                type="button"
                onClick={toggleAudio}
                aria-pressed={audioOn}
                title={audioOn ? "Silenciar alertas de planta" : "Activar alertas sonoras de seguridad"}
                className={`inline-flex h-8 items-center gap-1.5 rounded-[7px] border px-2.5 text-[12px] transition-colors ${
                  audioOn
                    ? "border-signal/60 bg-signal/15 text-signal"
                    : "border-line bg-ink-2 text-text-dim hover:border-line-strong hover:text-text"
                }`}
              >
                {audioOn ? <VolumeIcon size={14} /> : <VolumeMutedIcon size={14} />}
                <span className="hidden lg:inline">{audioOn ? "Audio" : "Silencio"}</span>
              </button>
            </header>

            <div className="hidden md:block">
              <ViewSwitcher />
            </div>

            {!isDemo && inviteOpen && (
              <InvitePanel code={liveCode} onClose={() => setInviteOpen(false)} />
            )}
          </div>

          {/* Center-top: High-legibility Industrial Safety Andon Strip */}
          <div
            role="status"
            aria-live="polite"
            className={`pointer-events-auto hidden items-center gap-3 rounded-[10px] border px-3.5 py-2 shadow-[0_14px_40px_rgba(0,0,0,0.6)] xl:flex ${style.bgClass} ${style.borderClass}`}
          >
            <span className="state-dot" data-state={style.dotState} aria-hidden />
            <div className="leading-tight">
              <p className={`text-[13px] font-semibold ${style.textClass}`}>
                {copy.industrial.modes[safety.mode]}
              </p>
              <p className="text-[11px] text-text-dim">{safety.reason}</p>
            </div>
            <span className="h-6 w-px bg-line" aria-hidden />
            <LiveTelemetryPair textClass={style.textClass} />
          </div>

          {/* Right column: Industrial Cell Safety Control Panel */}
          <div className="flex flex-col items-end gap-2">
            {panelCollapsed ? (
              <button
                type="button"
                onClick={() => setPanelCollapsed(false)}
                className={`pointer-events-auto inline-flex h-9 items-center gap-2 rounded-[9px] border bg-ink-1/95 px-3 text-[12px] font-medium text-text shadow-lg transition-colors hover:border-signal/60 ${style.borderClass}`}
              >
                <span className="state-dot" data-state={style.dotState} aria-hidden />
                <span>{copy.industrial.cellName}</span>
                <LiveSpeedSpan className={`num ${style.textClass}`} />
              </button>
            ) : (
              <section
                aria-label="Control de seguridad industrial"
                className="pointer-events-auto flex max-h-[calc(100dvh-9.5rem)] w-[356px] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-[12px] border border-line-strong bg-ink-1/95 shadow-[0_16px_48px_rgba(0,0,0,0.6)]"
              >
                {/* Panel header */}
                <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-line px-4">
                  <div className="flex items-center gap-2">
                    <ShieldAlertIcon size={15} className={style.textClass} />
                    <h2 className="text-[14px] font-semibold">{copy.industrial.cellName}</h2>
                    <LiveSpeedSpan className={`num rounded-[5px] border px-1.5 py-0.5 text-[11px] ${style.borderClass} ${style.textClass}`} />
                  </div>
                  <button
                    type="button"
                    onClick={() => setPanelCollapsed(true)}
                    className="h-7 rounded-[6px] border border-line bg-ink-2 px-2 text-[11px] text-text-dim transition-colors hover:border-line-strong hover:text-text"
                  >
                    Ocultar
                  </button>
                </header>

                <div className="overflow-y-auto">
                  {/* Live Safety Banner inside panel (always visible on smaller screens too) */}
                  <div className="border-b border-line px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        <span className="state-dot" data-state={style.dotState} aria-hidden />
                        <span className={`text-[13px] font-semibold ${style.textClass}`}>
                          {copy.industrial.modes[safety.mode]}
                        </span>
                      </span>
                      <span className="num text-[11px] text-text-dim">
                        {safety.operators.length} {safety.operators.length === 1 ? "operador" : "operadores"}
                      </span>
                    </div>
                    <p className="mt-1 text-[12px] text-text-dim">{safety.reason}</p>

                    {/* 4-column machine telemetry strip */}
                    <dl className="mt-3 grid grid-cols-4 gap-1.5 border-t border-line pt-2.5 text-[11px]">
                      <div className="rounded-[6px] bg-ink-2 px-2 py-1.5">
                        <dt className="text-text-faint">{copy.industrial.metrics.speed}</dt>
                        <dd className={`num mt-0.5 font-semibold ${style.textClass}`}>
                          <LiveSpeedSpan />
                        </dd>
                      </div>
                      <div className="rounded-[6px] bg-ink-2 px-2 py-1.5">
                        <dt className="text-text-faint">{copy.industrial.metrics.spindle}</dt>
                        <dd className="num mt-0.5 font-medium text-text">
                          <LiveRpmSpan />
                        </dd>
                      </div>
                      <div className="rounded-[6px] bg-ink-2 px-2 py-1.5">
                        <dt className="text-text-faint">Láser</dt>
                        <dd className={`mt-0.5 font-medium ${safety.toolActive ? "text-signal" : safety.brakeEngaged ? "text-lost" : "text-connecting"}`}>
                          {toolLabel}
                        </dd>
                      </div>
                      <div className="rounded-[6px] bg-ink-2 px-2 py-1.5">
                        <dt className="text-text-faint">{copy.industrial.metrics.brake}</dt>
                        <dd className={`mt-0.5 font-medium ${safety.brakeEngaged ? "text-lost" : "text-text-dim"}`}>
                          {safety.brakeEngaged
                            ? copy.industrial.brakeState.engaged
                            : copy.industrial.brakeState.free}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {/* Interactive Demo Scenarios */}
                  {sim && (
                    <div className="space-y-2 border-b border-line px-4 py-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[12px] text-text-dim">Escenarios rápidos</span>
                        <button
                          type="button"
                          onClick={() => setShowConfig((v) => !v)}
                          className="text-[11px] text-text-dim underline underline-offset-4 hover:text-text"
                        >
                          {showConfig ? "Ocultar umbrales" : "Umbrales"}
                        </button>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(["patrol", "normal", "caution", "estop"] as const).map((sc) => {
                          const active = scenario === sc;
                          const accent =
                            sc === "estop"
                              ? active
                                ? "border-lost bg-lost/15 text-lost"
                                : "border-line bg-ink-2 text-text-dim hover:border-lost/60 hover:text-text"
                              : sc === "caution"
                                ? active
                                  ? "border-connecting bg-connecting/15 text-connecting"
                                  : "border-line bg-ink-2 text-text-dim hover:border-connecting/60 hover:text-text"
                                : active
                                  ? "border-signal bg-signal/15 text-signal"
                                  : "border-line bg-ink-2 text-text-dim hover:border-line-strong hover:text-text";
                          return (
                            <button
                              key={sc}
                              type="button"
                              onClick={() => sim.setScenario(sc)}
                              className={`h-8 rounded-[6px] border px-1.5 text-[11px] font-medium transition-colors ${accent}`}
                            >
                              {copy.industrial.scenarios[sc]}
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[11px] text-text-faint">{copy.industrial.dragHint}</p>

                      {showConfig && (
                        <div className="space-y-2.5 border-t border-line pt-2.5 text-[11px]">
                          <label className="grid grid-cols-[100px_1fr_44px] items-center gap-2">
                            <span className="text-lost">Zona parada</span>
                            <input
                              type="range"
                              min={22}
                              max={Math.min(54, thresholds.cautionRadiusCm - 12)}
                              value={thresholds.stopRadiusCm}
                              className="accent-lost"
                              onChange={(e) =>
                                setThresholds((prev) => ({ ...prev, stopRadiusCm: Number(e.target.value) }))
                              }
                            />
                            <span className="num text-right text-text">{thresholds.stopRadiusCm} cm</span>
                          </label>
                          <label className="grid grid-cols-[100px_1fr_44px] items-center gap-2">
                            <span className="text-connecting">Zona precaución</span>
                            <input
                              type="range"
                              min={Math.max(48, thresholds.stopRadiusCm + 14)}
                              max={110}
                              value={thresholds.cautionRadiusCm}
                              className="accent-connecting"
                              onChange={(e) =>
                                setThresholds((prev) => ({
                                  ...prev,
                                  cautionRadiusCm: Number(e.target.value),
                                }))
                              }
                            />
                            <span className="num text-right text-text">{thresholds.cautionRadiusCm} cm</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => sim.addOperator()}
                            className="inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-line bg-ink-2 px-2.5 text-[11px] text-text transition-colors hover:border-signal/60 hover:text-signal"
                          >
                            <PlusIcon size={12} />
                            Sumar operador
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Operators Proximity List */}
                  <div className="border-b border-line">
                    <div className="flex items-center justify-between px-4 py-2 text-[12px] text-text-dim">
                      <span>Operadores en planta</span>
                      <span className="num text-[11px] text-text-faint">distancia a celda</span>
                    </div>

                    {safety.operators.length === 0 ? (
                      <p className="px-4 pb-4 text-[12px] text-text-faint">
                        {isDemo
                          ? "Agregá un operador para probar los perímetros."
                          : "Escaneá el QR desde un celular para sumarlo como operador."}
                      </p>
                    ) : (
                      <ul className="divide-y divide-line">
                        {safety.operators.map((op) => {
                          const dev = snapshot.devices.find((d) => d.id === op.id);
                          const color = dev ? identityColor(dev, snapshot.devices) : "#38bdf8";
                          const isSelected = selectedId === op.id;
                          const maxScaleCm = 120;
                          const pct =
                            op.distCm !== null ? Math.min(100, Math.max(2, (op.distCm / maxScaleCm) * 100)) : 0;
                          const stopMark = (thresholds.stopRadiusCm / maxScaleCm) * 100;
                          const cautionMark = (thresholds.cautionRadiusCm / maxScaleCm) * 100;
                          const barColor =
                            op.zone === "critical"
                              ? "#ff6b5e"
                              : op.zone === "caution" || op.zone === "lost"
                                ? "#f2b84b"
                                : color;
                          const zoneTextClass =
                            op.zone === "critical"
                              ? "text-lost"
                              : op.zone === "caution" || op.zone === "lost"
                                ? "text-connecting"
                                : "text-text-dim";

                          return (
                            <li key={op.id}>
                              <button
                                type="button"
                                onClick={() => select(isSelected ? null : op.id)}
                                className={`w-full px-4 py-2.5 text-left transition-colors hover:bg-ink-2 ${
                                  isSelected ? "bg-ink-2" : ""
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 text-[12px]">
                                  <span className="flex min-w-0 items-center gap-2">
                                    {op.zone === "lost" ? (
                                      <span className="state-dot" data-state="reconnecting" aria-hidden />
                                    ) : (
                                      <span className="identity-dot" style={{ background: barColor }} aria-hidden />
                                    )}
                                    <span className="truncate font-medium text-text">{op.label}</span>
                                  </span>
                                  <span className="flex shrink-0 items-center gap-2">
                                    <span className={`text-[11px] ${zoneTextClass}`}>
                                      {copy.industrial.zones[op.zone]}
                                    </span>
                                    <span className={`num w-[56px] text-right font-medium ${zoneTextClass}`}>
                                      {op.zone === "lost" || op.distCm === null
                                        ? copy.noSignal
                                        : `${op.distCm.toFixed(1)} cm`}
                                    </span>
                                  </span>
                                </div>

                                {/* Proximity bar with critical & caution threshold ticks */}
                                <div className="relative mt-2 h-[5px] w-full overflow-hidden rounded-full bg-ink-0">
                                  <span
                                    className="block h-full rounded-full transition-[width] duration-150"
                                    style={{ width: `${pct}%`, background: barColor }}
                                  />
                                  <span
                                    aria-hidden
                                    className="absolute inset-y-0 w-[1.5px] bg-lost/80"
                                    style={{ left: `${stopMark}%` }}
                                  />
                                  <span
                                    aria-hidden
                                    className="absolute inset-y-0 w-[1.5px] bg-connecting/80"
                                    style={{ left: `${cautionMark}%` }}
                                  />
                                </div>
                              </button>

                              {/* Selected operator quick actions in demo mode */}
                              {isSelected && sim && (
                                <div className="flex flex-wrap items-center gap-1.5 bg-ink-2 px-4 pb-3 pt-1 text-[11px]">
                                  <button
                                    type="button"
                                    onClick={() => sim.dropAndRecover(op.id)}
                                    className="h-7 rounded-[5px] border border-connecting/50 bg-ink-1 px-2 text-connecting transition-colors hover:bg-connecting/15"
                                  >
                                    Simular corte de señal
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => sim.toggleSignalBlock(op.id)}
                                    className={`h-7 rounded-[5px] border px-2 transition-colors ${
                                      sim.isSignalBlocked(op.id)
                                        ? "border-lost bg-lost/15 text-lost"
                                        : "border-line bg-ink-1 text-text-dim hover:text-text"
                                    }`}
                                  >
                                    {sim.isSignalBlocked(op.id) ? "Restaurar acústica" : "Bloquear acústica"}
                                  </button>
                                  {safety.operators.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => sim.removeOperator(op.id)}
                                      className="h-7 rounded-[5px] border border-line bg-ink-1 px-2 text-text-dim hover:border-lost/60 hover:text-lost"
                                    >
                                      Quitar
                                    </button>
                                  )}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>

                  {/* Live Safety Event Log */}
                  <div className="px-4 py-2.5">
                    <p className="mb-1.5 text-[11px] text-text-faint">Registro de seguridad</p>
                    <ul className="space-y-1 text-[11px]">
                      {events.slice(0, 4).map((ev) => (
                        <li key={ev.id} className="flex items-baseline gap-2 leading-snug">
                          <span className="num shrink-0 text-text-faint">{ev.time}</span>
                          <span
                            className={`truncate ${
                              ev.mode === "estop"
                                ? "text-lost"
                                : ev.mode === "caution" || ev.mode === "failsafe"
                                  ? "text-connecting"
                                  : "text-text-dim"
                            }`}
                          >
                            {ev.text}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>

        {/* Bottom-left standard BeepBeep Compass + ScaleBar + StatusLine */}
        <Hud simulated={isDemo} />
      </div>
    </main>
  );
}

const useMachineTelemetry = () =>
  useSyncExternalStore(machineTelemetry.subscribe, machineTelemetry.get, machineTelemetry.get);

function LiveSpeedSpan({ className }: { className?: string }) {
  const { speedPct } = useMachineTelemetry();
  return <span className={className}>{speedPct} %</span>;
}

function LiveRpmSpan() {
  const { rpm } = useMachineTelemetry();
  return <>{rpm}</>;
}

function LiveTelemetryPair({ textClass }: { textClass: string }) {
  const { speedPct, rpm } = useMachineTelemetry();
  return (
    <div className="flex items-center gap-3 text-[12px]">
      <div>
        <span className="block text-[10px] text-text-faint">{copy.industrial.metrics.speed}</span>
        <span className={`num font-semibold ${textClass}`}>{speedPct} %</span>
      </div>
      <div>
        <span className="block text-[10px] text-text-faint">{copy.industrial.metrics.spindle}</span>
        <span className="num font-medium text-text">{rpm} RPM</span>
      </div>
    </div>
  );
}
