"use client";

import type { BeepBeepSession } from "@beep-beep/sdk";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { peerClient } from "@/lib/beepbeep/peerClient";
import { describeError } from "@/lib/beepbeep/types";

const sanitize = (v: string) => v.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "").slice(0, 6);
const input = "h-12 w-full rounded-lg border border-white/15 bg-white/5 px-3 text-[16px] text-white";

/** Minimal device page: join a room as a Peer with the SDK so its mic and speaker take part in Rounds. */
export function PeerView() {
  const params = useSearchParams();
  const [code, setCode] = useState(sanitize(params.get("code") ?? ""));
  const [name, setName] = useState("");
  const [session, setSession] = useState<BeepBeepSession | null>(null);
  const [state, setState] = useState("idle");
  const [peers, setPeers] = useState(0);
  const [phase, setPhase] = useState("idle");
  const [info, setInfo] = useState<string | null>(null);
  const [secure, setSecure] = useState<boolean | null>(null);
  useEffect(() => setSecure(window.isSecureContext), []);

  const join = async () => {
    setInfo(null);
    try {
      // Same tap: audio and microphone unlock only from a user gesture (HTTPS on phones).
      await peerClient().unlockAudio();
      const s = await peerClient().join(code, { name: name.trim() || "Phone" });
      setSession(s);
    } catch (e) {
      const err = e as { code?: string; message?: string };
      setInfo(describeError(err.code ?? err.message ?? "error"));
    }
  };

  useEffect(() => {
    if (!session) return;
    setState(session.connection);
    setPeers(session.peers.length);
    const offs = [
      session.on("state", setState),
      session.on("peers", (p) => setPeers(p.length)),
      session.on("roundPhase", setPhase),
      session.on("aborted", (a) => setInfo(`Round aborted: ${a.reason}`)),
      session.on("round", () => setInfo(null)),
      session.on("error", (e) => setInfo(describeError(e.code))),
    ];
    return () => {
      offs.forEach((off) => off());
      void session.leave();
    };
  }, [session]);

  return (
    <main className="flex h-dvh items-center justify-center bg-black p-5 text-white">
      <div className="w-full max-w-[380px] space-y-4">
        <h1 className="text-[22px] font-semibold">BeepBeep peer</h1>
        {!session ? (
          <>
            <input className={`${input} num tracking-[0.26em]`} value={code} placeholder="CODE" onChange={(e) => setCode(sanitize(e.target.value))} />
            <input className={input} value={name} placeholder="Device name" onChange={(e) => setName(e.target.value)} />
            <button
              type="button"
              disabled={code.length !== 6}
              onClick={join}
              className="h-12 w-full rounded-lg bg-[#c6f135] font-semibold text-black disabled:opacity-40"
            >
              Join and enable microphone
            </button>
          </>
        ) : (
          <>
            <p className="num text-[15px]">
              {session.code} · {state} · {peers} in room · round {phase}
            </p>
            <p className="num text-white/70">
              Chirp {(Math.min(session.chirp.f0Hz, session.chirp.f1Hz) / 1000).toFixed(1)}-
              {(Math.max(session.chirp.f0Hz, session.chirp.f1Hz) / 1000).toFixed(1)} kHz, {session.chirp.durationMs} ms (set by the room)
            </p>
            <p className="text-white/60">Keep this screen on and the phone still. The radar starts the measurements.</p>
            <button type="button" onClick={() => setSession(null)} className="h-10 w-full rounded-lg border border-white/20">
              Leave
            </button>
          </>
        )}
        {info && <p className="text-[#fbbf24]">{info}</p>}
        {secure === false && <p className="text-[#f87171]">The microphone needs HTTPS (or localhost).</p>}
      </div>
    </main>
  );
}
