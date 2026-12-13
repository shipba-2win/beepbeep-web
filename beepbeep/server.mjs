// Dev server: Next.js + a tiny in-memory WebSocket relay for Motion on the same port.
//
// TEMPORARY stand-in until the @beepbeep server relays `peer.motion` (see
// docs/proposals/peer-motion.md). One port means one HTTPS tunnel serves both the pages and the
// WebSocket, which phones need: deviceorientation only works in a secure context.
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import next from "next";
import { WebSocketServer } from "ws";
import { MOTION_PATH, MotionClientMessage } from "./lib/motion/protocol.ts";

const port = Number(process.env.PORT) || 3000;
const dev = !process.argv.includes("--prod") && process.env.NODE_ENV !== "production";
/** A disconnected member keeps its seat this long, so a reconnect resumes it. */
const SEAT_GRACE_MS = 60_000;
const HEARTBEAT_MS = 15_000;

const app = next({ dev });
const handle = app.getRequestHandler();
await app.prepare();

/** @type {Map<string, Map<string, { member: import("./lib/motion/protocol.ts").Member, ws: import("ws").WebSocket | null, dropTimer: NodeJS.Timeout | null }>>} */
const sessions = new Map();

const wss = new WebSocketServer({ noServer: true });

const send = (ws, msg) => {
  if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
};

const broadcastMembers = (code) => {
  const seats = sessions.get(code);
  if (!seats) return;
  const msg = { type: "motion.members", code, members: [...seats.values()].map((s) => s.member) };
  for (const seat of seats.values()) send(seat.ws, msg);
};

wss.on("connection", (ws) => {
  /** @type {{ code: string, peerId: string } | null} */
  let joined = null;
  ws.isAlive = true;
  ws.on("pong", () => {
    ws.isAlive = true;
  });

  ws.on("message", (data) => {
    let parsed;
    try {
      parsed = MotionClientMessage.safeParse(JSON.parse(String(data)));
    } catch {
      return;
    }
    if (!parsed.success) return;
    const msg = parsed.data;

    if (msg.type === "motion.join") {
      let seats = sessions.get(msg.code);
      if (!seats) {
        seats = new Map();
        sessions.set(msg.code, seats);
      }
      const existing = seats.get(msg.peerId);
      if (existing?.dropTimer) clearTimeout(existing.dropTimer);
      if (existing?.ws && existing.ws !== ws) existing.ws.close(4000, "replaced");
      seats.set(msg.peerId, {
        member: {
          id: msg.peerId,
          name: msg.name,
          role: msg.role,
          status: "connected",
          device: msg.device,
        },
        ws,
        dropTimer: null,
      });
      joined = { code: msg.code, peerId: msg.peerId };
      broadcastMembers(msg.code);
      return;
    }

    if (msg.type === "peer.motion" && joined) {
      const seats = sessions.get(joined.code);
      const out = { type: "peer.motion", peerId: joined.peerId, sample: msg.sample };
      for (const [id, seat] of seats ?? []) if (id !== joined.peerId) send(seat.ws, out);
    }
  });

  ws.on("close", () => {
    if (!joined) return;
    const { code, peerId } = joined;
    const seats = sessions.get(code);
    const seat = seats?.get(peerId);
    if (!seats || !seat || seat.ws !== ws) return; // already replaced by a reconnect
    seat.ws = null;
    seat.member = { ...seat.member, status: "disconnected" };
    seat.dropTimer = setTimeout(() => {
      seats.delete(peerId);
      if (seats.size === 0) sessions.delete(code);
      else broadcastMembers(code);
    }, SEAT_GRACE_MS);
    broadcastMembers(code);
  });
});

// Drop sockets that stopped answering (phone locked, Wi-Fi gone) so their status updates.
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, HEARTBEAT_MS);

const server = createServer((req, res) => handle(req, res));

// Next attaches its own upgrade listener for HMR and ignores paths it has no route for.
server.on("upgrade", (req, socket, head) => {
  const { pathname } = new URL(req.url ?? "/", "http://x");
  if (pathname !== MOTION_PATH) return;
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
});

server.listen(port, () => {
  const lan = Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal)
    .map((i) => `http://${i.address}:${port}`);
  console.log(`> BeepBeep web on http://localhost:${port} (${dev ? "dev" : "prod"})`);
  console.log(`> Motion relay on ws://localhost:${port}${MOTION_PATH}`);
  if (lan.length) console.log(`> LAN: ${lan.join("  ")}`);
});
