# BeepBeep web

Monitor en vivo de los celulares de una **Session**: estado de conexión, info del dispositivo y su orientación en 3D (giroscopio).

## Correr

```sh
npm install
npm run dev        # Next + relay WebSocket /motion en http://localhost:3000
npm test           # vitest: solver + matemática de orientación
npm run typecheck
npm run lint
```

| Ruta | Qué es |
| --- | --- |
| `/` | Inicio: unirse a una sesión por código |
| `/s/K7PX2M` | **Mapa** de la sesión: celulares reales a tamaño real, con su giroscopio y su estado. "Copiar link para celulares" copia el link de `/phone`. |
| `/s/DEMO42` | El mismo mapa con el simulador (panel "Simulador"). |
| `/monitor` | Crea una sesión (código de 6 letras) y muestra los celulares en 3D + panel de estado. QR para unirse. |
| `/monitor?code=K7PX2M` | Monitor de una sesión existente (se pueden abrir varios). |
| `/monitor?mock=4` | Monitor con 4 celulares simulados, sin server ni celulares. |
| `/phone?code=K7PX2M` | Lo abre el celular: pide permiso al giroscopio y transmite a 20 Hz. |

## Probar con celulares reales

Los sensores (`deviceorientation`) **solo funcionan con HTTPS**. `http://192.168.x.x` no alcanza. Lo más rápido es un túnel:

```sh
npm run dev
# en otra terminal (sin cuenta):
npx cloudflared tunnel --url http://localhost:3000
```

Abrí `https://<algo>.trycloudflare.com/s/<CÓDIGO>` (mapa) o `/monitor` (debug, con QR) en la laptop, y en cada celular `/phone?code=<CÓDIGO>`. La página y el WebSocket van por el mismo puerto, así que alcanza con un solo túnel. `next.config.ts` ya permite `*.trycloudflare.com` y ngrok.

- **iPhone**: al tocar "Empezar" pide permiso de movimiento. Hay que aceptarlo, si no no llegan datos.
- La pantalla tiene que quedar prendida (se pide Wake Lock); si el celular se bloquea, el monitor lo marca "Sin datos".
- "Ignorar brújula" pone el yaw (alpha) en 0: sirve porque cada celular tiene su propio norte.

## Cómo está armado

- `lib/motion/protocol.ts`: mensajes de Motion (zod). **Temporal**: el protocolo del SDK todavía no tiene orientación. Ver `../docs/proposals/peer-motion.md`.
- `server.mjs`: server de dev = Next + relay en memoria en `/motion` (sesiones por código, el asiento se guarda 60 s al desconectarse, heartbeat cada 15 s).
- `lib/motion/useMotionSession.ts`: hook con reconexión con backoff (`connecting` / `connected` / `reconnecting` / `closed`, los mismos nombres que `ConnectionState` del SDK) y modo `mock`.
- `lib/motion/orientation.ts`: alpha/beta/gamma → cuaternión y pose ("Boca arriba", "De pie", …). Con tests.
- `lib/motion/relaySource.ts`: `RangingSource` que alimenta el mapa con los celulares reales del relay (sin distancias hasta que el SDK mande Rounds).
- `components/scene/DeviceModel.tsx`: el celular del mapa (pantalla de color, notch, cámara, anillo, tiembla al sacudirlo), a tamaño real.
- `components/motion/PhoneScene.tsx` (solo `/monitor`): escena three.js / react-three-fiber; cada celular interpola (slerp) entre muestras y "tiembla" cuando hay aceleración.

## Pendiente / integración con el SDK

1. Cuando el SDK agregue `peer.motion`, cambiar `useMotionSession` para usar la `BeepBeepSession` del SDK (mismo `peerId` que en las Rounds) y borrar el relay de `server.mjs`.
2. Usar `round.result.distances` para ubicar los celulares en la escena (hoy están en círculo).
