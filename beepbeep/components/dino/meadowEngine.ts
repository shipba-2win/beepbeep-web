import { dinoAudio } from "./audio";
import { buildHangoutScript, randomCuriousLine, randomSensorLine } from "./dialogue";
import { GRASS_FLOOR_TILES } from "./sprites";
import {
  GRID_COLS,
  GRID_ROWS,
  SPECIES_CATALOG,
  TILE_SIZE,
  WORLD_H,
  WORLD_W,
  hashString,
  type Butterfly,
  type DinoEmoteKind,
  type DinoEntity,
  type DinoMood,
  type DinoSpecies,
  type EdgeSide,
  type MeadowProp,
  type MeadowWorld,
  type NeighborLink,
  type PhoneTelemetryInput,
} from "./types";

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface MeadowCallbacks {
  /** Fired right as homeDino crosses the bezel edge so the target phone spawns it seamlessly. */
  onHomeCrossedOut?: (info: {
    targetPeerId: string;
    exitEdge: EdgeSide;
    laneRatio: number;
    species: DinoSpecies;
    dinoName: string;
  }) => void;
  /** Fired right as a visitor exits the bezel on its way back to its home phone. */
  onVisitorReturnedOut?: (info: {
    visitorPeerId: string;
    exitEdge: EdgeSide;
    laneRatio: number;
  }) => void;
  /** Fired when user interacts (pet/snack/chest/chirp) for optional sound or network broadcast. */
  onUserInteraction?: (kind: "pet" | "snack" | "chest" | "chirp" | "water") => void;
}

export function createMeadowWorld(opts: {
  peerId: string;
  phoneLabel: string;
  species: DinoSpecies;
  dinoName?: string;
}): MeadowWorld {
  const seed = hashString(`${opts.peerId}:${opts.species}`);
  const rng = mulberry32(seed);
  const mirrorX = (seed & 1) === 1;
  const spec = SPECIES_CATALOG[opts.species];
  const dinoName = opts.dinoName || spec.defaultName;

  // Seeded grass + wildflowers across 12x18 grid
  const grassGrid: number[] = [];
  for (let i = 0; i < GRID_COLS * GRID_ROWS; i++) {
    const r = rng();
    if (r < 0.56) grassGrid.push(0); // clean lush grass
    else if (r < 0.8) grassGrid.push(3 + Math.floor(rng() * 3)); // subtle tufts
    else grassGrid.push(Math.floor(rng() * GRASS_FLOOR_TILES.length)); // wildflowers
  }

  // Asymmetric but always open-center layout (rows 7..10 & cols 4..7 clear!)
  const hill = { tx: mirrorX ? 7 : 2, ty: 2, w: 3, h: 3 };
  const pond = {
    tx: mirrorX ? 2 : 7,
    ty: 12,
    w: 3,
    h: 3,
    // Keep pebble strictly on the interior water tile (1, 1) so the white shoreline corners stay intact.
    pebbles: [{ tx: (mirrorX ? 2 : 7) + 1, ty: 13, variant: Math.floor(rng() * 4) }],
  };
  const fence = { tx: mirrorX ? 7 : 2, ty: 13, w: 3, h: 2 };

  const props: MeadowProp[] = [];
  const addProp = (p: Omit<MeadowProp, "shakeTimer">) => props.push({ ...p, shakeTimer: 0 });

  // Interactive treasure chest resting on the grassy hill terrace
  addProp({
    id: "chest-main",
    kind: "chest",
    tx: hill.tx + 1,
    ty: hill.ty + 1,
    cx: (hill.tx + 1.5) * TILE_SIZE,
    cy: (hill.ty + 1.5) * TILE_SIZE,
    open: false,
    chestCol: spec.chestCol,
  });

  // Opposite top quadrant trees
  const treeZoneX = mirrorX ? 2 : 8;
  addProp({
    id: "tree-1",
    kind: "tree_round",
    tx: treeZoneX,
    ty: 2,
    cx: (treeZoneX + 1) * TILE_SIZE,
    cy: 3.6 * TILE_SIZE,
  });
  addProp({
    id: "tree-2",
    kind: "tree_pine",
    tx: mirrorX ? 4 : 7,
    ty: 3,
    cx: (mirrorX ? 5 : 8) * TILE_SIZE,
    cy: 4.6 * TILE_SIZE,
  });

  // Decorative bushes & rocks tucked cleanly near corners/fence/pond
  addProp({
    id: "bush-1",
    kind: "bush",
    tx: mirrorX ? 1 : 10,
    ty: 5,
    cx: (mirrorX ? 1.5 : 10.5) * TILE_SIZE,
    cy: 5.5 * TILE_SIZE,
  });
  addProp({
    id: "bush-2",
    kind: "bush",
    tx: mirrorX ? 9 : 2,
    ty: 11,
    cx: (mirrorX ? 9.5 : 2.5) * TILE_SIZE,
    cy: 11.5 * TILE_SIZE,
  });
  addProp({
    id: "rock-1",
    kind: "rock",
    tx: pond.tx + (mirrorX ? 3 : -1),
    ty: pond.ty + 2,
    cx: (pond.tx + (mirrorX ? 3.5 : -0.5)) * TILE_SIZE,
    cy: (pond.ty + 2.5) * TILE_SIZE,
  });
  // Shiny key inside the wooden fence garden
  addProp({
    id: "key-1",
    kind: "key",
    tx: fence.tx + 1,
    ty: fence.ty + 1,
    cx: (fence.tx + 1.5) * TILE_SIZE,
    cy: (fence.ty + 1.5) * TILE_SIZE,
    keyCol: spec.keyPos.col,
    keyRow: spec.keyPos.row,
  });

  const butterflies: Butterfly[] = [
    { x: 52 + rng() * 90, y: 78 + rng() * 120, vx: 12, vy: 6, phase: rng() * 6, color: "#fef08a" },
    { x: 40 + rng() * 110, y: 120 + rng() * 110, vx: -10, vy: 8, phase: rng() * 6, color: "#f9a8d4" },
  ];

  const homeDino: DinoEntity = {
    id: `dino_${opts.peerId}`,
    ownerPeerId: opts.peerId,
    species: opts.species,
    name: dinoName,
    isVisitor: false,
    x: WORLD_W * 0.5,
    y: WORLD_H * 0.52,
    vx: 0,
    vy: 0,
    targetX: WORLD_W * 0.5,
    targetY: WORLD_H * 0.52,
    facing: mirrorX ? -1 : 1,
    anim: "idle",
    animTime: 0,
    hopZ: 0,
    hopVz: 0,
    aiState: "idle",
    stateTimer: 1.4,
    speech: null,
    emote: null,
    portalEdge: null,
    portalLane: 0.5,
    visitingPeerId: null,
    visitingLabel: null,
    fromBattery: null,
    fromPlatform: null,
    hangoutTime: 0,
    petCooldown: 0,
  };

  return {
    peerId: opts.peerId,
    phoneLabel: opts.phoneLabel,
    seed,
    grassGrid,
    pond,
    hill,
    fence,
    props,
    items: [],
    particles: [],
    ripples: [],
    butterflies,
    homeDino,
    visitors: [],
    hangout: null,
    portal: {
      edge: null,
      lane: 0.5,
      openProgress: 0,
      targetOpen: 0,
      neighborName: "",
      neighborColor: "#c6f135",
      distCm: null,
      mode: "none",
    },
    screenShake: 0,
    nightTint: 0,
    stats: {
      happiness: 84,
      energy: 90,
      coins: 3,
      visitsCount: 0,
    },
    time: 0,
    lastShakeAt: -10,
    lastSpinAt: -10,
    lastLowBatteryYawnAt: -10,
    wasFaceDown: false,
  };
}

