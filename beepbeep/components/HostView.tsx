"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ServerPanel } from "@/components/radar/ServerRadar";
import { useRounds } from "@/components/rounds/RoundsProvider";
import { CheckIcon, CopyIcon, DinoIcon, FactoryIcon, MonitorIcon, QrIcon } from "@/components/bits/Icons";
import { copy } from "@/lib/copy";
import { SessionCode } from "@/lib/motion/protocol";
import { rememberSession } from "@/lib/sessionMemory";
import { useMap } from "@/lib/store";
import { useRelaySource } from "@/lib/useRelaySource";
import { useSimulator } from "@/lib/useSimulator";
import { DevicePanel } from "./ui/DevicePanel";
import { Hud } from "./ui/Hud";
import { InvitePanel } from "./ui/InvitePanel";
import { Mark } from "./ui/Mark";
import { SceneLabels } from "./ui/SceneLabels";
import { SimPanel } from "./ui/SimPanel";
import { ViewSwitcher } from "./ui/ViewSwitcher";

// The renderer is loaded on the client only and sits behind one component, so it can be swapped.
const MapScene = dynamic(() => import("./scene/MapScene").then((m) => m.MapScene), { ssr: false });

let webglSupport: boolean | undefined;
const noSubscribe = () => () => {};
function hasWebgl() {
  if (webglSupport === undefined) {
    const c = document.createElement("canvas");
    webglSupport = Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  }
  return webglSupport;
}

const primary =
  "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-[7px] bg-signal px-3 text-[12px] font-semibold text-ink-0 transition-opacity duration-150 hover:opacity-90 active:opacity-80";

/** Session code that shows the simulator instead of real phones. */
const DEMO_CODE = "DEMO42";

