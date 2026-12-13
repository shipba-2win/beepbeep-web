"use client";

import type { DeviceInfo } from "./protocol";

type UAData = {
  getHighEntropyValues?: (hints: string[]) => Promise<{ model?: string; platform?: string; platformVersion?: string }>;
};

/** Best-effort device facts. Chrome's reduced UA hides the model, so ask Client Hints when we can. */
export async function readDeviceInfo(hasOrientation: boolean): Promise<DeviceInfo> {
  const ua = navigator.userAgent;
  let label = labelFromUserAgent(ua);
  const uaData = (navigator as Navigator & { userAgentData?: UAData }).userAgentData;
  if (uaData?.getHighEntropyValues) {
    try {
      const hi = await uaData.getHighEntropyValues(["model", "platformVersion"]);
      if (hi.model) label = `${hi.platform ?? "Android"} ${hi.platformVersion?.split(".")[0] ?? ""} · ${hi.model}`.replace("  ", " ");
    } catch {
      // keep the UA guess
    }
  }
  return {
    label: label.slice(0, 80),
    userAgent: ua.slice(0, 400),
    screen: { w: window.screen.width, h: window.screen.height, dpr: window.devicePixelRatio },
    hasOrientation,
    battery: await readBattery(),
  };
}

export async function readBattery(): Promise<number | null> {
  const nav = navigator as Navigator & { getBattery?: () => Promise<{ level: number }> };
  try {
    return nav.getBattery ? Math.round((await nav.getBattery()).level * 100) / 100 : null;
  } catch {
    return null;
  }
}

function labelFromUserAgent(ua: string): string {
  if (/iPhone/.test(ua)) return `iPhone · iOS ${ua.match(/OS (\d+)/)?.[1] ?? "?"}`;
  if (/iPad/.test(ua)) return "iPad";
  const android = ua.match(/Android (\d+)[^;]*;\s*([^;)]+)/);
  if (android) return `Android ${android[1]} · ${android[2].trim()}`;
  if (/Macintosh/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows";
  if (/Linux/.test(ua)) return "Linux";
  return "Desconocido";
}

/** iOS 13+ needs an explicit permission prompt, from a user gesture, before firing motion events. */
export async function requestMotionPermission(): Promise<"granted" | "denied" | "unsupported"> {
  if (typeof window === "undefined" || !("DeviceOrientationEvent" in window)) return "unsupported";
  const DOE = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
  const DME = (window as Window & { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } })
    .DeviceMotionEvent;
  try {
    if (DOE.requestPermission) {
      const res = await DOE.requestPermission();
      if (res !== "granted") return "denied";
    }
    if (DME?.requestPermission) await DME.requestPermission().catch(() => undefined);
    return "granted";
  } catch {
    return "denied";
  }
}
