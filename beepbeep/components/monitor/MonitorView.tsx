"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  HostRadarIcon,
  PhoneSensorIcon,
  QrIcon,
  WavePulseIcon,
} from "@/components/bits/Icons";
import { SpotlightCard } from "@/components/bits/SpotlightCard";
import { AttitudeIndicator } from "@/components/ui/AttitudeIndicator";
import { InvitePanel } from "@/components/ui/InvitePanel";
import { Mark } from "@/components/ui/Mark";
import { SceneLabels } from "@/components/ui/SceneLabels";
import { SimPanel } from "@/components/ui/SimPanel";
import { StateBadge } from "@/components/ui/StateBadge";
import { copy } from "@/lib/copy";
import { identityColor } from "@/lib/identity";
import { attitude, POSE_LABEL, quatOf } from "@/lib/motion/orientation";
import { SessionCode } from "@/lib/motion/protocol";
import { rememberSession, useLastSession } from "@/lib/sessionMemory";
import { useMap, VIEW_MODES } from "@/lib/store";
import { useRelaySource } from "@/lib/useRelaySource";
import { useSimulator } from "@/lib/useSimulator";

const MapScene = dynamic(() => import("@/components/scene/MapScene").then((m) => m.MapScene), { ssr: false });

const DEMO_CODE = "DEMO42";
const sanitize = (v: string) => v.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "").slice(0, 6);

let webglSupport: boolean | undefined;
const noSubscribe = () => () => {};
function hasWebgl() {
  if (webglSupport === undefined) {
    const c = document.createElement("canvas");
    webglSupport = Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  }
  return webglSupport;
}

