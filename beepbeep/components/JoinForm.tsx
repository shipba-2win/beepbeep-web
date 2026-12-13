"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRightIcon, HostRadarIcon, MonitorIcon, PhoneSensorIcon, PlusIcon } from "@/components/bits/Icons";
import { Magnetic } from "@/components/bits/Magnetic";
import { StarBorder } from "@/components/bits/StarBorder";
import { copy } from "@/lib/copy";
import { createSession } from "@/lib/motion/MotionClient";
import { SessionCode } from "@/lib/motion/protocol";
import { rememberSession, useLastSession } from "@/lib/sessionMemory";

const CODE_LENGTH = 6;
/** Session codes skip I, O, 0 and 1 so they can't be misread. */
const sanitize = (v: string) => v.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "").slice(0, CODE_LENGTH);

/** Start a session as the host, jump into a live code as Host or Phone, or launch Monitor/Demo. */
export function JoinForm() {
  const router = useRouter();
  const lastSession = useLastSession();
  const [code, setCode] = useState("");
  const valid = code === "DEMO42" || SessionCode.safeParse(code).success;

  const createHost = () => {
    createSession()
      .then((fresh) => {
        rememberSession(fresh);
        router.push(`/s/${fresh}`);
      })
      .catch(() => {});
  };

  const enterAsHost = () => {
    if (!valid) return;
    rememberSession(code);
    router.push(`/s/${code}`);
  };

  const enterAsPhone = () => {
    if (!valid) return;
    rememberSession(code);
    router.push(`/phone?code=${code}`);
  };

  return (
    <div className="w-full max-w-[440px] space-y-5">
      {/* Primary CTA wrapped in React Bits StarBorder + Magnetic */}
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <Magnetic strength={0.12} className="flex-1">
          <StarBorder className="w-full" speedSec={4}>
            <button
              type="button"
              onClick={createHost}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-[7.5px] bg-signal px-5 text-[14px] font-semibold text-ink-0 transition-opacity duration-150 hover:opacity-95 active:opacity-85"
            >
              <PlusIcon size={16} />
              {copy.home.create}
            </button>
          </StarBorder>
        </Magnetic>

        <Link
          href={lastSession ? `/monitor?code=${lastSession}` : "/monitor"}
          className="inline-flex h-[51px] shrink-0 items-center justify-center gap-2 rounded-[9px] border border-line-strong bg-ink-2 px-4 text-[13px] font-medium text-text transition-colors duration-150 hover:border-signal/60 hover:text-signal"
        >
          <MonitorIcon size={16} />
          Monitoreo
        </Link>
      </div>

      {/* Resume last active session shortcut */}
      {lastSession && lastSession !== "DEMO42" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-signal/30 bg-signal/8 px-3.5 py-2.5 text-[12px]">
          <span className="flex items-center gap-2 text-text">
            <span className="state-dot" data-state="ready" aria-hidden />
            Sesión reciente: <strong className="num tracking-[0.14em] text-signal">{lastSession}</strong>
          </span>
          <div className="flex items-center gap-2">
            <Link
              href={`/s/${lastSession}`}
              className="rounded-[5px] border border-signal/40 bg-ink-1 px-2.5 py-1 text-[11px] font-medium text-signal transition-colors hover:bg-signal hover:text-ink-0"
            >
              Host
            </Link>
            <Link
              href={`/phone?code=${lastSession}`}
              className="rounded-[5px] border border-line-strong bg-ink-1 px-2.5 py-1 text-[11px] text-text-dim transition-colors hover:text-text"
            >
              Celular
            </Link>
          </div>
        </div>
      )}

      {/* Join by code console */}
      <form
        className="space-y-2.5 rounded-[12px] border border-line bg-ink-1/90 p-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          enterAsHost();
        }}
      >
        <div className="flex items-center justify-between">
          <label htmlFor="code" className="text-[12px] font-medium text-text-dim">
            {copy.home.haveCode}
          </label>
          <span id="code-hint" className="num text-[11px] text-text-faint">
            {code.length}/{CODE_LENGTH}
          </span>
        </div>

        <input
          id="code"
          value={code}
          onChange={(e) => setCode(sanitize(e.target.value))}
          inputMode="text"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="K7PX2M"
          aria-describedby="code-hint"
          className="num h-11 w-full rounded-[7px] border border-line bg-ink-2 px-3.5 text-[16px] tracking-[0.26em] text-text placeholder:text-text-faint"
        />

        <div className="grid grid-cols-2 gap-2">
          <button
            type="submit"
            disabled={!valid}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[7px] border border-line-strong bg-ink-2 px-3 text-[12px] font-medium text-text transition-colors duration-150 hover:border-signal/60 hover:text-signal disabled:opacity-35"
          >
            <HostRadarIcon size={14} />
            {copy.home.join}
          </button>
          <button
            type="button"
            disabled={!valid}
            onClick={enterAsPhone}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[7px] border border-line-strong bg-ink-2 px-3 text-[12px] font-medium text-text transition-colors duration-150 hover:border-signal/60 hover:text-signal disabled:opacity-35"
          >
            <PhoneSensorIcon size={14} />
            {copy.home.joinPhone}
          </button>
        </div>
      </form>

      {/* Secondary fast links */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-[13px]">
        <Link
          href={valid ? `/phone?code=${code}` : "/phone"}
          className="inline-flex items-center gap-1.5 text-text transition-colors hover:text-signal"
        >
          <PhoneSensorIcon size={14} className="text-signal" />
          {copy.home.fromPhone}
          <ArrowRightIcon size={13} className="text-text-faint" />
        </Link>
        <Link
          href="/s/DEMO42"
          className="inline-flex items-center gap-1.5 text-text-dim transition-colors hover:text-text"
        >
          {copy.home.demo}
          <ArrowRightIcon size={13} className="text-text-faint" />
        </Link>
      </div>
    </div>
  );
}
