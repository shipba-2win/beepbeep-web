"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { copy } from "@/lib/copy";
import { randomSessionCode, SessionCode } from "@/lib/motion/protocol";

const CODE_LENGTH = 6;
/** Session codes skip I, O, 0 and 1 so they can't be misread. */
const sanitize = (v: string) => v.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "").slice(0, CODE_LENGTH);

/** Start a session as the host, or join one by code. */
export function JoinForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const valid = SessionCode.safeParse(code).success;

  return (
    <div className="w-full max-w-[380px] space-y-6">
      <button
        type="button"
        onClick={() => router.push(`/s/${randomSessionCode()}`)}
        className="h-11 w-full rounded-[6px] bg-signal text-[14px] font-medium text-ink-0 transition-opacity duration-150 hover:opacity-90 active:opacity-80"
      >
        {copy.home.create}
      </button>

      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) router.push(`/s/${code}`);
        }}
      >
        <label htmlFor="code" className="block text-[12px] text-text-dim">
          {copy.home.haveCode}
        </label>
        <div className="flex gap-2">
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
            className="num h-11 min-w-0 flex-1 rounded-[6px] border border-line bg-ink-2 px-3 text-[16px] tracking-[0.24em] placeholder:text-text-faint"
          />
          <button
            type="submit"
            disabled={!valid}
            className="h-11 shrink-0 rounded-[6px] border border-line bg-ink-2 px-4 text-[13px] transition-colors duration-150 hover:border-line-strong disabled:opacity-40"
          >
            {copy.home.join}
          </button>
        </div>
        <p id="code-hint" className="text-[12px] text-text-faint">
          {copy.home.codeHint}
        </p>
      </form>

      <div className="space-y-2 border-t border-line pt-6 text-[13px]">
        <Link
          href={valid ? `/phone?code=${code}` : "/phone"}
          className="flex items-center justify-between rounded-[6px] px-1 py-1 text-text transition-colors duration-150 hover:text-signal"
        >
          {copy.home.fromPhone}
          <span aria-hidden className="text-text-faint">
            →
          </span>
        </Link>
        <Link
          href="/s/DEMO42"
          className="flex items-center justify-between rounded-[6px] px-1 py-1 text-text-dim transition-colors duration-150 hover:text-text"
        >
          {copy.home.demo}
          <span aria-hidden className="text-text-faint">
            →
          </span>
        </Link>
      </div>
    </div>
  );
}
