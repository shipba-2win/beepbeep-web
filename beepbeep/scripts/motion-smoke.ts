// bun scripts/motion-smoke.ts  (server on ws://localhost:3000/ws)
export {};
// Acts as a phone (peer, 30 Hz rotating orientation) and an observer with capabilities ["motion"].
const WS_URL = process.env.NEXT_PUBLIC_BEEPBEEP_WS_URL ?? "ws://localhost:3000/ws";

function open(onMsg: (m: any, send: (o: object) => void) => void) {
  const ws: any = new WebSocket(WS_URL);
  const send = (o: object) => ws.send(JSON.stringify(o));
  ws.onopen = () => send({ type: "hello", v: 1 });
  ws.onmessage = (e: any) => onMsg(JSON.parse(String(e.data)), send);
  return { ws, send };
}

let code = "";
let received = 0;
let phoneId = "";
let lastSample: any = null;
let members: any[] = [];

const obs = open((m, send) => {
  if (m.type === "welcome") send({ type: "session.create", name: "Mapa", role: "observer", capabilities: ["motion"] });
  if (m.type === "session.state") {
    if (!code) { code = m.state.code; startPhone(); }
    members = m.state.peers;
  }
  if (m.type === "peer.motion") { received++; lastSample = m; }
  if (m.type === "error") console.error("observer error", m);
});

function startPhone() {
  const phone = open((m, send) => {
    if (m.type === "welcome") {
      phoneId = m.peerId;
      send({
        type: "session.join", code, name: "Smoke Phone", role: "peer",
        device: { label: "Android 14 · Pixel 8", userAgent: "smoke", screen: { w: 412, h: 915, dpr: 2.6 }, hasOrientation: true, battery: 0.7 },
      });
    }
    if (m.type === "session.state" && !phone.ws.timer) {
      let i = 0;
      phone.ws.timer = setInterval(() => {
        i++;
        phone.send({ type: "peer.motion", sample: { orientation: { alpha: (i * 6) % 360, beta: 60 + 20 * Math.sin(i / 10), gamma: 15 * Math.cos(i / 8), screenAngle: 0 }, accel: 0.3, rotationRate: 12, t: Date.now() } });
      }, 33);
    }
    if (m.type === "error") console.error("phone error", m);
  }) as any;
  setTimeout(() => {
    clearInterval(phone.ws.timer);
    phone.ws.close(); obs.ws.close();
    const peer = members.find((p) => p.id === phoneId);
    const o = lastSample?.sample?.orientation;
    const ok = received > 30 && lastSample?.peerId === phoneId && typeof o?.alpha === "number" && typeof o?.screenAngle === "number" && peer?.role === "peer" && peer?.device?.label;
    console.log(JSON.stringify({ code, received, lastSample, peer }, null, 1));
    console.log(ok ? "OK: observer received peer.motion in the adapter's shape" : "FAIL");
    process.exit(ok ? 0 : 1);
  }, 2500);
}
