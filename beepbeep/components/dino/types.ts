import type { DinoEmoteKind, DinoMood, DinoSpecies, EdgeSide } from "@/lib/motion/protocol";
import type { Pose } from "@/lib/motion/orientation";

export type { DinoEmoteKind, DinoMood, DinoSpecies, EdgeSide };

/** Base pixel-art grid: 12 x 18 tiles of 16x16 px = 192 x 288 logical px (classic 2:3 phone). */
export const TILE_SIZE = 16;
export const GRID_COLS = 12;
export const GRID_ROWS = 18;
export const WORLD_W = GRID_COLS * TILE_SIZE; // 192
export const WORLD_H = GRID_ROWS * TILE_SIZE; // 288

/** Acoustic / spatial distance thresholds (cm) with hysteresis so states never flicker. */
export const CURIOUS_DIST_CM = 56;
export const DOCK_DIST_CM = 18;
export const UNDOCK_DIST_CM = 26;

export interface SpeciesInfo {
  id: DinoSpecies;
  defaultName: string;
  label: string;
  trait: string;
  accent: string;
  accentDark: string;
  spriteFile: string;
  chestCol: number; // col 4..8 in Props.png
  keyPos: { col: number; row: number };
  voiceHz: number;
}

export const SPECIES_LIST: DinoSpecies[] = ["doux", "mort", "tard", "vita"];

export const SPECIES_CATALOG: Record<DinoSpecies, SpeciesInfo> = {
  doux: {
    id: "doux",
    defaultName: "Doux",
    label: "Azul",
    trait: "Explorador",
    accent: "#4da6ff",
    accentDark: "#1d4ed8",
    spriteFile: "/dino/dino-doux.png",
    chestCol: 4,
    keyPos: { col: 4, row: 5 },
    voiceHz: 510,
  },
  mort: {
    id: "mort",
    defaultName: "Mort",
    label: "Rojo",
    trait: "Chispa",
    accent: "#f87171",
    accentDark: "#b91c1c",
    spriteFile: "/dino/dino-mort.png",
    chestCol: 6,
    keyPos: { col: 4, row: 4 },
    voiceHz: 630,
  },
  tard: {
    id: "tard",
    defaultName: "Tard",
    label: "Dorado",
    trait: "Charlatán",
    accent: "#fbbf24",
    accentDark: "#b45309",
    spriteFile: "/dino/dino-tard.png",
    chestCol: 7,
    keyPos: { col: 6, row: 5 },
    voiceHz: 570,
  },
  vita: {
    id: "vita",
    defaultName: "Vita",
    label: "Verde",
    trait: "Tranqui",
    accent: "#4ade80",
    accentDark: "#15803d",
    spriteFile: "/dino/dino-vita.png",
    chestCol: 5,
    keyPos: { col: 6, row: 4 },
    voiceHz: 440,
  },
};

export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function speciesForPeer(peerId: string, indexHint?: number): DinoSpecies {
  if (typeof indexHint === "number") {
    return SPECIES_LIST[((indexHint % SPECIES_LIST.length) + SPECIES_LIST.length) % SPECIES_LIST.length];
  }
  return SPECIES_LIST[hashString(peerId) % SPECIES_LIST.length];
}

export function oppositeEdge(edge: EdgeSide): EdgeSide {
  switch (edge) {
    case "left":
      return "right";
    case "right":
      return "left";
    case "top":
      return "bottom";
    case "bottom":
      return "top";
  }
}

/** Real (or simulated) sensor telemetry fed into a phone's Tamagotchi meadow every frame. */
export interface PhoneTelemetryInput {
  pitchDeg: number;
  rollDeg: number;
  headingDeg: number;
  pose: Pose;
  accel: number | null;
  rotationRate: number | null;
  battery: number | null;
  platform: string | null;
  hz: number;
}

export const IDLE_TELEMETRY: PhoneTelemetryInput = {
  pitchDeg: 0,
  rollDeg: 0,
  headingDeg: 0,
  pose: "face-up",
  accel: null,
  rotationRate: null,
  battery: 0.86,
  platform: null,
  hz: 0,
};

export type ProximityPhase = "far" | "curious" | "docked";

export interface NeighborLink {
  peerId: string;
  label: string;
  dinoName: string;
  species: DinoSpecies;
  distCm: number;
  edge: EdgeSide;
  phase: ProximityPhase;
  battery: number | null;
  platform: string | null;
}

export type DinoAnim = "idle" | "walk" | "kick" | "hurt" | "crouch" | "dash";

