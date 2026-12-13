// Dev server: Next.js + the Motion relay on the same port.
//
// One port means one HTTPS tunnel serves both the pages and the WebSocket, which phones need:
// deviceorientation only works in a secure context. Where Next is hosted without WebSockets
// (Vercel), run relay.mjs elsewhere and point NEXT_PUBLIC_MOTION_URL at it.
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import next from "next";
import { MOTION_PATH } from "./lib/motion/protocol.ts";
import { attachMotionRelay } from "./relay/motionRelay.mjs";

const port = Number(process.env.PORT) || 3000;
const dev = !process.argv.includes("--prod") && process.env.NODE_ENV !== "production";

const app = next({ dev });
const handle = app.getRequestHandler();
await app.prepare();

const server = createServer((req, res) => handle(req, res));
// Next attaches its own upgrade listener for HMR and ignores paths it has no route for.
attachMotionRelay(server);

server.listen(port, () => {
  const lan = Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal)
    .map((i) => `http://${i.address}:${port}`);
  console.log(`> BeepBeep web on http://localhost:${port} (${dev ? "dev" : "prod"})`);
  console.log(`> Motion relay on ws://localhost:${port}${MOTION_PATH}`);
  if (lan.length) console.log(`> LAN: ${lan.join("  ")}`);
});
