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

## Ejemplos JSON

Estos son los mensajes que viajan **hoy** por el relay de dev (`wss://<host>/motion`). Los nombres `motion.join` y `motion.members` son solo del relay: en el SDK los reemplazan `session.join` y `session.state`. El que se propone agregar es `peer.motion`.

### Celular → server: unirse (relay; en el SDK sería `session.join` + `device`)

```json
{
  "type": "motion.join",
  "code": "K7PX2M",
  "peerId": "p_b9160cwh",
  "name": "Celu de Bauti",
  "role": "peer",
  "device": {
    "label": "Android 14 · Pixel 8",
    "userAgent": "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    "screen": { "w": 412, "h": 915, "dpr": 2.625 },
    "hasOrientation": true,
    "battery": 0.72
  }
}
```

El monitor se une igual, con `"role": "observer"` y `"device": null`.

### Celular → server: una muestra de Motion (20 por segundo)

```json
{
  "type": "peer.motion",
  "sample": {
    "orientation": { "alpha": 134.2, "beta": 87.5, "gamma": -12.3, "screenAngle": 0 },
    "accel": 0.4,
    "rotationRate": 18.6,
    "t": 1765000000123
  }
}
```

- `accel` y `rotationRate` son `null` si el navegador no expone `devicemotion`.
- El celular no manda su `peerId`: el server lo sabe por la conexión.

### Server → resto de la Session: Motion reenviado

```json
{
  "type": "peer.motion",
  "peerId": "p_b9160cwh",
  "sample": {
    "orientation": { "alpha": 134.2, "beta": 87.5, "gamma": -12.3, "screenAngle": 0 },
    "accel": 0.4,
    "rotationRate": 18.6,
    "t": 1765000000123
  }
}
```

Se manda a todos los miembros menos al emisor.

### Server → todos: miembros (relay; en el SDK sería `session.state` con `device` en cada `Peer`)

```json
{
  "type": "motion.members",
  "code": "K7PX2M",
  "members": [
    { "id": "p_monitor1", "name": "Monitor", "role": "observer", "status": "connected", "device": null },
    {
      "id": "p_b9160cwh",
      "name": "Celu de Bauti",
      "role": "peer",
      "status": "connected",
      "device": {
        "label": "Android 14 · Pixel 8",
        "userAgent": "Mozilla/5.0 (Linux; Android 14; Pixel 8) …",
        "screen": { "w": 412, "h": 915, "dpr": 2.625 },
        "hasOrientation": true,
        "battery": 0.72
      }
    },
    {
      "id": "p_k2m81xqa",
      "name": "iPhone de Ana",
      "role": "peer",
      "status": "disconnected",
      "device": {
        "label": "iPhone · iOS 18",
        "userAgent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) …",
        "screen": { "w": 390, "h": 844, "dpr": 3 },
        "hasOrientation": true,
        "battery": null
      }
    }
  ]
}
```

Se manda cada vez que alguien entra, se reconecta, se cae (`"status": "disconnected"`, el lugar se guarda 60 s) o se va.

### Qué significan los ángulos

Son los del `DeviceOrientationEvent` del W3C, en grados. Con el celular acostado boca arriba y la parte de arriba apuntando al norte, los tres valen 0.

| Campo | Rango | Qué mide |
| --- | --- | --- |
| `alpha` | 0..360 | Giro sobre la pantalla (como una brújula). Cada celular tiene su propio cero. |
| `beta` | -180..180 | Inclinación adelante/atrás. 90 = parado mirándote; ±180 = boca abajo. |
| `gamma` | -90..90 | Inclinación a los costados. Positivo = borde derecho hacia abajo. |
| `screenAngle` | 0, 90, 180, 270 | Rotación de la pantalla (vertical/horizontal), no del aparato. |

## Decisiones y motivos

- **El server no guarda ni valida contra estado**: solo reenvía. A 20 Hz por Peer el costo es chico, y el último valor alcanza.
- **Rate lo decide el cliente** (la web manda a 20 Hz y el monitor interpola). El server podría descartar si un Peer pasa de ~60 Hz.
- **No interfiere con las Rounds**: es tráfico WebSocket, no audio. ADR-0002 no cambia.

## Qué tiene que pasar en la web cuando esté

Reemplazar el relay de `beepbeep/server.mjs` por la `BeepBeepSession` del SDK. Cambia una sola capa (`useMotionSession`); la escena 3D y el panel no se tocan.