export type DinoAiState =
  | "wander"
  | "idle"
  | "chase_item"
  | "curious_edge"
  | "crossing_out"
  | "away"
  | "crossing_in"
  | "hangout"
  | "returning_out"
  | "sleeping"
  | "dizzy"
  | "tilted_slide"
  | "celebrate";

export interface DinoEntity {
  id: string;
  ownerPeerId: string;
  species: DinoSpecies;
  name: string;
  isVisitor: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  facing: 1 | -1;
  anim: DinoAnim;
  animTime: number;
  hopZ: number;
  hopVz: number;
  aiState: DinoAiState;
  stateTimer: number;
  speech: { text: string; ttl: number } | null;
  emote: { kind: DinoEmoteKind; ttl: number } | null;
  /** If crossing or returning, which edge it uses. */
  portalEdge: EdgeSide | null;
  portalLane: number;
  /** If visiting away, who it is visiting. */
  visitingPeerId: string | null;
  visitingLabel: string | null;
  /** If a visitor, optional extra info for dynamic dialogue. */
  fromBattery: number | null;
  fromPlatform: string | null;
  /** Countdown before returning automatically or next chatter turn. */
  hangoutTime: number;
  petCooldown: number;
  /** Guards against firing cross-bezel transfer callbacks more than once per crossing. */
  crossFired?: boolean;
}

export interface MeadowProp {
  id: string;
  kind: "tree_round" | "tree_pine" | "bush" | "rock" | "chest" | "key";
  /** Top-left tile coordinates in the 12x18 grid. */
  tx: number;
  ty: number;
  /** Pixel center for Y-sorting and tap hit-testing. */
  cx: number;
  cy: number;
  /** For chests: whether currently open, and which species color (col 4..8). */
  open?: boolean;
  chestCol?: number;
  keyCol?: number;
  keyRow?: number;
  shakeTimer: number;
}

export interface CollectibleItem {
  id: string;
  kind: "coin" | "berry";
  x: number;
  y: number;
  vx: number;
  vy: number;
  z: number;
  vz: number;
  ttl: number;
  bobPhase: number;
}

export interface MeadowParticle {
  kind: "heart" | "sparkle" | "leaf" | "splash" | "star" | "zzz" | "music" | "coin_pop" | "footstep";
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color?: string;
}

export interface RippleWave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
  kind: "chirp" | "tap" | "water";
}

export interface Butterfly {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  color: string;
}

export interface HangoutTurn {
  speaker: "visitor" | "host";
  text: string;
  emote?: DinoEmoteKind;
  kick?: boolean;
}

export interface HangoutSession {
  visitorId: string;
  turns: HangoutTurn[];
  turnIndex: number;
  nextTurnTimer: number;
  openedChest: boolean;
}

export interface MeadowWorld {
  peerId: string;
  phoneLabel: string;
  seed: number;
  /** 12x18 grass variant index (0..9) for each tile. */
  grassGrid: number[];
  /** Pond bounding rect in tiles (3x3). */
  pond: { tx: number; ty: number; w: number; h: number; pebbles: { tx: number; ty: number; variant: number }[] };
  /** Raised grassy hill plateau in tiles (3x3). */
  hill: { tx: number; ty: number; w: number; h: number };
  /** Decorative fence nook in tiles (3x2 or 3x3). */
  fence: { tx: number; ty: number; w: number; h: number };
  props: MeadowProp[];
  items: CollectibleItem[];
  particles: MeadowParticle[];
  ripples: RippleWave[];
  butterflies: Butterfly[];
  homeDino: DinoEntity;
  visitors: DinoEntity[];
  hangout: HangoutSession | null;
  /** Active portal bridge on an edge (0..1 open progress). */
  portal: {
    edge: EdgeSide | null;
    lane: number; // 0.3..0.7
    openProgress: number;
    targetOpen: number;
    neighborName: string;
    neighborColor: string;
    distCm: number | null;
    mode: "none" | "curious" | "bridge";
  };
  /** Screen shake amplitude in logical pixels (from accelerometer earthquake!). */
  screenShake: number;
  /** Ambient darkness/sleep tint 0..1 (face-down or low battery). */
  nightTint: number;
  /** Tamagotchi stats. */
  stats: {
    happiness: number;
    energy: number;
    coins: number;
    visitsCount: number;
  };
  /** Internal cooldown timers. */
  time: number;
  lastShakeAt: number;
  lastSpinAt: number;
  lastLowBatteryYawnAt: number;
  wasFaceDown: boolean;
}