export function HostView({ code }: { code: string }) {
  const demo = code === DEMO_CODE;
  const valid = SessionCode.safeParse(code).success;
  const sim = useSimulator(demo);
  const live = !demo && valid;
  const relay = useRelaySource(live ? code : null);
  const source = sim ?? relay;
  // Rounds for this room: the host starts them, picks the band and gets the distances back.
  // The controller lives in the layout, so leaving this page does not stop them.
  const { s: server, attach } = useRounds();
  useEffect(() => {
    if (live) attach(code);
  }, [live, code, attach]);
  useEffect(() => {
    relay?.setDistances(server.pairs.map((p) => ({ a: p.a, b: p.b, cm: p.cm, confidence: p.cm === null ? 0 : 1 })));
  }, [relay, server.pairs]);
  const readyIds = useRef<string[]>([]);
  useEffect(() => {
    readyIds.current = server.ready.map((p) => p.id);
  });
  useEffect(() => {
    if (server.rounds > 0) relay?.pulseChirps(readyIds.current);
  }, [relay, server.rounds]);
  const hostConnection = useSyncExternalStore(
    (notify) => relay?.subscribeConnection(notify) ?? (() => {}),
    () => relay?.connection ?? "connected",
    () => "connected",
  );
  const [inviteOpen, setInviteOpen] = useState<boolean | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const deviceCount = useMap((s) => s.snapshot.devices.length);
  // A live session with nobody in it opens the invite on its own; the user's choice wins after that.
  const showInvite = inviteOpen ?? (!demo && valid && deviceCount === 0);
  const webgl = useSyncExternalStore(noSubscribe, hasWebgl, () => null);

  useEffect(() => {
    if (demo || valid) rememberSession(code);
  }, [code, demo, valid]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.key === "Escape") useMap.getState().select(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCodeCopied(true);
      window.setTimeout(() => setCodeCopied(false), 1600);
    } catch {
      /* clipboard may be unavailable */
    }
  };

  if (!demo && !valid) {
    return (
      <main className="flex h-dvh items-center justify-center p-4">
        <div className="max-w-[380px] space-y-4 rounded-[12px] border border-line bg-ink-1 p-6">
          <p>{copy.invalidCode}</p>
          <Link href="/" className="inline-flex text-[13px] text-signal underline underline-offset-4">
            {copy.backHome}
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-ink-0">
      <div className="absolute inset-0">
        {webgl === null ? null : webgl === false ? (
          <p className="flex h-full items-center justify-center text-text-dim">{copy.noWebgl}</p>
        ) : (
          <MapScene source={source} />
        )}
      </div>
      {webgl && <SceneLabels />}

      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 pb-20 sm:p-4 sm:pb-20">
        <div className="flex flex-wrap items-start justify-between gap-3">
          {/* Left column: Top command bar + invite drawer */}
          <div className="flex max-w-full flex-col items-start gap-2">
            <header className="pointer-events-auto flex max-w-full flex-wrap items-center gap-2 rounded-[12px] border border-line-strong bg-ink-1/95 p-1.5 pl-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.5)]">
              <Link href="/" className="flex items-center gap-2 text-[14px] font-semibold">
                <Mark />
                <span className="hidden sm:inline">{copy.appName}</span>
              </Link>

              <span className="h-5 w-px bg-line" aria-hidden />

              <button
                type="button"
                onClick={copyCode}
                title="Copiar código de sesión"
                className="group inline-flex h-8 items-center gap-2 rounded-[7px] border border-line bg-ink-2 px-2.5 text-left transition-colors hover:border-signal/60"
              >
                <span className="state-dot" data-state={demo ? "connecting" : "ready"} aria-hidden />
                <span className="num text-[14px] font-medium tracking-[0.14em] text-text">{code}</span>
                {codeCopied ? (
                  <CheckIcon size={13} className="text-signal" />
                ) : (
                  <CopyIcon size={13} className="text-text-faint group-hover:text-signal" />
                )}
              </button>

              <button type="button" className={primary} aria-expanded={showInvite} onClick={() => setInviteOpen(!showInvite)}>
                <QrIcon size={14} />
                {copy.invite}
              </button>

              <Link
                href={`/industrial?code=${code}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-[7px] border border-signal/40 bg-signal/10 px-2.5 text-[12px] font-medium text-signal transition-colors hover:bg-signal/15"
                title="Abrir demo Planta Segura Industrial"
              >
                <FactoryIcon size={14} />
                <span className="hidden lg:inline">Planta</span>
              </Link>

              <Link
                href={`/dino?code=${code}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-[7px] border border-signal/40 bg-signal/10 px-2.5 text-[12px] font-medium text-signal transition-colors hover:bg-signal/15"
                title="Abrir demo Dino Tamagotchi"
              >
                <DinoIcon size={14} />
                <span className="hidden lg:inline">Dino</span>
              </Link>

              <Link
                href={`/monitor?code=${code}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-[7px] border border-line bg-ink-2 px-2.5 text-[12px] text-text-dim transition-colors hover:border-line-strong hover:text-text"
                title="Abrir Centro de Monitoreo"
              >
                <MonitorIcon size={14} />
                <span className="hidden lg:inline">Monitor</span>
              </Link>
            </header>

            <div className="hidden md:block">
              <ViewSwitcher />
            </div>

            {hostConnection === "reconnecting" && (
              <p className="pointer-events-auto flex items-center gap-2 rounded-[8px] border border-connecting/40 bg-ink-1 px-3 py-2 text-[12px] text-connecting">
                <span className="state-dot" data-state="reconnecting" aria-hidden />
                {copy.hostReconnecting}
              </p>
            )}

            {showInvite && <InvitePanel code={code} onClose={() => setInviteOpen(false)} />}

            {live && <ServerPanel s={server} fixedRoom className="relative" />}
          </div>

          {/* Right column: Collapsible DevicePanel + SimPanel */}
          <div className="flex flex-col items-end gap-2">
            {panelCollapsed ? (
              <button
                type="button"
                onClick={() => setPanelCollapsed(false)}
                className="pointer-events-auto inline-flex h-9 items-center gap-2 rounded-[9px] border border-line-strong bg-ink-1/95 px-3 text-[12px] font-medium text-text shadow-lg transition-colors hover:border-signal/60 hover:text-signal"
              >
                <span className="state-dot" data-state="ready" aria-hidden />
                {copy.devices} ({deviceCount})
              </button>
            ) : (
              <div className="flex flex-col items-end gap-2">
                <DevicePanel onCollapse={() => setPanelCollapsed(true)} />
                {sim && <SimPanel sim={sim} />}
              </div>
            )}
          </div>
        </div>

        <Hud simulated={demo} />
      </div>
    </main>
  );
}
