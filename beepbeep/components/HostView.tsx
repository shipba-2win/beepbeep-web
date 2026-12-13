"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { copy } from "@/lib/copy";
import { SessionCode } from "@/lib/motion/protocol";
import { useMap } from "@/lib/store";
import { useRelaySource } from "@/lib/useRelaySource";
import { useSimulator } from "@/lib/useSimulator";
import { DevicePanel } from "./ui/DevicePanel";
import { Hud } from "./ui/Hud";
import { InvitePanel } from "./ui/InvitePanel";
import { Mark } from "./ui/Mark";
import { SimPanel } from "./ui/SimPanel";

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

const btn =
  "h-9 whitespace-nowrap rounded-[6px] border border-line bg-ink-2 px-3 text-[13px] transition-colors duration-150 hover:border-line-strong active:bg-ink-1";
const primary =
  "h-9 whitespace-nowrap rounded-[6px] bg-signal px-3 text-[13px] font-medium text-ink-0 transition-opacity duration-150 hover:opacity-90 active:opacity-80";

/** Session code that shows the simulator instead of real phones. */
const DEMO_CODE = "DEMO42";

export function HostView({ code }: { code: string }) {
  const demo = code === DEMO_CODE;
  const valid = SessionCode.safeParse(code).success;
  const sim = useSimulator(demo);
  const relay = useRelaySource(!demo && valid ? code : null);
  const source = sim ?? relay;
  const hostConnection = useSyncExternalStore(
    (notify) => relay?.subscribeConnection(notify) ?? (() => {}),
    () => relay?.connection ?? "connected",
    () => "connected",
  );
  const topView = useMap((s) => s.topView);
  const setTopView = useMap((s) => s.setTopView);
  const [inviteOpen, setInviteOpen] = useState<boolean | null>(null);
  const deviceCount = useMap((s) => s.snapshot.devices.length);
  // A live session with nobody in it opens the invite on its own; the user's choice wins after that.
  const showInvite = inviteOpen ?? (!demo && valid && deviceCount === 0);
  const webgl = useSyncExternalStore(noSubscribe, hasWebgl, () => null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.key.toLowerCase() === "t") useMap.getState().setTopView(!useMap.getState().topView);
      if (e.key === "Escape") useMap.getState().select(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!demo && !valid) {
    return (
      <main className="flex h-dvh items-center justify-center p-4">
        <div className="max-w-[360px] space-y-4 rounded-[10px] border border-line bg-ink-1 p-6">
          <p>{copy.invalidCode}</p>
          <Link href="/" className="text-[13px] text-text-dim underline underline-offset-2">
            {copy.backHome}
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="relative h-dvh w-screen overflow-hidden">
      <div className="absolute inset-0">
        {webgl === null ? null : webgl === false ? (
          <p className="flex h-full items-center justify-center text-text-dim">{copy.noWebgl}</p>
        ) : (
          <MapScene source={source} />
        )}
      </div>

      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col items-start gap-2">
            <header className="pointer-events-auto flex h-[52px] items-center gap-3 rounded-[10px] border border-line bg-ink-1 pl-4 pr-2">
              <Link href="/" className="flex items-center gap-2 text-[14px] font-medium">
                <Mark />
                {copy.appName}
              </Link>
              <span className="h-5 w-px bg-line" aria-hidden />
              <span className="text-[12px] text-text-dim">{copy.session}</span>
              <span className="num text-[16px] tracking-[0.14em]">{code}</span>
              <span className="h-5 w-px bg-line" aria-hidden />
              <button type="button" className={primary} aria-expanded={showInvite} onClick={() => setInviteOpen(!showInvite)}>
                {copy.invite}
              </button>
              <button type="button" className={btn} aria-pressed={topView} onClick={() => setTopView(!topView)}>
                {copy.topView} <span className="num ml-1 text-text-faint">T</span>
              </button>
            </header>
            {hostConnection === "reconnecting" && (
              <p className="pointer-events-auto flex items-center gap-2 rounded-[6px] border border-line bg-ink-1 px-3 py-2 text-[12px] text-text-dim">
                <span className="state-dot" data-state="reconnecting" aria-hidden />
                {copy.hostReconnecting}
              </p>
            )}
            {showInvite && <InvitePanel code={code} onClose={() => setInviteOpen(false)} />}
          </div>
          <div className="flex flex-col items-end gap-2">
            <DevicePanel />
            {sim && <SimPanel sim={sim} />}
          </div>
        </div>
        <Hud simulated={demo} />
      </div>
    </main>
  );
}
