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
  "h-9 rounded-[6px] border border-line bg-ink-1 px-3 text-[13px] transition-colors duration-150 hover:border-line-strong";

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
  const [copied, setCopied] = useState(false);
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
    <main className="relative h-dvh w-screen">
      <div className="absolute inset-0">
        {webgl === null ? null : webgl === false ? (
          <p className="flex h-full items-center justify-center text-text-dim">{copy.noWebgl}</p>
        ) : (
          <MapScene source={source} />
        )}
      </div>

      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4">
        <div className="flex items-start justify-between gap-4">
          <header className="pointer-events-auto flex items-center gap-3 rounded-[10px] border border-line bg-ink-1 py-2 pl-4 pr-2">
            <span className="text-[14px] font-medium">{copy.appName}</span>
            <span className="h-4 w-px bg-line" aria-hidden />
            <span className="text-text-dim">{copy.session}</span>
            <span className="num rounded-[6px] bg-ink-2 px-2 py-1 tracking-[0.12em]">{code}</span>
            <button
              type="button"
              className={btn}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(`${window.location.origin}/phone?code=${code}`);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                } catch {
                  /* clipboard can be unavailable on insecure origins */
                }
              }}
            >
              {copied ? copy.copied : copy.copyLink}
            </button>
            <button type="button" className={btn} aria-pressed={topView} onClick={() => setTopView(!topView)}>
              {copy.topView} <span className="num ml-1 text-text-faint">T</span>
            </button>
            {hostConnection === "reconnecting" && (
              <span className="flex items-center gap-2 px-2 text-[12px] text-text-dim">
                <span className="state-dot" data-state="reconnecting" aria-hidden />
                {copy.hostReconnecting}
              </span>
            )}
          </header>
          <div className="flex flex-col items-end gap-2">
            <DevicePanel />
            {sim && <SimPanel sim={sim} />}
          </div>
        </div>
      </div>
    </main>
  );
}
