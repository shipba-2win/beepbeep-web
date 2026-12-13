// In-memory Motion relay: Sessions by code, seats held through reconnects, motion fanned out.
//
// TEMPORARY stand-in until the @beepbeep server relays `peer.motion` (see
// docs/proposals/peer-motion.md). Used by server.mjs (dev, same port as Next) and relay.mjs
// (standalone, for hosts like Vercel that cannot keep WebSockets open).
import { WebSocketServer } from "ws";
import { MOTION_PATH, MotionClientMessage } from "../lib/motion/protocol.ts";

/** A disconnected member keeps its seat this long, so a reconnect resumes it. */
const SEAT_GRACE_MS = 60_000;
const HEARTBEAT_MS = 15_000;
/** Two phones spiking acceleration within this window trigger a live cross-screen dino bump. */
const BUMP_ACCEL_THRESHOLD = 6.5;
const BUMP_WINDOW_MS = 480;
const BUMP_COOLDOWN_MS = 3500;

/**
 * Serve the relay on `path` of an existing HTTP server. Returns live counts for health checks.
 * server.mjs mounts it on DINO_PATH for the Dino side channel; beepbeep-server carries the rest.
 */
export function attachMotionRelay(server, { path = MOTION_PATH } = {}) {
  /** @type {Map<string, Map<string, { member: import("../lib/motion/protocol.ts").Member, ws: import("ws").WebSocket | null, dropTimer: NodeJS.Timeout | null, dinoState: import("../lib/motion/protocol.ts").DinoStatePayload | null, lastBumpAt: number }>>} */
  const sessions = new Map();
  /** @type {Map<string, number>} */
  const pairBumpCooldowns = new Map();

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
          dinoState: existing?.dinoState ?? null,
          lastBumpAt: existing?.lastBumpAt ?? 0,
        });
        joined = { code: msg.code, peerId: msg.peerId };
        broadcastMembers(msg.code);
        // Replay existing dino states so newly joined peers & observers see everyone's dinos immediately.
        for (const [id, seat] of seats) {
          if (id !== msg.peerId && seat.dinoState) {
            send(ws, { type: "dino.state", peerId: id, state: seat.dinoState });
          }
        }
        return;
      }

      if (!joined) return;
      const seats = sessions.get(joined.code);
      if (!seats) return;

      if (msg.type === "peer.motion") {
        const out = { type: "peer.motion", peerId: joined.peerId, sample: msg.sample };
        for (const [id, seat] of seats) if (id !== joined.peerId) send(seat.ws, out);

        // Real phone bump detection: simultaneous accelerometer tap on two phones launches a visit!
        if (typeof msg.sample.accel === "number" && msg.sample.accel >= BUMP_ACCEL_THRESHOLD) {
          const now = Date.now();
          const selfSeat = seats.get(joined.peerId);
          if (selfSeat) {
            selfSeat.lastBumpAt = now;
            for (const [otherId, otherSeat] of seats) {
              if (otherId === joined.peerId || otherSeat.member.role !== "peer" || otherSeat.member.status !== "connected") continue;
              if (now - otherSeat.lastBumpAt <= BUMP_WINDOW_MS) {
                const pairKey = [joined.code, joined.peerId, otherId].sort().join("|");
                const lastPair = pairBumpCooldowns.get(pairKey) ?? 0;
                if (now - lastPair > BUMP_COOLDOWN_MS) {
                  pairBumpCooldowns.set(pairKey, now);
                  const bumpMsg = {
                    type: "dino.event",
                    peerId: joined.peerId,
                    event: {
                      action: "bump",
                      targetPeerId: otherId,
                      species: selfSeat.dinoState?.species ?? "doux",
                      dinoName: selfSeat.dinoState?.dinoName ?? selfSeat.member.name,
                    },
                  };
                  for (const seat of seats.values()) send(seat.ws, bumpMsg);
                  break;
                }
              }
            }
          }
        }
        return;
      }

      if (msg.type === "dino.state") {
        const selfSeat = seats.get(joined.peerId);
        if (selfSeat) selfSeat.dinoState = msg.state;
        const out = { type: "dino.state", peerId: joined.peerId, state: msg.state };
        for (const [id, seat] of seats) if (id !== joined.peerId) send(seat.ws, out);
        return;
      }

      if (msg.type === "dino.event") {
        const out = { type: "dino.event", peerId: joined.peerId, event: msg.event };
        for (const [id, seat] of seats) if (id !== joined.peerId) send(seat.ws, out);
        return;
      }

      if (msg.type === "room.distance") {
        const out = { type: "room.distance", distance: msg.distance };
        for (const [id, seat] of seats) if (id !== joined.peerId) send(seat.ws, out);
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

  server.on("upgrade", (req, socket, head) => {
    const { pathname } = new URL(req.url ?? "/", "http://x");
    if (pathname !== path) return; // not ours: Next handles its own (HMR)
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  });

  return {
    stats: () => ({
      sessions: sessions.size,
      members: [...sessions.values()].reduce((n, seats) => n + seats.size, 0),
    }),
  };
}
