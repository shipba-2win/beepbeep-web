import { z } from "zod";

/**
 * Wire messages for Motion (device orientation + movement) streaming.
 *
 * The data now flows through beepbeep-server (`/ws`): `peer.motion`, `device` and `session.state`
 * are server messages (see MotionClient.ts for the wire adapter). The `dino.*` and `room.distance`
 * payloads below are NOT carried by the server and are local no-ops.
 */

/** BeepBeep server WebSocket path (see beepbeep-server docs/frontend-migration.md). */
export const MOTION_PATH = "/ws";

/**
 * The web server's own relay for what beepbeep-server does not carry: `dino.state`, `dino.event`,
 * `room.distance` and bump detection. Same origin as the pages (server.mjs), so no extra tunnel.
 */
export const DINO_PATH = "/dino-relay";

/** Same alphabet as @beepbeep/protocol's SessionCode. */
export const SESSION_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const SessionCode = z.string().regex(/^[A-HJ-NP-Z2-9]{6}$/);
export type SessionCode = z.infer<typeof SessionCode>;

export const PeerId = z.string().min(1).max(64);
export type PeerId = z.infer<typeof PeerId>;

/** Static facts about a device, sent once when joining. */
export const DeviceInfo = z.object({
  /** Best-effort model/platform label, e.g. "iPhone" or "Android 14 · Pixel 8". */
  label: z.string().max(80),
  userAgent: z.string().max(400),
  screen: z.object({ w: z.number(), h: z.number(), dpr: z.number() }),
  /** Whether the browser fires deviceorientation with real values. */
  hasOrientation: z.boolean(),
  /** 0..1, when the Battery API is available (Android Chrome). */
  battery: z.number().min(0).max(1).nullable(),
});
export type DeviceInfo = z.infer<typeof DeviceInfo>;

/**
 * One orientation sample, as the W3C DeviceOrientationEvent gives it (degrees):
 * alpha = rotation around Z (0..360), beta = front/back tilt (-180..180),
 * gamma = left/right tilt (-90..90). `screenAngle` is screen.orientation.angle.
 */
export const Orientation = z.object({
  alpha: z.number(),
  beta: z.number(),
  gamma: z.number(),
  screenAngle: z.number(),
});
export type Orientation = z.infer<typeof Orientation>;

/** One Motion sample from a Peer. */
export const MotionSample = z.object({
  orientation: Orientation,
  /** Acceleration magnitude without gravity, m/s², when available. */
  accel: z.number().min(0).nullable(),
  /** Rotation rate magnitude, deg/s, when available. */
  rotationRate: z.number().min(0).nullable(),
  /** Sender clock, ms since epoch. */
  t: z.number(),
});
export type MotionSample = z.infer<typeof MotionSample>;

export const MemberRole = z.enum(["peer", "observer"]);
export type MemberRole = z.infer<typeof MemberRole>;

export const MemberStatus = z.enum(["connected", "ready", "disconnected"]);
export type MemberStatus = z.infer<typeof MemberStatus>;

export const Member = z.object({
  id: PeerId,
  name: z.string().min(1).max(40),
  role: MemberRole,
  status: MemberStatus,
  device: DeviceInfo.nullable(),
});
export type Member = z.infer<typeof Member>;

// --- Dino Tamagotchi sync payloads -------------------------------------------

export const DinoSpecies = z.enum(["doux", "mort", "tard", "vita"]);
export type DinoSpecies = z.infer<typeof DinoSpecies>;

export const EdgeSide = z.enum(["left", "right", "top", "bottom"]);
export type EdgeSide = z.infer<typeof EdgeSide>;

export const DinoEmoteKind = z.enum(["heart", "exclaim", "question", "music", "zzz", "star", "wave", "coin"]);
export type DinoEmoteKind = z.infer<typeof DinoEmoteKind>;

export const DinoMood = z.enum(["happy", "curious", "excited", "sleepy", "dizzy", "chatting"]);
export type DinoMood = z.infer<typeof DinoMood>;

