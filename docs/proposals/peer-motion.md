# Propuesta para `@beepbeep/protocol`: Motion (`peer.motion`)

**Para:** equipo SDK · **De:** web · **Estado:** propuesta, la web ya la usa contra un relay de dev

## Problema

El monitor web tiene que mostrar en vivo cómo está orientado cada **Peer** (si se da vuelta, rota, se sacude). El protocolo actual no tiene ningún mensaje para eso. Sin él, la web tiene que levantar su propio WebSocket aparte, con otro `peerId`, y no puede cruzar esos datos con las **Rounds**.

## Propuesta

Término nuevo para el `GLOSSARY.md`:

> **Motion**: muestra de orientación (alpha/beta/gamma del `DeviceOrientationEvent`) y movimiento (magnitud de aceleración y de rotación) que un **Peer** transmite de forma continua; el server la reenvía a los demás miembros de la **Session** sin guardarla.

Schemas (zod, mismo estilo que `messages.ts`; ya existen en la web en `beepbeep/lib/motion/protocol.ts`):

```ts
export const MotionSample = z.object({
  orientation: z.object({
    alpha: z.number(), // 0..360
    beta: z.number(),  // -180..180
    gamma: z.number(), // -90..90
    screenAngle: z.number(), // screen.orientation.angle
  }),
  accel: z.number().min(0).nullable(),        // m/s², sin gravedad
  rotationRate: z.number().min(0).nullable(), // °/s
  t: z.number(),                              // reloj del emisor, ms
});

// client -> server (solo role "peer"; Observer -> error "forbidden")
export const PeerMotionMessage = msg("peer.motion", { sample: MotionSample });

// server -> todos los demás miembros de la Session
export const PeerMotionBroadcast = msg("peer.motion", { peerId: PeerId, sample: MotionSample });
```

Info de dispositivo: agregar a `Peer` un campo opcional `device` (`label`, `userAgent`, `screen {w,h,dpr}`, `hasOrientation`, `battery`), mandado en `session.join` / `session.create` o en `peer.ready`.

SDK: `session.sendMotion(sample)` y el evento `session.on("motion", ({ peerId, sample }) => …)`.

## Decisiones y motivos

- **El server no guarda ni valida contra estado**: solo reenvía. A 20 Hz por Peer el costo es chico, y el último valor alcanza.
- **Rate lo decide el cliente** (la web manda a 20 Hz y el monitor interpola). El server podría descartar si un Peer pasa de ~60 Hz.
- **No interfiere con las Rounds**: es tráfico WebSocket, no audio. ADR-0002 no cambia.

## Qué tiene que pasar en la web cuando esté

Reemplazar el relay de `beepbeep/server.mjs` por la `BeepBeepSession` del SDK. Cambia una sola capa (`useMotionSession`); la escena 3D y el panel no se tocan.
