# BeepBeep web

Mapa en vivo de los dispositivos de una **Session**: dónde está cada uno (distancias medidas con sonido), cómo está orientado (giroscopio) y si está sano (conexión). Diseño: `../DESIGN.md`.

## Correr

```sh
npm install
npm run dev        # Next + relay WebSocket /motion en http://localhost:3000
npm test           # vitest: solver + matemática de orientación y actitud
npm run typecheck
npm run lint
```

| Ruta | Qué es |
| --- | --- |
| `/` | Inicio: crear una sesión, unirse con un código, o entrar como celular |
| `/s/K7PX2M` | **Mapa** de la sesión (host): dispositivos a tamaño real, distancias, rumbo y actitud de cada uno. "Invitar" muestra QR, código y link para los celulares. |
| `/s/DEMO42` | El mismo mapa con el simulador (panel "Simulador"). |
| `/phone?code=K7PX2M` | Lo abre el celular: pide permiso al sensor de movimiento, transmite a 20 Hz y muestra su propia actitud. |
| `/models` | Vitrina de los modelos 3D. |

## Probar con celulares reales

Los sensores (`deviceorientation`) **solo funcionan con HTTPS**. `http://192.168.x.x` no alcanza. Lo más rápido es un túnel:

```sh
npm run dev
# en otra terminal (sin cuenta):
npx cloudflared tunnel --url http://localhost:3000
```

Abrí `https://<algo>.trycloudflare.com/` en la laptop y tocá "Crear sesión". En el mapa, "Invitar" muestra el QR para los celulares. La página y el WebSocket van por el mismo puerto, así que alcanza con un solo túnel.

- **iPhone**: al tocar "Empezar a transmitir" pide permiso de movimiento. Hay que aceptarlo.
- La pantalla del celular tiene que quedar prendida (se pide Wake Lock); si se bloquea, el mapa lo marca "Conectando" hasta que vuelvan los datos.

## Deploy (Vercel + relay aparte)

Vercel sirve las páginas pero **no puede mantener WebSockets abiertos**, así que el relay `/motion` corre aparte y la web apunta a él.

1. **Relay** en Render: *New → Blueprint* sobre este repo (usa `render.yaml` de la raíz), o *New → Web Service* con Root Directory `beepbeep`, Build `npm install`, Start `npm run relay`, variable `NODE_VERSION=22.20.0`. Al terminar, `https://<nombre>.onrender.com/health` responde `{"status":"ok"}`.
2. **Vercel** → Settings → Environment Variables: `NEXT_PUBLIC_MOTION_URL = wss://<nombre>.onrender.com/motion`. Después hacé un deploy nuevo (la variable se fija al compilar).
3. Sin Render: `npm run relay` en la laptop + `npx cloudflared tunnel --url http://localhost:8787`, y `NEXT_PUBLIC_MOTION_URL = wss://<algo>.trycloudflare.com/motion` (cambia cada vez que reiniciás el túnel).

En local no hace falta nada: `npm run dev` sirve web y relay en el mismo puerto.

## Cómo está armado

- **Datos**: el mapa consume `RangingSource` (`lib/types.ts`). Hay dos: `lib/sim/simulator.ts` (DEMO42) y `lib/motion/relaySource.ts` (celulares reales vía el relay). El solver (`lib/solver`) ubica los dispositivos con las distancias.
- **Actitud**: `lib/motion/orientation.ts` → `attitude(q)` da inclinación, alabeo, rumbo y posición desde el cuaternión. La usan el panel, el anillo del mapa y `/phone`, así todos leen los mismos números. Con tests.
- **Escena** (`components/scene`): modelos por tipo de dispositivo, reglas de distancia, anillo de identidad con marca de rumbo, anillos de rango (25 cm / 50 cm / 1 m) alrededor del seleccionado, chirps.
- **Overlay** (`components/ui`): `DevicePanel` (lista + instrumento de actitud + distancias), `Hud` (brújula de cámara, barra de escala, línea de estado), `InvitePanel` (QR), `AttitudeIndicator`.
- **Relay temporal**: `relay/motionRelay.mjs` (lógica, en memoria) montado por `server.mjs` (dev: Next + relay) o por `relay.mjs` (solo el relay, para deploy); la web lo busca en `NEXT_PUBLIC_MOTION_URL` o en su mismo origen; `lib/motion/protocol.ts` (zod). El protocolo del SDK todavía no tiene orientación: ver `../docs/proposals/peer-motion.md`.
- Textos en `lib/copy.ts`.

## Pendiente / integración con el SDK

1. Cuando el SDK agregue `peer.motion`, cambiar `MotionClient` por la `BeepBeepSession` del SDK (mismo `peerId` que en las Rounds) y borrar el relay de `server.mjs`.
2. Pasar `round.result.distances` a `RelaySource`: el solver ya ubica los dispositivos en cuanto hay distancias.