export const DinoStatePayload = z.object({
  species: DinoSpecies,
  dinoName: z.string().min(1).max(32),
  mood: DinoMood,
  coins: z.number().int().min(0),
  energy: z.number().min(0).max(100),
  happiness: z.number().min(0).max(100),
  visitingPeerId: PeerId.nullable(),
});
export type DinoStatePayload = z.infer<typeof DinoStatePayload>;

export const DinoEventAction = z.enum([
  "curious",
  "visit_start",
  "visit_arrive",
  "visit_return",
  "chat",
  "emote",
  "snack",
  "bump",
  "chirp",
]);
export type DinoEventAction = z.infer<typeof DinoEventAction>;

export const DinoEventPayload = z.object({
  action: DinoEventAction,
  targetPeerId: PeerId.nullable(),
  species: DinoSpecies,
  dinoName: z.string().min(1).max(32),
  exitEdge: EdgeSide.optional(),
  enterEdge: EdgeSide.optional(),
  laneRatio: z.number().min(0.15).max(0.85).optional(),
  text: z.string().max(120).optional(),
  emote: DinoEmoteKind.optional(),
  distCm: z.number().min(0).optional(),
});
export type DinoEventPayload = z.infer<typeof DinoEventPayload>;

export const RoomDistancePayload = z.object({
  a: PeerId,
  b: PeerId,
  cm: z.number().min(0).nullable(),
  angleDeg: z.number().optional(),
});
export type RoomDistancePayload = z.infer<typeof RoomDistancePayload>;

// --- client -> server --------------------------------------------------------

export const MotionJoinMessage = z.object({
  type: z.literal("motion.join"),
  code: SessionCode,
  /** Stable per tab (sessionStorage) so a reconnect or reload keeps the same seat. */
  peerId: PeerId,
  name: z.string().min(1).max(40),
  role: MemberRole,
  device: DeviceInfo.nullable(),
});

export const PeerMotionClientMessage = z.object({
  type: z.literal("peer.motion"),
  sample: MotionSample,
});

export const DinoStateClientMessage = z.object({
  type: z.literal("dino.state"),
  state: DinoStatePayload,
});

export const DinoEventClientMessage = z.object({
  type: z.literal("dino.event"),
  event: DinoEventPayload,
});

export const RoomDistanceClientMessage = z.object({
  type: z.literal("room.distance"),
  distance: RoomDistancePayload,
});

export const MotionClientMessage = z.discriminatedUnion("type", [
  MotionJoinMessage,
  PeerMotionClientMessage,
  DinoStateClientMessage,
  DinoEventClientMessage,
  RoomDistanceClientMessage,
]);
export type MotionClientMessage = z.infer<typeof MotionClientMessage>;

// --- server -> client --------------------------------------------------------

export const MotionMembersMessage = z.object({
  type: z.literal("motion.members"),
  code: SessionCode,
  members: z.array(Member),
});

export const PeerMotionServerMessage = z.object({
  type: z.literal("peer.motion"),
  peerId: PeerId,
  sample: MotionSample,
});

export const DinoStateServerMessage = z.object({
  type: z.literal("dino.state"),
  peerId: PeerId,
  state: DinoStatePayload,
});

export const DinoEventServerMessage = z.object({
  type: z.literal("dino.event"),
  peerId: PeerId,
  event: DinoEventPayload,
});

export const RoomDistanceServerMessage = z.object({
  type: z.literal("room.distance"),
  distance: RoomDistancePayload,
});

export const MotionServerMessage = z.discriminatedUnion("type", [
  MotionMembersMessage,
  PeerMotionServerMessage,
  DinoStateServerMessage,
  DinoEventServerMessage,
  RoomDistanceServerMessage,
]);
export type MotionServerMessage = z.infer<typeof MotionServerMessage>;

export function parseMotionServerMessage(raw: string): MotionServerMessage | null {
  try {
    const parsed = MotionServerMessage.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function randomSessionCode(): SessionCode {
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += SESSION_CODE_ALPHABET[Math.floor(Math.random() * SESSION_CODE_ALPHABET.length)];
  }
  return code;
}
