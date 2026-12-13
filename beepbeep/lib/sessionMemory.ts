"use client";

import { useSyncExternalStore } from "react";
import { SessionCode } from "./motion/protocol";

const KEY = "beepbeep.lastSession";
const EVENT = "beepbeep:session-change";

const subscribe = (notify: () => void) => {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) notify();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(EVENT, notify);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(EVENT, notify);
  };
};

export function readLastSession(): string | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(KEY);
  if (!raw) return null;
  const clean = raw.toUpperCase();
  return clean === "DEMO42" || SessionCode.safeParse(clean).success ? clean : null;
}

export function rememberSession(code: string) {
  if (typeof window === "undefined") return;
  const clean = code.toUpperCase();
  if (clean !== "DEMO42" && !SessionCode.safeParse(clean).success) return;
  if (window.localStorage.getItem(KEY) === clean) return;
  window.localStorage.setItem(KEY, clean);
  window.dispatchEvent(new Event(EVENT));
}

export function useLastSession(): string | null {
  return useSyncExternalStore(subscribe, readLastSession, () => null);
}
