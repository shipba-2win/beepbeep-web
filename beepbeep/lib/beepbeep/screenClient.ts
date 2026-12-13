import { serverUrl } from "./config";
import type { ServerMessage } from "./types";

export type LinkStatus = "connecting" | "connected" | "reconnecting" | "replaced" | "closed";
export type Target = { create: true } | { code: string };

const TOKEN_KEY = "beepbeep.screen.resumeToken";
/** A screen only watches: it declares the optional server additions it wants to receive. */
const SEAT = { name: "Mapa", role: "observer", capabilities: ["motion", "lastResult"] };

/**
 * Observer connection to beepbeep-server, speaking the protocol directly: the SDK parser drops
 * `device` and rejects `peer.motion`, and the SDK cannot create a session as observer.
 * Honors the close codes: 4001 never reconnects, 1008 waits before trying again.
 */
export function watch(
  target: Target,
  onMessage: (msg: ServerMessage) => void,
  onStatus: (status: LinkStatus) => void,
  tokenKey = TOKEN_KEY,
  chirp?: object,
) {
  let ws: WebSocket;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  let stopped = false;
  let code = "code" in target ? target.code : null;

  const send = (msg: object): boolean => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(msg));
    return true;
  };
  const takeSeat = () => send(code ? { type: "session.join", code, ...SEAT } : { type: "session.create", ...SEAT, ...(chirp ? { chirp } : {}) });

  function connect() {
    ws = new WebSocket(serverUrl());
    ws.onopen = () => {
      const resumeToken = sessionStorage.getItem(tokenKey);
      send({ type: "hello", v: 1, ...(resumeToken ? { resumeToken } : {}) });
    };
    ws.onmessage = (event) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (msg.type === "welcome") {
        attempt = 0;
        sessionStorage.setItem(tokenKey, String(msg.resumeToken));
        onStatus("connected");
        if (!msg.resumed) takeSeat();
        return;
      }
      if (msg.type === "error" && msg.code === "resume-failed") {
        sessionStorage.removeItem(tokenKey);
        send({ type: "hello", v: 1 });
        return;
      }
      if (msg.type === "session.state") {
        const state = msg.state as { code: string };
        // A resumed seat may belong to the session this tab watched before.
        if (code && state.code !== code) {
          send({ type: "session.leave" });
          takeSeat();
          return;
        }
        code = state.code;
      }
      onMessage(msg);
    };
    ws.onclose = (event) => {
      if (stopped) return;
      if (event.code === 4001) return onStatus("replaced");
      onStatus("reconnecting");
      const wait = event.code === 1008 ? 30_000 : Math.min(8000, 300 * 2 ** ++attempt);
      timer = setTimeout(connect, wait);
    };
  }

  onStatus("connecting");
  connect();
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    send({ type: "session.leave" });
    ws.close();
    // A seat left on purpose must not be resumed by the next room's socket.
    sessionStorage.removeItem(tokenKey);
  };
  // Lets the caller write on the same seat, e.g. an observer asking for a Round.
  return Object.assign(stop, { send });
}

/** Asks the server for a fresh room code. The screen then joins it like any other observer. */
export function createRoom(chirp?: object): Promise<string> {
  return new Promise((resolve, reject) => {
    let done = false;
    const timeout = setTimeout(() => finish(new Error("The server did not answer")), 8000);
    const finish = (err: Error | null, code?: string) => {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      stop();
      if (err || !code) reject(err ?? new Error("no code"));
      else resolve(code);
    };
    // Its own token key: this socket must never resume the screen's real seat.
    const stop = watch(
      { create: true },
      (msg) => {
        if (msg.type === "session.state") finish(null, (msg.state as { code: string }).code);
        if (msg.type === "error") finish(new Error(String(msg.code)));
      },
      (status) => {
        if (status === "reconnecting" || status === "replaced") finish(new Error("Cannot reach the server"));
      },
      "beepbeep.create.resumeToken",
      chirp,
    );
  });
}