/** Update dino species & chest theme without regenerating the whole meadow. */
export function setMeadowDinoSpecies(world: MeadowWorld, species: DinoSpecies, customName?: string) {
  const spec = SPECIES_CATALOG[species];
  world.homeDino.species = species;
  world.homeDino.name = customName ?? spec.defaultName;
  const chest = world.props.find((p) => p.kind === "chest");
  if (chest) chest.chestCol = spec.chestCol;
  const key = world.props.find((p) => p.kind === "key");
  if (key) {
    key.keyCol = spec.keyPos.col;
    key.keyRow = spec.keyPos.row;
  }
  hop(world.homeDino, 62);
  setEmote(world.homeDino, "star", 1.8);
  spawnBurst(world, world.homeDino.x, world.homeDino.y - 6, "sparkle", 8, spec.accent);
}

export function hop(d: DinoEntity, velocity = 58) {
  if (d.hopZ <= 1) d.hopVz = velocity;
}

export function setSpeech(d: DinoEntity, text: string, ttl = 3.1) {
  d.speech = { text, ttl };
}

export function setEmote(d: DinoEntity, kind: DinoEmoteKind, ttl = 2.0) {
  d.emote = { kind, ttl };
}

export function spawnBurst(
  world: MeadowWorld,
  x: number,
  y: number,
  kind: MeadowWorld["particles"][number]["kind"],
  count: number,
  color?: string,
) {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / Math.max(1, count) + (Math.random() - 0.5) * 0.5;
    const speed = 14 + Math.random() * 28;
    world.particles.push({
      kind,
      x: x + (Math.random() - 0.5) * 6,
      y: y + (Math.random() - 0.5) * 4,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 18,
      life: 0.75 + Math.random() * 0.45,
      maxLife: 1.2,
      color,
    });
  }
}

