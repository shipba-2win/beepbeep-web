// Standalone Dino relay, no Next.js: for hosting the side channel apart from the web
// (Render, Railway, Fly, or a laptop behind a tunnel), e.g. where the web is on Vercel.
// Start: `npm run relay`. The web finds it through NEXT_PUBLIC_DINO_URL,
// e.g. wss://beepbeep-relay.onrender.com/dino-relay
import { createServer } from "node:http";
import { DINO_PATH } from "./lib/motion/protocol.ts";
import { attachMotionRelay } from "./relay/motionRelay.mjs";

const port = Number(process.env.PORT) || 8787;
const started = Date.now();

let relay;
const server = createServer((req, res) => {
  // Health check for the host, and a quick way to see the relay is up from a browser.
  res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
  res.end(JSON.stringify({ status: "ok", uptimeS: Math.round((Date.now() - started) / 1000), ...relay.stats() }));
});
relay = attachMotionRelay(server, { path: DINO_PATH });

server.listen(port, () => {
  console.log(`> Dino relay on ws://localhost:${port}${DINO_PATH}`);
});