export function MonitorView() {
  const router = useRouter();
  const params = useSearchParams();
  const lastSession = useLastSession();

  const paramCode = sanitize(params.get("code") ?? "");
  const activeCode =
    paramCode === DEMO_CODE || SessionCode.safeParse(paramCode).success
      ? paramCode
      : lastSession ?? DEMO_CODE;

  const [typedCode, setTypedCode] = useState<string | null>(null);
  const codeInput = typedCode ?? activeCode;
  const [inviteOpen, setInviteOpen] = useState(false);
  const [chirpStats, setChirpStats] = useState<{ count: number; lastId: string | null }>({ count: 0, lastId: null });

  const demo = activeCode === DEMO_CODE;
  const valid = SessionCode.safeParse(activeCode).success;
  const sim = useSimulator(demo);
  const relay = useRelaySource(!demo && valid ? activeCode : null);
  const source = sim ?? relay;

  const snapshot = useMap((s) => s.snapshot);
  const selectedId = useMap((s) => s.selectedId);
  const select = useMap((s) => s.select);
  const view = useMap((s) => s.view);
  const setView = useMap((s) => s.setView);
  const layoutMode = useMap((s) => s.layoutMode);
  const stress = useMap((s) => s.stress);
  const webgl = useSyncExternalStore(noSubscribe, hasWebgl, () => null);

  useEffect(() => {
    rememberSession(activeCode);
  }, [activeCode]);

  useEffect(() => {
    if (!source) return;
    return source.subscribeChirps((deviceId) => {
      setChirpStats((prev) => ({ count: prev.count + 1, lastId: deviceId }));
    });
  }, [source]);

  const devices = snapshot.devices;
  const readyCount = devices.filter((d) => d.state === "ready").length;
  const measuredPairs = snapshot.distances.filter((p) => p.cm !== null).length;
  const totalPairs = snapshot.distances.length;
  const lastEmitter = devices.find((d) => d.id === chirpStats.lastId)?.label ?? "—";

  const lookupCm = (a: string, b: string) => {
    const found = snapshot.distances.find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a));
    return found ? found.cm : null;
  };

  const applyCode = (target: string) => {
    const clean = sanitize(target);
    if (clean === DEMO_CODE || SessionCode.safeParse(clean).success) {
      rememberSession(clean);
      setTypedCode(null);
      setChirpStats({ count: 0, lastId: null });
      router.push(`/monitor?code=${clean}`);
    }
  };

  return (
    <main className="h-dvh overflow-y-auto bg-ink-0 pb-28 text-text">
      {/* Sticky Monitor Header */}
      <header className="sticky top-0 z-40 border-b border-line bg-ink-0/92 backdrop-blur-sm">
        <div className="mx-auto flex flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2 text-[14px] font-semibold">
              <Mark size={17} />
              <span>{copy.appName}</span>
            </Link>
            <span className="h-4 w-px bg-line" aria-hidden />
            <div className="flex items-center gap-2">
              <h1 className="text-[14px] font-medium">{copy.monitor.title}</h1>
              <span className="num inline-flex items-center gap-1.5 rounded-full border border-line bg-ink-1 px-2.5 py-0.5 text-[11px] text-text-dim">
                <span className="state-dot" data-state={demo ? "connecting" : "ready"} aria-hidden />
                {demo ? copy.simulated : copy.live}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Inline session code switcher */}
            <form
              className="flex items-center gap-1.5 rounded-[8px] border border-line bg-ink-1 p-1"
              onSubmit={(e) => {
                e.preventDefault();
                applyCode(codeInput);
              }}
            >
              <input
                value={codeInput}
                onChange={(e) => setTypedCode(sanitize(e.target.value))}
                placeholder="DEMO42"
                aria-label="Código de sesión a monitorear"
                className="num h-7 w-[92px] rounded-[5px] bg-ink-2 px-2 text-[12px] tracking-[0.16em] text-text outline-none"
              />
              <button
                type="submit"
                disabled={codeInput !== DEMO_CODE && !SessionCode.safeParse(codeInput).success}
                className="h-7 rounded-[5px] border border-line-strong bg-ink-2 px-2.5 text-[11px] font-medium text-text transition-colors hover:border-signal/60 hover:text-signal disabled:opacity-40"
              >
                Cargar
              </button>
              {!demo && (
                <button
                  type="button"
                  onClick={() => applyCode(DEMO_CODE)}
                  className="h-7 rounded-[5px] px-2 text-[11px] text-text-dim hover:text-text"
                >
                  Demo
                </button>
              )}
            </form>

            <button
              type="button"
              onClick={() => setInviteOpen((v) => !v)}
              aria-expanded={inviteOpen}
              className="inline-flex h-9 items-center gap-1.5 rounded-[7px] border border-line-strong bg-ink-2 px-3 text-[12px] font-medium text-text transition-colors hover:border-signal/60 hover:text-signal"
            >
              <QrIcon size={14} />
              QR
            </button>

            <Link
              href={`/s/${activeCode}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-[7px] bg-signal px-3.5 text-[12px] font-semibold text-ink-0 transition-opacity hover:opacity-90"
            >
              <HostRadarIcon size={14} />
              <span className="hidden sm:inline">Mapa 3D completo</span>
              <span className="sm:hidden">Host</span>
            </Link>

            <Link
              href={`/phone?code=${activeCode}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-[7px] border border-line bg-ink-1 px-3 text-[12px] text-text-dim transition-colors hover:border-line-strong hover:text-text"
            >
              <PhoneSensorIcon size={14} />
              <span className="hidden sm:inline">Abrir Celular</span>
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1440px] space-y-5 p-4 lg:p-6">
        {inviteOpen && (
          <div className="flex justify-end">
            <InvitePanel code={activeCode} onClose={() => setInviteOpen(false)} />
          </div>
        )}

        {/* Top Live KPI Telemetry Strip */}
        <section aria-label="Resumen en vivo" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <SpotlightCard className="p-4">
            <p className="text-[12px] text-text-dim">{copy.devices}</p>
            <div className="mt-1.5 flex items-baseline justify-between">
              <p className="num text-[24px] font-semibold leading-none text-text">
                {readyCount}
                <span className="text-[14px] font-normal text-text-faint">/{devices.length}</span>
              </p>
              <span className="text-[11px] text-signal">{copy.readyCount}</span>
            </div>
          </SpotlightCard>

          <SpotlightCard className="p-4">
            <p className="text-[12px] text-text-dim">{copy.monitor.pairsMeasured}</p>
            <div className="mt-1.5 flex items-baseline justify-between">
              <p className="num text-[24px] font-semibold leading-none text-text">
                {measuredPairs}
                <span className="text-[14px] font-normal text-text-faint">/{totalPairs}</span>
              </p>
              <span className={`text-[11px] ${measuredPairs < totalPairs ? "text-connecting" : "text-text-dim"}`}>
                {measuredPairs < totalPairs ? `${totalPairs - measuredPairs} ${copy.noSignal}` : "completo"}
              </span>
            </div>
          </SpotlightCard>

          <SpotlightCard className="p-4">
            <p className="text-[12px] text-text-dim">{copy.monitor.layoutStress}</p>
            <div className="mt-1.5 flex items-baseline justify-between">
              <p className="num text-[24px] font-semibold leading-none text-text">
                {layoutMode === "mds" ? `±${stress.toFixed(1)} cm` : "Fila"}
              </p>
              <span className="truncate text-[11px] text-text-dim">{copy.layout[layoutMode]}</span>
            </div>
          </SpotlightCard>

          <SpotlightCard className="p-4">
            <p className="flex items-center gap-1.5 text-[12px] text-text-dim">
              <WavePulseIcon size={13} className="text-signal" />
              {copy.monitor.chirpsLabel}
            </p>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <p className="num text-[24px] font-semibold leading-none text-signal">{chirpStats.count}</p>
              <span className="truncate text-[11px] text-text-dim">Último: {lastEmitter}</span>
            </div>
          </SpotlightCard>
        </section>

        {/* Main Operations Split: 3D Live Viewport + Live Pairwise Distance Matrix */}
        <section className="grid gap-4 xl:grid-cols-12">
          {/* 3D Scene Stage */}
          <div className="relative flex h-[430px] flex-col overflow-hidden rounded-[12px] border border-line bg-ink-1 sm:h-[500px] xl:col-span-7">
            <div className="relative flex-1 overflow-hidden">
              <div className="absolute inset-0">
                {webgl === null ? null : webgl === false ? (
                  <p className="flex h-full items-center justify-center text-text-dim">{copy.noWebgl}</p>
                ) : (
                  <MapScene source={source} />
                )}
              </div>
              {webgl && <SceneLabels />}

              {/* Camera mode selector pill */}
              <div className="pointer-events-auto absolute left-3 top-3 z-20 flex flex-wrap items-center gap-1 rounded-[8px] border border-line bg-ink-0/90 p-1">
                {VIEW_MODES.map((m) => {
                  const disabled = m === "follow" && !selectedId;
                  return (
                    <button
                      key={m}
                      type="button"
                      disabled={disabled}
                      title={disabled ? copy.followHint : undefined}
                      onClick={() => setView(m)}
                      className={`h-7 rounded-[5px] px-2.5 text-[11px] font-medium transition-colors ${
                        view === m
                          ? "bg-signal text-ink-0"
                          : "text-text-dim hover:bg-ink-2 hover:text-text disabled:opacity-35"
                      }`}
                    >
                      {copy.views[m]}
                    </button>
                  );
                })}
              </div>

              {/* Simulator controls inside monitor when DEMO42 */}
              {sim && (
                <div className="pointer-events-none absolute right-3 top-3 z-20">
                  <SimPanel sim={sim} />
                </div>
              )}

              <div className="pointer-events-none absolute bottom-3 left-3 z-20 rounded-[6px] border border-line bg-ink-0/85 px-2.5 py-1 text-[11px] text-text-dim">
                Sesión <span className="num font-semibold text-signal">{activeCode}</span> · Click en un dispositivo para inspeccionar
              </div>
            </div>
          </div>

          {/* Live Distance Matrix */}
          <SpotlightCard className="flex flex-col xl:col-span-5">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div>
                <h2 className="text-[14px] font-semibold">{copy.monitor.matrixTitle}</h2>
                <p className="text-[11px] text-text-faint">Distancias medidas en cm · par a par</p>
              </div>
              <span className="num rounded-[5px] border border-line bg-ink-0 px-2 py-0.5 text-[11px] text-text-dim">
                {devices.length} × {devices.length}
              </span>
            </div>

            <div className="flex-1 overflow-auto p-4">
              {devices.length < 2 ? (
                <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 text-center">
                  <p className="font-medium text-text">{copy.emptyTitle}</p>
                  <p className="max-w-[30ch] text-[12px] text-text-dim">{copy.monitor.matrixEmpty}</p>
                </div>
              ) : (
                <table className="w-full border-collapse text-[12px]">
                  <thead>
                    <tr>
                      <th className="p-2 text-left text-[11px] font-normal text-text-faint">Nodo</th>
                      {devices.map((col) => (
                        <th key={col.id} className="p-2 text-right font-medium text-text-dim">
                          <button
                            type="button"
                            onClick={() => select(selectedId === col.id ? null : col.id)}
                            className={`inline-flex items-center gap-1.5 transition-colors hover:text-text ${
                              selectedId === col.id ? "text-signal" : ""
                            }`}
                          >
                            <span
                              className="identity-dot"
                              style={{ background: identityColor(col, devices) }}
                              aria-hidden
                            />
                            <span className="max-w-[82px] truncate">{col.label}</span>
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {devices.map((row) => {
                      const rowSel = selectedId === row.id;
                      return (
                        <tr key={row.id} className="border-t border-line">
                          <th className="p-2 text-left font-medium">
                            <button
                              type="button"
                              onClick={() => select(rowSel ? null : row.id)}
                              className={`inline-flex items-center gap-2 transition-colors hover:text-signal ${
                                rowSel ? "text-signal" : "text-text"
                              }`}
                            >
                              <span
                                className="identity-dot"
                                style={{ background: identityColor(row, devices) }}
                                aria-hidden
                              />
                              <span className="max-w-[100px] truncate">{row.label}</span>
                            </button>
                          </th>
                          {devices.map((col) => {
                            if (row.id === col.id) {
                              return (
                                <td key={col.id} className="num p-2 text-right text-text-faint/40">
                                  —
                                </td>
                              );
                            }
                            const cm = lookupCm(row.id, col.id);
                            const related = selectedId === row.id || selectedId === col.id;
                            return (
                              <td
                                key={col.id}
                                className={`num p-2 text-right ${
                                  cm === null
                                    ? "text-lost"
                                    : related
                                      ? "rounded-[5px] bg-signal/12 font-semibold text-signal"
                                      : "text-text-dim"
                                }`}
                              >
                                {cm === null ? copy.noSignal : `${cm.toFixed(1)}`}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </SpotlightCard>
        </section>

        {/* Bottom Live Attitude & Telemetry Instrument Deck */}
        <section aria-label={copy.monitor.devicesTitle} className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold">{copy.monitor.devicesTitle}</h2>
            <span className="num text-[12px] text-text-dim">
              {selectedId ? "Seleccionado en 3D · clic de nuevo para soltar" : "Tocá una tarjeta para enfocar en 3D"}
            </span>
          </div>

          {devices.length === 0 ? (
            <div className="rounded-[12px] border border-line bg-ink-1 p-8 text-center">
              <p className="font-medium">{copy.emptyTitle}</p>
              <p className="mt-1 text-[13px] text-text-dim">{copy.emptyBody}</p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {devices.map((d) => {
                const a = attitude(quatOf(d.orientation));
                const color = identityColor(d, devices);
                const selected = d.id === selectedId;
                const live = d.state === "ready";
                return (
                  <SpotlightCard
                    key={d.id}
                    onClick={() => select(selected ? null : d.id)}
                    className={`cursor-pointer transition-all ${
                      selected ? "border-signal bg-ink-2" : "bg-ink-1"
                    }`}
                  >
                    <div className="space-y-3 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="identity-dot" style={{ background: color }} aria-hidden />
                          <span className="truncate font-medium text-text">{d.label}</span>
                        </div>
                        <StateBadge state={d.state} />
                      </div>

                      <div className="flex items-center gap-4">
                        <AttitudeIndicator attitude={a} color={color} size={112} dim={!live} />
                        <dl className="grid flex-1 grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-[12px]">
                          <dt className="text-text-dim">{copy.pose}</dt>
                          <dd className="truncate text-right font-medium text-text">{POSE_LABEL[a.pose]}</dd>
                          <dt className="text-text-dim">{copy.pitch}</dt>
                          <dd className="num text-right">{signed(a.pitch)}°</dd>
                          <dt className="text-text-dim">{copy.roll}</dt>
                          <dd className="num text-right">{signed(a.roll)}°</dd>
                          <dt className="text-text-dim">{copy.heading}</dt>
                          <dd className="num text-right">{Math.round(a.heading).toString().padStart(3, "0")}°</dd>
                        </dl>
                      </div>

                      <div className="flex items-center justify-between border-t border-line pt-2.5 text-[11px] text-text-faint">
                        <span className="num">
                          {d.sizeMm.w} × {d.sizeMm.h} mm
                        </span>
                        <span className="num">
                          {d.telemetry
                            ? `${d.telemetry.hz.toFixed(0)} Hz${d.telemetry.battery != null ? ` · ${Math.round(d.telemetry.battery * 100)}%` : ""}`
                            : d.isHost
                              ? "Host"
                              : "Simulado"}
                        </span>
                      </div>
                    </div>
                  </SpotlightCard>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

const signed = (n: number) => {
  const r = Math.round(n);
  return r > 0 ? `+${r}` : `${r}`;
};