export function spawnCoinOrSnack(world: MeadowWorld, x: number, y: number, kind: "coin" | "berry" = "coin") {
  if (world.items.length >= 12) world.items.shift();
  world.items.push({
    id: `it_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind,
    x: clampWalkX(x),
    y: clampWalkY(y),
    vx: (Math.random() - 0.5) * 24,
    vy: (Math.random() - 0.5) * 18,
    z: 10,
    vz: 48,
    ttl: 28,
    bobPhase: Math.random() * Math.PI * 2,
  });
}

export function triggerChirpWave(world: MeadowWorld, playSound = true) {
  world.ripples.push({
    x: WORLD_W * 0.5,
    y: WORLD_H * 0.5,
    radius: 6,
    maxRadius: WORLD_H * 0.62,
    alpha: 0.95,
    color: "#c6f135",
    kind: "chirp",
  });
  const d = world.homeDino;
  if (d.aiState !== "away" && d.aiState !== "crossing_out" && d.aiState !== "sleeping") {
    hop(d, 56);
    setEmote(d, "music", 1.8);
    if (!d.speech) setSpeech(d, randomSensorLine("chirp"), 2.1);
  }
  for (const v of world.visitors) {
    hop(v, 52);
    setEmote(v, "music", 1.6);
  }
  if (playSound) dinoAudio.playChirp();
}

export function triggerEarthquake(world: MeadowWorld, playSound = true) {
  world.screenShake = Math.max(world.screenShake, 5.5);
  world.lastShakeAt = world.time;
  const d = world.homeDino;
  if (d.aiState !== "away" && d.aiState !== "crossing_out" && d.aiState !== "crossing_in") {
    d.aiState = "dizzy";
    d.stateTimer = 2.0;
    d.anim = "hurt";
    hop(d, 54);
    setEmote(d, "star", 2.0);
    setSpeech(d, randomSensorLine("shake"), 2.6);
    spawnBurst(world, d.x, d.y - 10, "star", 5, "#fbbf24");
  }
  // Shake all trees and pop a golden coin out of one!
  const trees = world.props.filter((p) => p.kind === "tree_round" || p.kind === "tree_pine");
  for (const t of trees) {
    t.shakeTimer = 0.6;
    spawnBurst(world, t.cx, t.cy - 14, "leaf", 4, "#4ade80");
  }
  if (trees.length > 0) {
    const t = trees[Math.floor(Math.random() * trees.length)];
    spawnCoinOrSnack(world, t.cx + (Math.random() - 0.5) * 18, t.cy + 14, "coin");
  }
  if (playSound) dinoAudio.playDizzy();
}

/** Command the home dino to dash off an edge and visit a docked neighbor phone. */
export function startHomeCrossOut(
  world: MeadowWorld,
  opts: { targetPeerId: string; targetLabel: string; exitEdge: EdgeSide; laneRatio?: number },
) {
  const d = world.homeDino;
  if (d.aiState === "crossing_out" || d.aiState === "away") return;
  const lane = opts.laneRatio ?? 0.5;
  d.aiState = "crossing_out";
  d.crossFired = false;
  d.portalEdge = opts.exitEdge;
  d.portalLane = lane;
  d.visitingPeerId = opts.targetPeerId;
  d.visitingLabel = opts.targetLabel;
  d.speech = { text: "¡Allá voy!", ttl: 1.4 };
  d.emote = { kind: "exclaim", ttl: 1.2 };
  world.portal.edge = opts.exitEdge;
  world.portal.lane = lane;
  world.portal.mode = "bridge";
  world.portal.targetOpen = 1;
  world.portal.neighborName = opts.targetLabel;
  hop(d, 50);
  dinoAudio.playPortalCross();
}

/** Bring the home dino back onto its screen from an edge after a visit. */
export function bringHomeBackIn(world: MeadowWorld, enterEdge: EdgeSide, laneRatio = 0.5) {
  const d = world.homeDino;
  const entry = edgeEntryPos(enterEdge, laneRatio, -10);
  d.x = entry.x;
  d.y = entry.y;
  d.targetX = WORLD_W * 0.5;
  d.targetY = WORLD_H * 0.52;
  d.aiState = "crossing_in";
  d.portalEdge = enterEdge;
  d.portalLane = laneRatio;
  d.visitingPeerId = null;
  d.visitingLabel = null;
  d.stateTimer = 0.9;
  d.speech = { text: "¡Volví a casa!", ttl: 2.4 };
  d.emote = { kind: "heart", ttl: 2.0 };
  world.portal.edge = enterEdge;
  world.portal.lane = laneRatio;
  world.portal.mode = "bridge";
  world.portal.targetOpen = 1;
  hop(d, 48);
  dinoAudio.playPortalCross();
}

/** Spawn a visiting dino running IN across the bridge from a neighbor phone! */
export function spawnVisitingDino(
  world: MeadowWorld,
  opts: {
    peerId: string;
    species: DinoSpecies;
    dinoName: string;
    enterEdge: EdgeSide;
    laneRatio?: number;
    fromBattery?: number | null;
    fromPlatform?: string | null;
    hostBattery?: number | null;
    hostPlatform?: string | null;
  },
) {
  // Prevent duplicate visitor from same peer
  if (world.visitors.some((v) => v.ownerPeerId === opts.peerId)) return;

  const lane = opts.laneRatio ?? 0.5;
  const spawn = edgeEntryPos(opts.enterEdge, lane, -10);
  const spec = SPECIES_CATALOG[opts.species];

  // Clear center stage for the dinos to face each other (fan out neatly for 2-3 visitors!)
  const idx = world.visitors.length;
  const hostSpotX = WORLD_W * 0.62;
  const hostSpotY = WORLD_H * 0.52;
  const visitorSpotX = WORLD_W * (idx === 0 ? 0.36 : idx === 1 ? 0.5 : 0.36);
  const visitorSpotY = WORLD_H * (idx === 0 ? 0.52 : idx === 1 ? 0.66 : 0.38);

  const visitor: DinoEntity = {
    id: `vis_${opts.peerId}`,
    ownerPeerId: opts.peerId,
    species: opts.species,
    name: opts.dinoName,
    isVisitor: true,
    x: spawn.x,
    y: spawn.y,
    vx: 0,
    vy: 0,
    targetX: visitorSpotX,
    targetY: visitorSpotY,
    facing: opts.enterEdge === "right" ? -1 : 1,
    anim: "dash",
    animTime: 0,
    hopZ: 0,
    hopVz: 0,
    aiState: "crossing_in",
    stateTimer: 1.4,
    speech: null,
    emote: { kind: "wave", ttl: 1.8 },
    portalEdge: opts.enterEdge,
    portalLane: lane,
    visitingPeerId: null,
    visitingLabel: null,
    fromBattery: opts.fromBattery ?? null,
    fromPlatform: opts.fromPlatform ?? null,
    hangoutTime: 0,
    petCooldown: 0,
  };

  world.visitors.push(visitor);
  world.stats.visitsCount += 1;
  world.stats.happiness = Math.min(100, world.stats.happiness + 14);
  world.portal.edge = opts.enterEdge;
  world.portal.lane = lane;
  world.portal.mode = "bridge";
  world.portal.targetOpen = 1;
  world.portal.neighborName = opts.dinoName;
  world.portal.neighborColor = spec.accent;

  // Position home dino to greet the newcomer!
  if (world.homeDino.aiState !== "away" && world.homeDino.aiState !== "crossing_out") {
    world.homeDino.aiState = "hangout";
    world.homeDino.targetX = hostSpotX;
    world.homeDino.targetY = hostSpotY;
    world.homeDino.stateTimer = 8;
    hop(world.homeDino, 56);
    setEmote(world.homeDino, "exclaim", 1.5);
  }

  // Build live personalized conversation script!
  const turns = buildHangoutScript({
    hostName: world.homeDino.name,
    hostSpecies: world.homeDino.species,
    hostBattery: opts.hostBattery ?? null,
    hostPlatform: opts.hostPlatform ?? null,
    visitorName: visitor.name,
    visitorSpecies: visitor.species,
    visitorBattery: opts.fromBattery ?? null,
    visitorPlatform: opts.fromPlatform ?? null,
  });

  world.hangout = {
    visitorId: visitor.id,
    turns,
    turnIndex: 0,
    nextTurnTimer: 0.9,
    openedChest: false,
  };

  spawnBurst(world, clampWalkX(spawn.x), clampWalkY(spawn.y), "sparkle", 8, spec.accent);
  dinoAudio.playPortalCross();
}

/** Send a visiting dino running back out across the bridge to its home phone. */
export function sendVisitorHome(world: MeadowWorld, visitorPeerId?: string) {
  const target = visitorPeerId
    ? world.visitors.find((v) => v.ownerPeerId === visitorPeerId)
    : world.visitors[0];
  if (!target || target.aiState === "returning_out") return;
  const exitEdge = target.portalEdge ?? world.portal.edge ?? "left";
  target.aiState = "returning_out";
  target.crossFired = false;
  target.portalEdge = exitEdge;
  target.speech = { text: randomSensorLine("return"), ttl: 1.6 };
  target.emote = { kind: "wave", ttl: 1.5 };
  world.portal.edge = exitEdge;
  world.portal.mode = "bridge";
  world.portal.targetOpen = 1;
  if (world.hangout?.visitorId === target.id) {
    world.hangout = null;
  }
  hop(target, 48);
  dinoAudio.playTalk(target.species);
}

/** Handle direct tap/click in logical meadow coordinates (0..WORLD_W, 0..WORLD_H). */
export function handleMeadowTap(
  world: MeadowWorld,
  wx: number,
  wy: number,
  callbacks?: MeadowCallbacks,
): "dino" | "chest" | "tree" | "pond" | "grass" {
  // 1. Check dinos (visitors first, then home dino)
  const candidates = [...world.visitors, ...(world.homeDino.aiState !== "away" ? [world.homeDino] : [])];
  for (const d of candidates) {
    if (Math.hypot(wx - d.x, wy - (d.y - 4)) <= 20) {
      hop(d, 68);
      d.anim = "kick";
      d.stateTimer = Math.max(d.stateTimer, 0.8);
      setEmote(d, "heart", 2.0);
      setSpeech(d, randomSensorLine("pet"), 2.4);
      world.stats.happiness = Math.min(100, world.stats.happiness + 6);
      spawnBurst(world, d.x, d.y - 10, "heart", 5, "#fb7185");
      dinoAudio.playPet(d.species);
      callbacks?.onUserInteraction?.("pet");
      return "dino";
    }
  }

  // 2. Check interactive treasure chest
  const chest = world.props.find((p) => p.kind === "chest");
  if (chest && Math.hypot(wx - chest.cx, wy - chest.cy) <= 18) {
    chest.open = !chest.open;
    chest.shakeTimer = 0.4;
    if (chest.open) {
      world.stats.coins += 3;
      spawnBurst(world, chest.cx, chest.cy - 6, "coin_pop", 6, "#fbbf24");
      spawnCoinOrSnack(world, chest.cx + (Math.random() - 0.5) * 22, chest.cy + 20, "coin");
      if (world.homeDino.aiState !== "away") {
        hop(world.homeDino, 62);
        setSpeech(world.homeDino, randomSensorLine("chest"), 2.6);
        setEmote(world.homeDino, "coin", 2.0);
      }
      dinoAudio.playChest();
    } else {
      dinoAudio.playTapGrass();
    }
    callbacks?.onUserInteraction?.("chest");
    return "chest";
  }

  // 3. Check trees (shake leaves & drop a berry snack!)
  for (const p of world.props) {
    if ((p.kind === "tree_round" || p.kind === "tree_pine") && Math.hypot(wx - p.cx, wy - (p.cy - 10)) <= 20) {
      p.shakeTimer = 0.5;
      spawnBurst(world, p.cx, p.cy - 14, "leaf", 6, "#4ade80");
      spawnCoinOrSnack(world, p.cx + (Math.random() - 0.5) * 18, p.cy + 14, "berry");
      dinoAudio.playTapGrass();
      callbacks?.onUserInteraction?.("snack");
      return "tree";
    }
  }

  // 4. Check pond (splash ripples!)
  const px0 = world.pond.tx * TILE_SIZE;
  const py0 = world.pond.ty * TILE_SIZE;
  if (wx >= px0 && wx <= px0 + world.pond.w * TILE_SIZE && wy >= py0 && wy <= py0 + world.pond.h * TILE_SIZE) {
    world.ripples.push({ x: wx, y: wy, radius: 2, maxRadius: 22, alpha: 0.9, color: "#e0f2fe", kind: "water" });
    spawnBurst(world, wx, wy, "splash", 5, "#bae6fd");
    dinoAudio.playWaterSplash();
    callbacks?.onUserInteraction?.("water");
    return "pond";
  }

  // 5. Grass tap: drop a golden berry/snack + invite dino over!
  const tx = clampWalkX(wx);
  const ty = clampWalkY(wy);
  world.ripples.push({ x: tx, y: ty, radius: 2, maxRadius: 18, alpha: 0.75, color: "#fef08a", kind: "tap" });
  spawnCoinOrSnack(world, tx, ty, Math.random() < 0.55 ? "berry" : "coin");
  if (world.homeDino.aiState === "idle" || world.homeDino.aiState === "wander") {
    world.homeDino.targetX = tx;
    world.homeDino.targetY = ty;
    world.homeDino.aiState = "chase_item";
  }
  dinoAudio.playTapGrass();
  callbacks?.onUserInteraction?.("snack");
  return "grass";
}

/** Feed a snack directly into the center clearing (toolbar action). */
export function dropSnackForDino(world: MeadowWorld) {
  const x = WORLD_W * (0.32 + Math.random() * 0.36);
  const y = WORLD_H * (0.42 + Math.random() * 0.22);
  spawnCoinOrSnack(world, x, y, "berry");
  world.ripples.push({ x, y, radius: 2, maxRadius: 18, alpha: 0.85, color: "#fbbf24", kind: "tap" });
  dinoAudio.playTapGrass();
}

/** Pet the home dino directly (toolbar action). */
export function petHomeDino(world: MeadowWorld) {
  const d = world.homeDino;
  if (d.aiState === "away") return;
  hop(d, 70);
  d.anim = "kick";
  d.stateTimer = 0.9;
  setEmote(d, "heart", 2.0);
  setSpeech(d, randomSensorLine("pet"), 2.4);
  world.stats.happiness = Math.min(100, world.stats.happiness + 8);
  spawnBurst(world, d.x, d.y - 10, "heart", 6, "#fb7185");
  dinoAudio.playPet(d.species);
}

/** Current summarized mood for WebSocket state sync & HUD badges. */
export function getDinoMood(world: MeadowWorld): DinoMood {
  const d = world.homeDino;
  if (d.aiState === "sleeping") return "sleepy";
  if (d.aiState === "dizzy") return "dizzy";
  if (world.visitors.length > 0 || d.aiState === "hangout") return "chatting";
  if (d.aiState === "curious_edge") return "curious";
  if (d.aiState === "crossing_out" || d.aiState === "crossing_in" || d.aiState === "celebrate") return "excited";
  return "happy";
}

/** Advance the entire meadow simulation by `dt` seconds. */
export function stepMeadow(
  world: MeadowWorld,
  rawDt: number,
  telemetry: PhoneTelemetryInput,
  neighbor: NeighborLink | null,
  callbacks?: MeadowCallbacks,
) {
  const dt = Math.min(0.05, Math.max(0.001, rawDt));
  world.time += dt;

  // Decay screen shake & prop shake
  world.screenShake = Math.max(0, world.screenShake - dt * 15);
  for (const p of world.props) {
    if (p.shakeTimer > 0) p.shakeTimer = Math.max(0, p.shakeTimer - dt);
  }

  // Night / cozy sleep tint (face-down or very low battery)
  const isFaceDown = telemetry.pose === "face-down";
  const isLowBattery = telemetry.battery !== null && telemetry.battery < 0.25;
  const targetNight = isFaceDown ? 0.52 : isLowBattery ? 0.22 : 0;
  world.nightTint += (targetNight - world.nightTint) * Math.min(1, dt * 3.5);

  // React to real accelerometer shake (> 7.5 m/s²)
  if (telemetry.accel !== null && telemetry.accel >= 7.5 && world.time - world.lastShakeAt > 2.4) {
    triggerEarthquake(world, true);
  }

  // React to fast gyro spin (> 140 °/s)
  if (telemetry.rotationRate !== null && telemetry.rotationRate >= 140 && world.time - world.lastSpinAt > 2.6) {
    world.lastSpinAt = world.time;
    const d = world.homeDino;
    if (d.aiState !== "away" && d.aiState !== "crossing_out") {
      hop(d, 68);
      d.anim = "kick";
      d.facing = d.facing === 1 ? -1 : 1;
      setEmote(d, "music", 1.8);
      setSpeech(d, randomSensorLine("spin"), 2.2);
      spawnBurst(world, d.x, d.y - 8, "sparkle", 6, "#c6f135");
      dinoAudio.playPet(d.species);
    }
  }

  // Face-down -> sleep; wake up when flipped back!
  if (isFaceDown && !world.wasFaceDown) {
    if (world.homeDino.aiState !== "away" && world.homeDino.aiState !== "crossing_out") {
      world.homeDino.aiState = "sleeping";
      setSpeech(world.homeDino, randomSensorLine("sleep"), 2.4);
      setEmote(world.homeDino, "zzz", 3.0);
    }
  } else if (!isFaceDown && world.wasFaceDown && world.homeDino.aiState === "sleeping") {
    world.homeDino.aiState = "idle";
    world.homeDino.stateTimer = 1.2;
    hop(world.homeDino, 58);
    setSpeech(world.homeDino, randomSensorLine("wake"), 2.2);
    setEmote(world.homeDino, "exclaim", 1.5);
    dinoAudio.playPet(world.homeDino.species);
  }
  world.wasFaceDown = isFaceDown;

  // Upside-down playful reaction
  if (telemetry.pose === "upside-down" && world.homeDino.aiState !== "away" && !world.homeDino.speech) {
    world.homeDino.anim = "hurt";
    setSpeech(world.homeDino, randomSensorLine("upside"), 2.2);
    setEmote(world.homeDino, "exclaim", 1.8);
  }

  // Low battery gentle yawn
  if (isLowBattery && world.time - world.lastLowBatteryYawnAt > 14 && world.homeDino.aiState !== "away") {
    world.lastLowBatteryYawnAt = world.time;
    setEmote(world.homeDino, "zzz", 2.2);
    if (!world.homeDino.speech) setSpeech(world.homeDino, randomSensorLine("lowBattery"), 2.8);
  }

  // Update portal state from neighbor proximity
  const activeBridgeTransition =
    world.homeDino.aiState === "crossing_out" ||
    world.homeDino.aiState === "crossing_in" ||
    world.homeDino.aiState === "away" ||
    world.visitors.some((v) => v.aiState === "crossing_in" || v.aiState === "returning_out");

  if (neighbor && neighbor.phase === "docked") {
    world.portal.edge = neighbor.edge;
    world.portal.mode = "bridge";
    world.portal.targetOpen = 1;
    world.portal.neighborName = neighbor.dinoName;
    world.portal.neighborColor = SPECIES_CATALOG[neighbor.species].accent;
    world.portal.distCm = neighbor.distCm;
  } else if (activeBridgeTransition) {
    world.portal.mode = "bridge";
    world.portal.targetOpen = 1;
    world.portal.distCm = neighbor?.distCm ?? null;
  } else if (neighbor && neighbor.phase === "curious") {
    world.portal.edge = neighbor.edge;
    world.portal.mode = "curious";
    world.portal.targetOpen = 0;
    world.portal.neighborName = neighbor.dinoName;
    world.portal.neighborColor = SPECIES_CATALOG[neighbor.species].accent;
    world.portal.distCm = neighbor.distCm;
  } else {
    world.portal.targetOpen = 0;
    if (world.portal.openProgress < 0.05) {
      world.portal.mode = "none";
      world.portal.distCm = neighbor?.distCm ?? null;
    }
  }
  world.portal.openProgress += (world.portal.targetOpen - world.portal.openProgress) * Math.min(1, dt * 6.5);

  // Step tilt gravity on loose coins/berries (ignore natural upright viewing pitch so holding a phone normally feels calm)
  const uprightHolding = telemetry.pose === "upright" || telemetry.pitchDeg > 42;
  const effectivePitch = uprightHolding ? 0 : telemetry.pitchDeg;
  const tiltGx = Math.abs(telemetry.rollDeg) > 20 ? (telemetry.rollDeg / 45) * 40 : 0;
  const tiltGy = Math.abs(effectivePitch) > 22 ? (-effectivePitch / 45) * 40 : 0;

  for (let i = world.items.length - 1; i >= 0; i--) {
    const it = world.items[i];
    it.ttl -= dt;
    it.bobPhase += dt * 4.5;
    if (it.z > 0 || it.vz > 0) {
      it.vz -= 160 * dt;
      it.z += it.vz * dt;
      if (it.z <= 0) {
        it.z = 0;
        it.vz = Math.abs(it.vz) > 18 ? Math.abs(it.vz) * 0.35 : 0;
      }
    }
    it.vx = it.vx * Math.exp(-3.5 * dt) + tiltGx * dt;
    it.vy = it.vy * Math.exp(-3.5 * dt) + tiltGy * dt;
    it.x = clampWalkX(it.x + it.vx * dt);
    it.y = clampWalkY(it.y + it.vy * dt);
    if (it.ttl <= 0) world.items.splice(i, 1);
  }

  // Step home dino
  stepDino(world, world.homeDino, dt, telemetry, neighbor, callbacks);

  // Step visiting dinos
  for (let i = world.visitors.length - 1; i >= 0; i--) {
    const v = world.visitors[i];
    const remove = stepVisitorDino(world, v, dt, callbacks);
    if (remove) world.visitors.splice(i, 1);
  }

  // Step Hangout conversation turns when both dinos are together!
  stepHangout(world, dt);

  // Step butterflies
  for (const b of world.butterflies) {
    b.phase += dt * 7;
    b.x += (b.vx + Math.sin(b.phase * 0.4) * 8) * dt;
    b.y += (b.vy + Math.cos(b.phase * 0.5) * 6) * dt;
    if (b.x < 22 || b.x > WORLD_W - 22) b.vx = -b.vx;
    if (b.y < 24 || b.y > WORLD_H - 24) b.vy = -b.vy;
  }

  // Step particles
  for (let i = world.particles.length - 1; i >= 0; i--) {
    const p = world.particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === "leaf" || p.kind === "splash" || p.kind === "coin_pop") {
      p.vy += 44 * dt;
    } else if (p.kind === "heart" || p.kind === "zzz" || p.kind === "music") {
      p.vx *= 0.96;
      p.vy = Math.min(-8, p.vy);
    }
    if (p.life <= 0) world.particles.splice(i, 1);
  }

  // Step ripples
  for (let i = world.ripples.length - 1; i >= 0; i--) {
    const r = world.ripples[i];
    const speed = r.kind === "chirp" ? 135 : 42;
    r.radius += speed * dt;
    r.alpha = Math.max(0, 1 - r.radius / r.maxRadius);
    if (r.radius >= r.maxRadius) world.ripples.splice(i, 1);
  }

  // Gentle stat regen/drift
  if (world.homeDino.aiState === "sleeping") {
    world.stats.energy = Math.min(100, world.stats.energy + dt * 4.5);
  } else {
    world.stats.energy = Math.max(25, world.stats.energy - dt * 0.15);
  }
}

function stepDino(
  world: MeadowWorld,
  d: DinoEntity,
  dt: number,
  telemetry: PhoneTelemetryInput,
  neighbor: NeighborLink | null,
  callbacks?: MeadowCallbacks,
) {
  d.animTime += dt;
  if (d.speech) {
    d.speech.ttl -= dt;
    if (d.speech.ttl <= 0) d.speech = null;
  }
  if (d.emote) {
    d.emote.ttl -= dt;
    if (d.emote.ttl <= 0) d.emote = null;
  }
  if (d.hopZ > 0 || d.hopVz > 0) {
    d.hopVz -= 210 * dt;
    d.hopZ += d.hopVz * dt;
    if (d.hopZ <= 0) {
      d.hopZ = 0;
      d.hopVz = 0;
    }
  }

  if (d.aiState === "away") return;

  // 1. Crossing OUT across the bezel to a neighbor phone!
  if (d.aiState === "crossing_out" && d.portalEdge) {
    const exitTarget = edgeEntryPos(d.portalEdge, d.portalLane, -20);
    const dx = exitTarget.x - d.x;
    const dy = exitTarget.y - d.y;
    const dist = Math.hypot(dx, dy);
    const speed = 108;
    d.anim = "dash";
    if (Math.abs(dx) > 1) d.facing = dx >= 0 ? 1 : -1;

    if (dist > 2) {
      d.x += (dx / dist) * Math.min(dist, speed * dt);
      d.y += (dy / dist) * Math.min(dist, speed * dt);
    }

    // Footstep trail puffs
    if (Math.random() < dt * 14) {
      world.particles.push({
        kind: "footstep",
        x: d.x,
        y: d.y + 6,
        vx: -dx * 0.08,
        vy: -4,
        life: 0.45,
        maxLife: 0.45,
      });
    }

    // Fire cross callback right as dino's nose hits the physical bezel so the neighbor phone spawns it at the exact same moment!
    const remaining = Math.hypot(exitTarget.x - d.x, exitTarget.y - d.y);
    if (!d.crossFired && remaining <= 22 && d.visitingPeerId) {
      d.crossFired = true;
      callbacks?.onHomeCrossedOut?.({
        targetPeerId: d.visitingPeerId,
        exitEdge: d.portalEdge,
        laneRatio: d.portalLane,
        species: d.species,
        dinoName: d.name,
      });
    }

    if (remaining <= 3) {
      d.aiState = "away";
    }
    return;
  }

  // 2. Returning / Crossing IN onto home screen across the bridge!
  if (d.aiState === "crossing_in") {
    const dx = d.targetX - d.x;
    const dy = d.targetY - d.y;
    const dist = Math.hypot(dx, dy);
    d.anim = "dash";
    if (Math.abs(dx) > 1) d.facing = dx >= 0 ? 1 : -1;
    if (dist > 4) {
      d.x += (dx / dist) * Math.min(dist, 92 * dt);
      d.y += (dy / dist) * Math.min(dist, 92 * dt);
    } else {
      d.aiState = "idle";
      d.stateTimer = 1.6;
      d.anim = "idle";
      hop(d, 58);
      spawnBurst(world, d.x, d.y - 6, "heart", 4, "#fb7185");
    }
    return;
  }

  // 3. Sleeping (phone face-down)
  if (d.aiState === "sleeping") {
    d.anim = "crouch";
    if (Math.random() < dt * 1.4) {
      world.particles.push({ kind: "zzz", x: d.x + 6, y: d.y - 12, vx: 4, vy: -12, life: 1.4, maxLife: 1.4 });
    }
    return;
  }

  // 4. Dizzy from accelerometer shake
  if (d.aiState === "dizzy") {
    d.anim = "hurt";
    d.stateTimer -= dt;
    if (Math.random() < dt * 5) {
      world.particles.push({
        kind: "star",
        x: d.x + Math.cos(world.time * 8) * 9,
        y: d.y - 14,
        vx: 0,
        vy: -6,
        life: 0.45,
        maxLife: 0.45,
        color: "#fbbf24",
      });
    }
    if (d.stateTimer <= 0) {
      d.aiState = "idle";
      d.stateTimer = 1.1;
    }
    return;
  }

  // 5. Deliberate phone tilt slide (respect natural upright holding posture; respond to sideways roll or strong table tilt)
  const uprightHolding = telemetry.pose === "upright" || telemetry.pitchDeg > 42;
  const effPitch = uprightHolding ? 0 : telemetry.pitchDeg;
  const effRoll = telemetry.rollDeg;
  const tiltMag = Math.hypot(effRoll, effPitch);
  if (tiltMag > 26 && world.visitors.length === 0 && neighbor?.phase !== "curious" && neighbor?.phase !== "docked") {
    const sx = (effRoll / 45) * 68;
    const sy = (-effPitch / 45) * 68;
    d.x = clampWalkX(d.x + sx * dt);
    d.y = clampWalkY(d.y + sy * dt);
    d.anim = "dash";
    if (Math.abs(sx) > 4) d.facing = sx > 0 ? 1 : -1;
    if (!d.speech && tiltMag > 36) {
      setSpeech(d, randomSensorLine("tilt"), 1.9);
    }
    checkItemPickup(world, d);
    return;
  }

  // 6. Hosting a visiting dino! Face the visitor and hang out together.
  if (world.visitors.length > 0) {
    const v = world.visitors[0];
    const dx = d.targetX - d.x;
    const dy = d.targetY - d.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 4) {
      d.anim = "walk";
      if (Math.abs(dx) > 1) d.facing = dx >= 0 ? 1 : -1;
      d.x += (dx / dist) * Math.min(dist, 46 * dt);
      d.y += (dy / dist) * Math.min(dist, 46 * dt);
    } else {
      // Face the visitor!
      d.facing = v.x >= d.x ? 1 : -1;
      if (d.anim !== "kick" || d.stateTimer <= 0) d.anim = "idle";
      d.stateTimer = Math.max(0, d.stateTimer - dt);
    }
    checkItemPickup(world, d);
    return;
  }

  // 7. CURIOUS PHASE: Another phone is nearby (18..56 cm)! Run to the facing bezel and stare!
  if (neighbor && neighbor.phase === "curious") {
    const wasCurious = d.aiState === "curious_edge";
    d.aiState = "curious_edge";
    const spot = edgeLookoutPos(neighbor.edge, 0.5);
    const dx = spot.x - d.x;
    const dy = spot.y - d.y;
    const dist = Math.hypot(dx, dy);

    if (!wasCurious) {
      hop(d, 64);
      setEmote(d, "question", 2.2);
      setSpeech(d, randomCuriousLine(neighbor.dinoName, neighbor.distCm), 2.8);
      dinoAudio.playCurious();
    }

    if (dist > 5) {
      d.anim = "dash";
      if (Math.abs(dx) > 1) d.facing = dx >= 0 ? 1 : -1;
      d.x += (dx / dist) * Math.min(dist, 72 * dt);
      d.y += (dy / dist) * Math.min(dist, 72 * dt);
    } else {
      // Stare intently toward the neighbor's screen edge & bounce eagerly!
      d.anim = "idle";
      if (neighbor.edge === "right") d.facing = 1;
      else if (neighbor.edge === "left") d.facing = -1;
      d.stateTimer -= dt;
      if (d.stateTimer <= 0) {
        d.stateTimer = 1.9 + Math.random() * 1.4;
        hop(d, 48);
        setEmote(d, Math.random() < 0.5 ? "exclaim" : "wave", 1.6);
        if (!d.speech && Math.random() < 0.7) {
          setSpeech(d, randomCuriousLine(neighbor.dinoName, neighbor.distCm), 2.5);
        }
      }
    }
    return;
  } else if (d.aiState === "curious_edge") {
    d.aiState = "idle";
    d.stateTimer = 1.2;
  }

  // 8. Chase nearby snack / coin!
  if (world.items.length > 0) {
    let best = world.items[0];
    let bestDist = Math.hypot(best.x - d.x, best.y - d.y);
    for (const it of world.items) {
      const dd = Math.hypot(it.x - d.x, it.y - d.y);
      if (dd < bestDist) {
        best = it;
        bestDist = dd;
      }
    }
    d.aiState = "chase_item";
    d.targetX = best.x;
    d.targetY = best.y;
    const dx = best.x - d.x;
    const dy = best.y - d.y;
    const speed = bestDist > 42 ? 64 : 46;
    d.anim = bestDist > 42 ? "dash" : "walk";
    if (Math.abs(dx) > 1) d.facing = dx >= 0 ? 1 : -1;
    if (bestDist > 2) {
      d.x = clampWalkX(d.x + (dx / bestDist) * Math.min(bestDist, speed * dt));
      d.y = clampWalkY(d.y + (dy / bestDist) * Math.min(bestDist, speed * dt));
    }
    checkItemPickup(world, d);
    return;
  }

  // 9. Autonomous cozy meadow wandering
  d.stateTimer -= dt;
  const speedScale = telemetry.battery !== null && telemetry.battery < 0.25 ? 0.65 : 1;

  if (d.aiState === "wander") {
    const dx = d.targetX - d.x;
    const dy = d.targetY - d.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= 4 || d.stateTimer <= 0) {
      d.aiState = "idle";
      d.anim = "idle";
      d.stateTimer = 1.6 + Math.random() * 2.2;
    } else {
      d.anim = "walk";
      if (Math.abs(dx) > 1) d.facing = dx >= 0 ? 1 : -1;
      const step = 30 * speedScale * dt;
      const nx = d.x + (dx / dist) * Math.min(dist, step);
      const ny = d.y + (dy / dist) * Math.min(dist, step);
      if (!isInsidePond(world, nx, ny)) {
        d.x = clampWalkX(nx);
        d.y = clampWalkY(ny);
      } else {
        d.aiState = "idle";
        d.stateTimer = 0.8;
      }
    }
  } else {
    if (d.anim !== "kick" || d.stateTimer <= 0) d.anim = "idle";
    if (d.stateTimer <= 0) {
      // Pick a pleasant walkable destination (avoiding the pond)
      for (let attempt = 0; attempt < 8; attempt++) {
        const tx = 28 + Math.random() * (WORLD_W - 56);
        const ty = 40 + Math.random() * (WORLD_H - 80);
        if (!isInsidePond(world, tx, ty)) {
          d.targetX = tx;
          d.targetY = ty;
          break;
        }
      }
      d.aiState = "wander";
      d.stateTimer = 2.6 + Math.random() * 2.4;
      if (Math.random() < 0.22) hop(d, 40);
    }
  }
}

function stepVisitorDino(
  world: MeadowWorld,
  v: DinoEntity,
  dt: number,
  callbacks?: MeadowCallbacks,
): boolean {
  v.animTime += dt;
  v.hangoutTime += dt;
  if (v.speech) {
    v.speech.ttl -= dt;
    if (v.speech.ttl <= 0) v.speech = null;
  }
  if (v.emote) {
    v.emote.ttl -= dt;
    if (v.emote.ttl <= 0) v.emote = null;
  }
  if (v.hopZ > 0 || v.hopVz > 0) {
    v.hopVz -= 210 * dt;
    v.hopZ += v.hopVz * dt;
    if (v.hopZ <= 0) {
      v.hopZ = 0;
      v.hopVz = 0;
    }
  }

  // Entering across the bridge
  if (v.aiState === "crossing_in") {
    const dx = v.targetX - v.x;
    const dy = v.targetY - v.y;
    const dist = Math.hypot(dx, dy);
    v.anim = "dash";
    if (Math.abs(dx) > 1) v.facing = dx >= 0 ? 1 : -1;
    if (dist > 4) {
      v.x += (dx / dist) * Math.min(dist, 98 * dt);
      v.y += (dy / dist) * Math.min(dist, 98 * dt);
      if (Math.random() < dt * 12) {
        world.particles.push({ kind: "footstep", x: v.x, y: v.y + 6, vx: 0, vy: -3, life: 0.4, maxLife: 0.4 });
      }
    } else {
      v.aiState = "hangout";
      v.anim = "idle";
      v.facing = world.homeDino.x >= v.x ? 1 : -1;
      hop(v, 54);
    }
    return false;
  }

  // Returning back across the bridge to its own phone!
  if (v.aiState === "returning_out") {
    const exitEdge = v.portalEdge ?? world.portal.edge ?? "left";
    const exitTarget = edgeEntryPos(exitEdge, v.portalLane, -20);
    const dx = exitTarget.x - v.x;
    const dy = exitTarget.y - v.y;
    const dist = Math.hypot(dx, dy);
    v.anim = "dash";
    if (Math.abs(dx) > 1) v.facing = dx >= 0 ? 1 : -1;
    if (dist > 2) {
      v.x += (dx / dist) * Math.min(dist, 108 * dt);
      v.y += (dy / dist) * Math.min(dist, 108 * dt);
    }
    const remaining = Math.hypot(exitTarget.x - v.x, exitTarget.y - v.y);
    if (!v.crossFired && remaining <= 22) {
      v.crossFired = true;
      callbacks?.onVisitorReturnedOut?.({
        visitorPeerId: v.ownerPeerId,
        exitEdge,
        laneRatio: v.portalLane,
      });
    }
    return remaining <= 3;
  }

  // Hanging out together! Chase coins if tossed, or chat/bounce with host dino
  if (world.items.length > 0 && !world.hangout) {
    const it = world.items[0];
    const dx = it.x - v.x;
    const dy = it.y - v.y;
    const dist = Math.hypot(dx, dy);
    v.anim = "walk";
    if (Math.abs(dx) > 1) v.facing = dx >= 0 ? 1 : -1;
    if (dist > 3) {
      v.x = clampWalkX(v.x + (dx / dist) * Math.min(dist, 54 * dt));
      v.y = clampWalkY(v.y + (dy / dist) * Math.min(dist, 54 * dt));
    }
    checkItemPickup(world, v);
    return false;
  }

  // Gently stand face-to-face during conversation, or playfully orbit after script finishes
  v.stateTimer = Math.max(0, v.stateTimer - dt);
  if (world.hangout) {
    v.facing = world.homeDino.x >= v.x ? 1 : -1;
    if (v.anim !== "kick" || v.stateTimer <= 0) v.anim = "idle";
  } else {
    // Free-play hangout dance around the host!
    const dx = v.targetX - v.x;
    const dy = v.targetY - v.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 4) {
      v.anim = "walk";
      if (Math.abs(dx) > 1) v.facing = dx >= 0 ? 1 : -1;
      v.x = clampWalkX(v.x + (dx / dist) * Math.min(dist, 34 * dt));
      v.y = clampWalkY(v.y + (dy / dist) * Math.min(dist, 34 * dt));
    } else {
      v.anim = "idle";
      v.facing = world.homeDino.x >= v.x ? 1 : -1;
      if (v.stateTimer <= 0) {
        v.stateTimer = 2.2 + Math.random() * 1.8;
        v.targetX = clampWalkX(world.homeDino.x + (Math.random() - 0.5) * 64);
        v.targetY = clampWalkY(world.homeDino.y + (Math.random() - 0.5) * 52);
        if (Math.random() < 0.45) {
          hop(v, 48);
          setEmote(v, Math.random() < 0.5 ? "heart" : "music", 1.8);
          spawnBurst(world, (v.x + world.homeDino.x) * 0.5, v.y - 12, "heart", 2, "#fb7185");
        }
      }
    }
  }
  return false;
}

function stepHangout(world: MeadowWorld, dt: number) {
  const h = world.hangout;
  if (!h) return;
  const visitor = world.visitors.find((v) => v.id === h.visitorId);
  if (!visitor) {
    world.hangout = null;
    return;
  }
  if (visitor.aiState === "crossing_in") return;

  h.nextTurnTimer -= dt;
  if (h.nextTurnTimer > 0) return;

  if (h.turnIndex >= h.turns.length) {
    // Celebration finale: pop open the treasure chest together & shower coins!
    if (!h.openedChest) {
      h.openedChest = true;
      const chest = world.props.find((p) => p.kind === "chest");
      if (chest && !chest.open) {
        chest.open = true;
        chest.shakeTimer = 0.5;
        world.stats.coins += 5;
        spawnBurst(world, chest.cx, chest.cy - 6, "coin_pop", 7, "#fbbf24");
        spawnCoinOrSnack(world, WORLD_W * 0.48, WORLD_H * 0.44, "coin");
        dinoAudio.playChest();
      }
      hop(world.homeDino, 64);
      hop(visitor, 64);
      spawnBurst(world, (world.homeDino.x + visitor.x) * 0.5, world.homeDino.y - 14, "heart", 6, "#fb7185");
    }
    world.hangout = null;
    return;
  }

  const turn = h.turns[h.turnIndex++];
  const speaker = turn.speaker === "visitor" ? visitor : world.homeDino;
  const listener = turn.speaker === "visitor" ? world.homeDino : visitor;
  setSpeech(speaker, turn.text, 2.9);
  if (turn.emote) setEmote(speaker, turn.emote, 2.2);
  hop(speaker, 46);
  if (turn.kick) {
    speaker.anim = "kick";
    speaker.stateTimer = 0.7;
    hop(listener, 44);
    spawnBurst(world, (speaker.x + listener.x) * 0.5, speaker.y - 12, "heart", 3, "#fb7185");
  }
  dinoAudio.playTalk(speaker.species);
  h.nextTurnTimer = 2.65;
}

function checkItemPickup(world: MeadowWorld, d: DinoEntity) {
  for (let i = world.items.length - 1; i >= 0; i--) {
    const it = world.items[i];
    if (it.z < 6 && Math.hypot(it.x - d.x, it.y - d.y) <= 13) {
      world.items.splice(i, 1);
      world.stats.coins += it.kind === "coin" ? 1 : 0;
      world.stats.happiness = Math.min(100, world.stats.happiness + 5);
      world.stats.energy = Math.min(100, world.stats.energy + 6);
      hop(d, 56);
      setEmote(d, it.kind === "coin" ? "coin" : "heart", 1.5);
      if (!d.speech && Math.random() < 0.65) {
        setSpeech(d, randomSensorLine("snack"), 1.8);
      }
      spawnBurst(world, it.x, it.y - 6, it.kind === "coin" ? "coin_pop" : "heart", 4, it.kind === "coin" ? "#fbbf24" : "#fb7185");
      dinoAudio.playCoin();
      return;
    }
  }
}

function clampWalkX(x: number) {
  return Math.max(22, Math.min(WORLD_W - 22, x));
}

function clampWalkY(y: number) {
  return Math.max(26, Math.min(WORLD_H - 26, y));
}

function isInsidePond(world: MeadowWorld, x: number, y: number) {
  const px0 = world.pond.tx * TILE_SIZE - 4;
  const py0 = world.pond.ty * TILE_SIZE - 4;
  return x >= px0 && x <= px0 + world.pond.w * TILE_SIZE + 8 && y >= py0 && y <= py0 + world.pond.h * TILE_SIZE + 8;
}

function edgeLookoutPos(edge: EdgeSide, laneRatio: number): { x: number; y: number } {
  const laneX = Math.max(48, Math.min(WORLD_W - 48, WORLD_W * laneRatio));
  const laneY = Math.max(64, Math.min(WORLD_H - 64, WORLD_H * laneRatio));
  switch (edge) {
    case "right":
      return { x: WORLD_W - 24, y: laneY };
    case "left":
      return { x: 24, y: laneY };
    case "top":
      return { x: laneX, y: 30 };
    case "bottom":
      return { x: laneX, y: WORLD_H - 30 };
  }
}

function edgeEntryPos(edge: EdgeSide, laneRatio: number, inset: number): { x: number; y: number } {
  const laneX = Math.max(48, Math.min(WORLD_W - 48, WORLD_W * laneRatio));
  const laneY = Math.max(64, Math.min(WORLD_H - 64, WORLD_H * laneRatio));
  switch (edge) {
    case "right":
      return { x: WORLD_W - inset, y: laneY };
    case "left":
      return { x: inset, y: laneY };
    case "top":
      return { x: laneX, y: inset };
    case "bottom":
      return { x: laneX, y: WORLD_H - inset };
  }
}
