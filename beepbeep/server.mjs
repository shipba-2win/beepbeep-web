// Dev server: Next.js + the Dino relay on the same port.
//
// Sessions, Rounds and Motion go through beepbeep-server (port 3000). The Dino's own messages
// (dino.state, dino.event, room.distance, bumps) are not part of that server, so this process
// relays them on DINO_PATH. One port means one HTTPS tunnel serves the pages and that socket.
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import next from "next";
import { DINO_PATH } from "./lib/motion/protocol.ts";
import { attachMotionRelay } from "./relay/motionRelay.mjs";

// 3000 belongs to beepbeep-server.
const port = Number(process.env.PORT) || 3001;
const dev = !process.argv.includes("--prod") && process.env.NODE_ENV !== "production";

const app = next({ dev });
const handle = app.getRequestHandler();
await app.prepare();

const server = createServer((req, res) => handle(req, res));
// Next attaches its own upgrade listener for HMR and ignores paths it has no route for.
attachMotionRelay(server, { path: DINO_PATH });

server.listen(port, () => {
  const lan = Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal)
    .map((i) => `http://${i.address}:${port}`);
  console.log(`> BeepBeep web on http://localhost:${port} (${dev ? "dev" : "prod"})`);
  console.log(`> Dino relay on ws://localhost:${port}${DINO_PATH}`);
  if (lan.length) console.log(`> LAN: ${lan.join("  ")}`);
});
