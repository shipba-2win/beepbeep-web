"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { PlusIcon } from "@/components/bits/Icons";
import { Mark } from "@/components/ui/Mark";
import { copy } from "@/lib/copy";
import { attitude, flatOrientationToQuat } from "@/lib/motion/orientation";
import { SessionCode } from "@/lib/motion/protocol";
import { useMotionSession } from "@/lib/motion/useMotionSession";
import { useRounds } from "@/components/rounds/RoundsProvider";
import type { ServerNode } from "@/components/radar/ServerRadar";
import { MEASURED_FRESH_MS, useDinoChannel } from "@/lib/dino/useDinoChannel";
import { rememberSession, useLastSession } from "@/lib/sessionMemory";
import { dinoAudio } from "./audio";
import { DinoPhoneView } from "./DinoPhoneView";
import {
  bringHomeBackIn,
  createMeadowWorld,
  dropSnackForDino,
  handleMeadowTap,
  petHomeDino,
  sendVisitorHome,
  spawnVisitingDino,
  startHomeCrossOut,
  stepMeadow,
  triggerChirpWave,
  triggerEarthquake,
} from "./meadowEngine";
import { clientToMeadowCoords, renderMeadowCanvas } from "./meadowRenderer";
import { getLoadedDinoSprites, loadDinoSprites, type DinoSpriteBundle } from "./sprites";
import {
  CURIOUS_DIST_CM,
  DOCK_DIST_CM,
  IDLE_TELEMETRY,
  SPECIES_CATALOG,
  UNDOCK_DIST_CM,
  oppositeEdge,
  speciesForPeer,
  type DinoSpecies,
  type EdgeSide,
  type MeadowWorld,
  type NeighborLink,
  type PhoneTelemetryInput,
} from "./types";

interface StagePhone {
  id: string;
  label: string;
  platform: string;
  species: DinoSpecies;
  /** Center position on the stage table in CSS pixels. */
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  world: MeadowWorld;
  telemetry: PhoneTelemetryInput;
  /** Live real peer ID if backed by a connected WebSocket phone. */
  isLivePeer?: boolean;
}

interface PairOverlay {
  key: string;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  mx: number;
  my: number;
  distCm: number;
  phase: "far" | "curious" | "docked";
  aLabel: string;
  bLabel: string;
}

interface TableChirp {
  x: number;
  y: number;
  radius: number;
  alpha: number;
}

interface ActiveVisit {
  travelerId: string;
  hostId: string;
  exitEdge: EdgeSide;
  enterEdge: EdgeSide;
  laneA: number;
  laneB: number;
}

const DEMO_ROSTER: { id: string; label: string; platform: string; species: DinoSpecies; battery: number }[] = [
  { id: "phone-bauti", label: "Celu de Bauti", platform: "iPhone 17", species: "doux", battery: 0.88 },
  { id: "phone-berni", label: "Celu de Berni", platform: "Pixel 9", species: "mort", battery: 0.64 },
  { id: "phone-tomi", label: "Celu de Tomi", platform: "Galaxy S25", species: "tard", battery: 0.21 },
  { id: "phone-uri", label: "Celu de Uri", platform: "iPhone 14", species: "vita", battery: 0.94 },
];

/** Convert table bezel pixel gap into centimetres so tabletop distances feel natural & exact. */
const PX_PER_CM = 4.0;

function computePhoneSize(stageW: number, stageH: number) {
  const maxByHeight = Math.max(255, Math.min(390, stageH - 210));
  const maxByWidth = Math.max(170, Math.min(248, (stageW - 140) / 2.35));
  const w = Math.round(Math.min(maxByWidth, maxByHeight * (2 / 3)));
  const h = Math.round(w * 1.52);
  return { w, h };
}

/**
 * Card targets from the measured room: live phones in a row along the layout's main axis, each
 * gap set so `measurePair` reads back the real distance (gap = (cm - 2) * PX_PER_CM). Squeezed
 * to fit the stage when the room is wider than the screen. Null when fewer than 2 are placed.
 */
function layoutFromRounds(
  nodes: ServerNode[],
  liveIds: Set<string>,
  phoneW: number,
  stageW: number,
  stageH: number,
): Map<string, { x: number; y: number }> | null {
  const placed = nodes.filter((n) => liveIds.has(n.id));
  if (placed.length < 2) return null;
  const spanX = Math.max(...placed.map((n) => n.x)) - Math.min(...placed.map((n) => n.x));
  const spanY = Math.max(...placed.map((n) => n.y)) - Math.min(...placed.map((n) => n.y));
  const along = spanX >= spanY ? (n: ServerNode) => n.x : (n: ServerNode) => n.y;
  placed.sort((a, b) => along(a) - along(b));

  const gaps = placed.slice(1).map((n, i) => {
    const prev = placed[i];
    const cm = Math.hypot(n.x - prev.x, n.y - prev.y);
    return Math.max(0, (cm - 2) * PX_PER_CM);
  });
  // Live phones the Rounds did not place (no mic yet, just joined) wait at the end of the row,
  // well out of reach, so they never open a bridge with a measured one.
  const placedIds = new Set(placed.map((n) => n.id));
  const waiting = [...liveIds].filter((id) => !placedIds.has(id));
  // Measured gaps are the truth and keep their size; only the waiting gaps give up room, and
  // never below a safe distance (past undocking), even if a card then leaves the screen.
  const cards = placed.length + waiting.length;
  const room = stageW - 80 - phoneW * cards;
  const measured = gaps.reduce((s, g) => s + g, 0);
  const squeeze = measured > room && measured > 0 ? Math.max(0, room) / measured : 1;
  const safeGap = (UNDOCK_DIST_CM + 6 - 2) * PX_PER_CM;
  const maxWait = (CURIOUS_DIST_CM + 30 - 2) * PX_PER_CM;
  const left = room - measured * squeeze;
  const waitGap = waiting.length > 0 ? Math.min(maxWait, Math.max(safeGap, left / waiting.length)) : 0;

  const width = phoneW * cards + measured * squeeze + waitGap * waiting.length;
  let x = stageW / 2 - width / 2 + phoneW / 2;
  const y = stageH * 0.51;
  const out = new Map<string, { x: number; y: number }>();
  placed.forEach((n, i) => {
    if (i > 0) x += phoneW + gaps[i - 1] * squeeze;
    out.set(n.id, { x, y });
  });
  for (const id of waiting) {
    x += phoneW + waitGap;
    out.set(id, { x, y });
  }
  return out;
}

function measurePair(
  a: StagePhone,
  b: StagePhone,
  phoneW: number,
  phoneH: number,
): {
  distCm: number;
  edgeA: EdgeSide;
  edgeB: EdgeSide;
  laneA: number;
  laneB: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
} {
  const aLeft = a.x - phoneW / 2;
  const aRight = a.x + phoneW / 2;
  const aTop = a.y - phoneH / 2;
  const aBot = a.y + phoneH / 2;

  const bLeft = b.x - phoneW / 2;
  const bRight = b.x + phoneW / 2;
  const bTop = b.y - phoneH / 2;
  const bBot = b.y + phoneH / 2;

  const gapX = Math.max(0, aLeft - bRight, bLeft - aRight);
  const gapY = Math.max(0, aTop - bBot, bTop - aBot);
  const edgeGapPx = Math.hypot(gapX, gapY);
  const distCm = Math.max(1.5, edgeGapPx / PX_PER_CM + 2);

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let edgeA: EdgeSide;
  let edgeB: EdgeSide;
  let laneA = 0.5;
  let laneB = 0.5;
  let ax = a.x;
  let ay = a.y;
  let bx = b.x;
  let by = b.y;

  if (Math.abs(dx) / phoneW >= Math.abs(dy) / phoneH) {
    edgeA = dx >= 0 ? "right" : "left";
    edgeB = oppositeEdge(edgeA);
    const overlapTop = Math.max(aTop, bTop);
    const overlapBot = Math.min(aBot, bBot);
    const midY = overlapBot > overlapTop ? (overlapTop + overlapBot) * 0.5 : (a.y + b.y) * 0.5;
    laneA = Math.max(0.28, Math.min(0.72, (midY - aTop) / phoneH));
    laneB = Math.max(0.28, Math.min(0.72, (midY - bTop) / phoneH));
    ax = edgeA === "right" ? aRight : aLeft;
    ay = aTop + laneA * phoneH;
    bx = edgeB === "right" ? bRight : bLeft;
    by = bTop + laneB * phoneH;
  } else {
    edgeA = dy >= 0 ? "bottom" : "top";
    edgeB = oppositeEdge(edgeA);
    const overlapLeft = Math.max(aLeft, bLeft);
    const overlapRight = Math.min(aRight, bRight);
    const midX = overlapRight > overlapLeft ? (overlapLeft + overlapRight) * 0.5 : (a.x + b.x) * 0.5;
    laneA = Math.max(0.28, Math.min(0.72, (midX - aLeft) / phoneW));
    laneB = Math.max(0.28, Math.min(0.72, (midX - bLeft) / phoneW));
    ax = aLeft + laneA * phoneW;
    ay = edgeA === "bottom" ? aBot : aTop;
    bx = bLeft + laneB * phoneW;
    by = edgeB === "bottom" ? bBot : bTop;
  }

  return { distCm, edgeA, edgeB, laneA, laneB, ax, ay, bx, by };
}

export function DinoStageView() {
  const params = useSearchParams();
  const lastSession = useLastSession();
  const urlCode = (params.get("code") ?? "").toUpperCase();
  const resolvedCode = urlCode || lastSession || "DEMO42";
  const isValidLive = SessionCode.safeParse(resolvedCode).success && resolvedCode !== "DEMO42";

  const [viewMode, setViewMode] = useState<"stage" | "phone">(() => {
    if (params.get("mode") === "phone") return "phone";
    if (typeof window !== "undefined" && window.innerWidth < 768) return "phone";
    return "stage";
  });
  // A real session code puts the table in live mode unless the user turned it off.
  const [liveChoice, setLiveSessionMode] = useState<boolean | null>(null);
  const liveSessionMode = liveChoice ?? isValidLive;
  const [selectedId, setSelectedId] = useState<string>("phone-bauti");
  const [muted, setMuted] = useState(false);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 1200, h: 760 });
  const [renderPhones, setRenderPhones] = useState<
    {
      id: string;
      label: string;
      platform: string;
      species: DinoSpecies;
      dinoName: string;
      x: number;
      y: number;
      rollDeg: number;
      pitchDeg: number;
      pose: PhoneTelemetryInput["pose"];
      batteryPct: number | null;
      coins: number;
      isAway: boolean;
      visitorCount: number;
      isLivePeer: boolean;
      shake: number;
    }[]
  >([]);
  const [pairs, setPairs] = useState<PairOverlay[]>([]);
  const [tableChirps, setTableChirps] = useState<TableChirp[]>([]);
  const [activePreset, setActivePreset] = useState<"far" | "curious" | "docked" | "custom">("far");
  const [phoneCount, setPhoneCount] = useState(2);

  // Optional live observer WebSocket so real phones in `resolvedCode` stream into the stage!
  const liveSession = useMotionSession({
    code: isValidLive ? resolvedCode : "DEMO42",
    name: "Mesa Dino",
    role: "observer",
    device: null,
    enabled: liveSessionMode && isValidLive && viewMode === "stage",
  });
  // The Dino's own messages (states, hand-set distances) go through the web's Dino relay.
  const dino = useDinoChannel({
    code: resolvedCode,
    peerId: liveSession.selfId,
    name: "Mesa Dino",
    role: "observer",
    enabled: liveSessionMode && isValidLive && viewMode === "stage",
  });
  const dinoRef = useRef(dino);
  useEffect(() => {
    dinoRef.current = dino;
  }, [dino]);

  // Measured positions: the room's Rounds (they keep running from the host map, or start here).
  const { s: rounds, attach } = useRounds();
  useEffect(() => {
    if (liveSessionMode && isValidLive) attach(resolvedCode);
  }, [liveSessionMode, isValidLive, resolvedCode, attach]);
  const roundsRef = useRef(rounds);
  const lastRoundAt = useRef(0);
  useEffect(() => {
    roundsRef.current = rounds;
  }, [rounds]);
  useEffect(() => {
    if (rounds.rounds > 0) lastRoundAt.current = performance.now();
  }, [rounds.rounds]);
  const measuring = liveSessionMode && rounds.room === resolvedCode;

  const stageRef = useRef<HTMLDivElement>(null);
  const canvasMapRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const spritesRef = useRef<DinoSpriteBundle | null>(getLoadedDinoSprites());
  const phonesRef = useRef<StagePhone[]>([]);
  const visitsRef = useRef<Map<string, ActiveVisit>>(new Map());
  const tableChirpsRef = useRef<TableChirp[]>([]);
  const dragRef = useRef<{
    phoneId: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startPhoneX: number;
    startPhoneY: number;
    moved: boolean;
    fromCanvas: boolean;
  } | null>(null);
  const liveSessionRef = useRef(liveSession);

  useEffect(() => {
    liveSessionRef.current = liveSession;
  }, [liveSession]);

  useEffect(() => {
    if (isValidLive) rememberSession(resolvedCode);
  }, [isValidLive, resolvedCode]);

  // Measure stage dimensions cleanly
  useEffect(() => {
    const update = () => {
      const el = stageRef.current;
      if (!el) return;
      setStageSize({ w: el.clientWidth, h: el.clientHeight });
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [viewMode]);

  // Load pixel-art sprites once
  useEffect(() => {
    let alive = true;
    loadDinoSprites().then((bundle) => {
      if (alive) spritesRef.current = bundle;
    });
    return () => {
      alive = false;
    };
  }, []);

  const phoneDims = computePhoneSize(stageSize.w, stageSize.h);
  const phoneDimsRef = useRef(phoneDims);
  useEffect(() => {
    phoneDimsRef.current = phoneDims;
  }, [phoneDims]);
  /** Live phone ids on the table, to notice joins and leaves. */
  const rosterRef = useRef("");
  const stageSizeRef = useRef(stageSize);
  useEffect(() => {
    stageSizeRef.current = stageSize;
  }, [stageSize]);

  // Initialize the 2 starter demo phones centered nicely on the table
  const initDemoPhones = useCallback((w: number, h: number) => {
    const dims = computePhoneSize(w, h);
    const cy = h * 0.5;
    const gap = Math.min(260, Math.max(150, w * 0.2));
    const leftX = w * 0.5 - dims.w * 0.5 - gap * 0.5;
    const rightX = w * 0.5 + dims.w * 0.5 + gap * 0.5;

    phonesRef.current = DEMO_ROSTER.slice(0, 2).map((spec, i) => {
      const px = i === 0 ? leftX : rightX;
      return {
        id: spec.id,
        label: spec.label,
        platform: spec.platform,
        species: spec.species,
        x: px,
        y: cy,
        targetX: px,
        targetY: cy,
        world: createMeadowWorld({
          peerId: spec.id,
          phoneLabel: spec.label,
          species: spec.species,
          dinoName: SPECIES_CATALOG[spec.species].defaultName,
        }),
        telemetry: {
          ...IDLE_TELEMETRY,
          battery: spec.battery,
          platform: spec.platform,
        },
      };
    });
    visitsRef.current.clear();
    setPhoneCount(2);
    setSelectedId("phone-bauti");
    setActivePreset("far");
  }, []);

  useEffect(() => {
    if (viewMode !== "stage") return;
    if (phonesRef.current.length === 0 && stageSize.w > 200) {
      initDemoPhones(stageSize.w, stageSize.h);
    }
  }, [viewMode, stageSize.w, stageSize.h, initDemoPhones]);

  // Sync live WebSocket phones onto the stage when Live Session Mode is toggled ON!
  useEffect(() => {
    if (!liveSessionMode || viewMode !== "stage") return;
    // A dropped seat (locked phone, closed tab) leaves the table: its card would sit where it was
    // last and open false bridges with whoever moves there.
    const peers = liveSession.members.filter((m) => m.role === "peer" && m.status !== "disconnected");
    if (peers.length === 0) {
      // Everyone left: back to the demo phones instead of frozen cards.
      if (phonesRef.current.some((p) => p.isLivePeer)) initDemoPhones(stageSize.w, stageSize.h);
      rosterRef.current = "";
      return;
    }

    const existing = new Map(phonesRef.current.map((p) => [p.id, p]));
    const dims = phoneDimsRef.current;
    const cx = stageSize.w * 0.5;
    const cy = stageSize.h * 0.5;
    const nextList: StagePhone[] = peers.slice(0, 4).map((m, idx) => {
      const prev = existing.get(m.id);
      const dState = dino.dinoStates[m.id];
      const sp = dState?.species ?? prev?.species ?? speciesForPeer(m.id, idx);
      const dName = dState?.dinoName ?? SPECIES_CATALOG[sp].defaultName;
      if (prev) {
        prev.label = m.name;
        prev.platform = m.device?.label ?? prev.platform;
        prev.telemetry.battery = m.device?.battery ?? prev.telemetry.battery;
        prev.telemetry.platform = m.device?.label ?? null;
        prev.species = sp;
        prev.world.homeDino.species = sp;
        prev.world.homeDino.name = dName;
        return prev;
      }
      const spread = (idx - (Math.min(4, peers.length) - 1) / 2) * (dims.w + 90);
      return {
        id: m.id,
        label: m.name,
        platform: m.device?.label ?? "Celular",
        species: sp,
        x: cx + spread,
        y: cy,
        targetX: cx + spread,
        targetY: cy,
        world: createMeadowWorld({ peerId: m.id, phoneLabel: m.name, species: sp, dinoName: dName }),
        telemetry: {
          ...IDLE_TELEMETRY,
          battery: m.device?.battery ?? null,
          platform: m.device?.label ?? null,
        },
        isLivePeer: true,
      };
    });
    // Someone joined or left while nobody is measuring: lay the cards out again in a row with
    // safe gaps. New cards appear in place (no glide), so none passes over another and opens a
    // bridge by accident. While measuring, the Rounds place them instead.
    const roster = nextList.map((p) => p.id).join(",");
    if (roster !== rosterRef.current) {
      rosterRef.current = roster;
      if (performance.now() - lastRoundAt.current >= MEASURED_FRESH_MS) {
        const fresh = new Set(nextList.filter((p) => !existing.has(p.id)).map((p) => p.id));
        const ordered = [
          ...nextList.filter((p) => !fresh.has(p.id)).sort((a, b) => a.x - b.x),
          ...nextList.filter((p) => fresh.has(p.id)),
        ];
        const n = ordered.length;
        const maxGap = (CURIOUS_DIST_CM + 30 - 2) * PX_PER_CM;
        const free = stageSize.w - 80 - dims.w * n;
        const gap = n > 1 ? Math.min(maxGap, Math.max(0, free / (n - 1))) : 0;
        let x = cx - (dims.w * n + gap * (n - 1)) / 2 + dims.w / 2;
        for (const p of ordered) {
          p.targetX = x;
          p.targetY = cy;
          if (fresh.has(p.id)) {
            p.x = x;
            p.y = cy;
          }
          x += dims.w + gap;
        }
      }
    }
    phonesRef.current = nextList;
    const onTable = new Set(nextList.map((p) => p.id));
    for (const [key, v] of visitsRef.current) {
      if (!onTable.has(v.travelerId) || !onTable.has(v.hostId)) visitsRef.current.delete(key);
    }
    setPhoneCount(nextList.length);
    if (!nextList.some((p) => p.id === selectedId) && nextList[0]) {
      setSelectedId(nextList[0].id);
    }
  }, [liveSessionMode, liveSession.members, dino.dinoStates, stageSize.w, stageSize.h, viewMode, selectedId, initDemoPhones]);

  // Preset story animations!
  const applyPreset = useCallback(
    (preset: "far" | "curious" | "docked") => {
      const list = phonesRef.current;
      if (list.length < 2) return;
      const dims = phoneDimsRef.current;
      const cx = stageSize.w * 0.5;
      const cy = stageSize.h * 0.51;
      // Exact pixel edge gap matching cm thresholds!
      const edgeGapPx = preset === "far" ? 260 : preset === "curious" ? 112 : 8;
      const halfOffset = dims.w * 0.5 + edgeGapPx * 0.5;

      list[0].targetX = Math.max(dims.w * 0.55, cx - halfOffset);
      list[0].targetY = cy;
      list[1].targetX = Math.min(stageSize.w - dims.w * 0.55, cx + halfOffset);
      list[1].targetY = cy;

      if (list[2]) {
        list[2].targetX = cx;
        list[2].targetY = Math.max(dims.h * 0.52 + 42, cy - dims.h - (preset === "docked" ? 10 : 75));
      }
      if (list[3]) {
        list[3].targetX = cx;
        list[3].targetY = Math.min(stageSize.h - dims.h * 0.55 - 48, cy + dims.h + (preset === "docked" ? 10 : 75));
      }

      setActivePreset(preset);
      // Emit a tabletop chirp ring on preset change so the acoustic narrative feels alive!
      tableChirpsRef.current.push({ x: list[0].x, y: list[0].y, radius: 24, alpha: 0.85 });
      if (preset !== "docked") dinoAudio.playChirp();
    },
    [stageSize.w, stageSize.h],
  );

  const addDemoPhone = useCallback(() => {
    const list = phonesRef.current;
    if (list.length >= 4) return;
    const spec = DEMO_ROSTER[list.length];
    const dims = phoneDimsRef.current;
    const x = Math.max(dims.w * 0.6, Math.min(stageSize.w - dims.w * 0.6, stageSize.w * (list.length === 2 ? 0.5 : 0.78)));
    const y = Math.max(dims.h * 0.56 + 56, Math.min(stageSize.h - dims.h * 0.56 - 72, stageSize.h * (list.length === 2 ? 0.32 : 0.68)));
    list.push({
      id: spec.id,
      label: spec.label,
      platform: spec.platform,
      species: spec.species,
      x,
      y,
      targetX: x,
      targetY: y,
      world: createMeadowWorld({
        peerId: spec.id,
        phoneLabel: spec.label,
        species: spec.species,
        dinoName: SPECIES_CATALOG[spec.species].defaultName,
      }),
      telemetry: { ...IDLE_TELEMETRY, battery: spec.battery, platform: spec.platform },
    });
    setPhoneCount(list.length);
    setSelectedId(spec.id);
    tableChirpsRef.current.push({ x, y, radius: 20, alpha: 0.9 });
    dinoAudio.playPet(spec.species);
  }, [stageSize.w, stageSize.h]);

  // Selected-phone sensor demo actions
  const pulseTilt = (dir: -1 | 1 | 0) => {
    const p = phonesRef.current.find((x) => x.id === selectedId);
    if (!p) return;
    p.telemetry.rollDeg = dir === 0 ? 0 : dir * 36;
    p.telemetry.pitchDeg = dir === 0 ? 0 : 8;
    p.telemetry.pose = dir === 0 ? "face-up" : "tilted";
    if (dir !== 0) {
      window.setTimeout(() => {
        if (p.telemetry.rollDeg === dir * 36) {
          p.telemetry.rollDeg = 0;
          p.telemetry.pitchDeg = 0;
          p.telemetry.pose = "face-up";
        }
      }, 2400);
    }
  };

  const triggerSelectedShake = () => {
    const p = phonesRef.current.find((x) => x.id === selectedId);
    if (!p) return;
    triggerEarthquake(p.world, true);
  };

  const toggleSelectedSleep = () => {
    const p = phonesRef.current.find((x) => x.id === selectedId);
    if (!p) return;
    p.telemetry.pose = p.telemetry.pose === "face-down" ? "face-up" : "face-down";
  };

  const callAllVisitorsHome = () => {
    for (const visit of visitsRef.current.values()) {
      const host = phonesRef.current.find((p) => p.id === visit.hostId);
      if (host) sendVisitorHome(host.world, visit.travelerId);
    }
    applyPreset("far");
  };

  // Main 60 FPS multi-phone table simulation + canvas rendering loop
  useEffect(() => {
    if (viewMode !== "stage") return;
    let raf = 0;
    let prev = performance.now();
    let lastUiSync = 0;
    let autoChirpTimer = 3.2;

    const tick = (now: number) => {
      const dt = Math.min(0.045, Math.max(0.001, (now - prev) / 1000));
      prev = now;

      const list = phonesRef.current;
      const dims = phoneDimsRef.current;

      // Feed live WebSocket telemetry into real-phone frames when Live Session Mode is ON
      if (liveSessionMode) {
        const samples = liveSessionRef.current.samples.current;
        for (const p of list) {
          if (!p.isLivePeer) continue;
          const live = samples?.get(p.id);
          if (live) {
            const o = live.sample.orientation;
            const a = attitude(flatOrientationToQuat(o.alpha, o.beta, o.gamma));
            p.telemetry.pitchDeg = a.pitch;
            p.telemetry.rollDeg = a.roll;
            p.telemetry.headingDeg = a.heading;
            p.telemetry.pose = a.pose;
            p.telemetry.accel = live.sample.accel;
            p.telemetry.rotationRate = live.sample.rotationRate;
            p.telemetry.hz = live.hz;
          }
        }
      }

      // While the room is being measured, live phones sit where the Rounds put them.
      if (liveSessionMode && performance.now() - lastRoundAt.current < MEASURED_FRESH_MS) {
        const liveIds = new Set(list.filter((p) => p.isLivePeer).map((p) => p.id));
        const targets = layoutFromRounds(roundsRef.current.getNodes(), liveIds, dims.w, stageSizeRef.current.w, stageSizeRef.current.h);
        if (targets) {
          for (const p of list) {
            const t = targets.get(p.id);
            if (!t || (dragRef.current?.phoneId === p.id && dragRef.current.moved)) continue;
            p.targetX = t.x;
            p.targetY = t.y;
          }
        }
      }

      // Smoothly glide non-dragged phones toward target coordinates
      for (const p of list) {
        if (dragRef.current?.phoneId === p.id && dragRef.current.moved) continue;
        p.x += (p.targetX - p.x) * Math.min(1, dt * 6.5);
        p.y += (p.targetY - p.y) * Math.min(1, dt * 6.5);
      }

      // Gentle ambient BeepBeep acoustic chirp pulse across the table every ~6 seconds
      autoChirpTimer -= dt;
      if (autoChirpTimer <= 0 && list.length > 0) {
        autoChirpTimer = 6.2;
        const emitter = list[Math.floor(Math.random() * list.length)];
        tableChirpsRef.current.push({ x: emitter.x, y: emitter.y, radius: 18, alpha: 0.55 });
        triggerChirpWave(emitter.world, false);
      }

      // Step tabletop chirp rings
      for (let i = tableChirpsRef.current.length - 1; i >= 0; i--) {
        const c = tableChirpsRef.current[i];
        c.radius += dt * 320;
        c.alpha = Math.max(0, c.alpha - dt * 0.72);
        if (c.alpha <= 0.01) tableChirpsRef.current.splice(i, 1);
      }

      // Compute pairwise distances, facing edges, and aligned crossing lanes!
      const nearestFor = new Map<string, NeighborLink>();
      const pairOverlays: PairOverlay[] = [];

      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i];
          const b = list[j];
          const m = measurePair(a, b, dims.w, dims.h);
          const pairKey = `${a.id}|${b.id}`;
          const existingVisit = visitsRef.current.get(pairKey);

          const phase: "far" | "curious" | "docked" =
            m.distCm <= DOCK_DIST_CM || (existingVisit && m.distCm <= UNDOCK_DIST_CM)
              ? "docked"
              : m.distCm <= CURIOUS_DIST_CM
                ? "curious"
                : "far";

          pairOverlays.push({
            key: pairKey,
            ax: m.ax,
            ay: m.ay,
            bx: m.bx,
            by: m.by,
            mx: (m.ax + m.bx) * 0.5,
            my: (m.ay + m.by) * 0.5,
            distCm: m.distCm,
            phase,
            aLabel: a.world.homeDino.name,
            bLabel: b.world.homeDino.name,
          });

          // Broadcast live pair distances to real phones when live session mode is active
          // Phones prefer their own measured distance while it is fresh, so this only steers them
          // when nobody is measuring (dragging the cards by hand).
          if (liveSessionMode && a.isLivePeer && b.isLivePeer && now - lastUiSync > 200) {
            const angleDeg = (Math.atan2(b.x - a.x, -(b.y - a.y)) * 180) / Math.PI;
            dinoRef.current.sendRoomDistance({ a: a.id, b: b.id, cm: m.distCm, angleDeg });
          }

          // Update nearest neighbor for A and B
          const curA = nearestFor.get(a.id);
          if (!curA || m.distCm < curA.distCm) {
            nearestFor.set(a.id, {
              peerId: b.id,
              label: b.label,
              dinoName: b.world.homeDino.name,
              species: b.species,
              distCm: m.distCm,
              edge: m.edgeA,
              phase,
              battery: b.telemetry.battery,
              platform: b.platform,
            });
          }
          const curB = nearestFor.get(b.id);
          if (!curB || m.distCm < curB.distCm) {
            nearestFor.set(b.id, {
              peerId: a.id,
              label: a.label,
              dinoName: a.world.homeDino.name,
              species: a.species,
              distCm: m.distCm,
              edge: m.edgeB,
              phase,
              battery: a.telemetry.battery,
              platform: a.platform,
            });
          }

          // --- CROSS-SCREEN DOCKING ORCHESTRATION ---
          if (phase === "docked" && !existingVisit) {
            // Pick traveler (a) -> host (b), as long as a isn't already hosting someone and isn't already away!
            const aCanTravel = a.world.homeDino.aiState !== "away" && a.world.homeDino.aiState !== "crossing_out" && a.world.visitors.length === 0;
            const bCanTravel = b.world.homeDino.aiState !== "away" && b.world.homeDino.aiState !== "crossing_out" && b.world.visitors.length === 0;
            const traveler = aCanTravel ? a : bCanTravel ? b : null;
            const host = traveler === a ? b : a;
            if (traveler && host && host.world.homeDino.aiState !== "away") {
              const exitEdge = traveler === a ? m.edgeA : m.edgeB;
              const enterEdge = traveler === a ? m.edgeB : m.edgeA;
              const laneOut = traveler === a ? m.laneA : m.laneB;
              const laneIn = traveler === a ? m.laneB : m.laneA;

              visitsRef.current.set(pairKey, {
                travelerId: traveler.id,
                hostId: host.id,
                exitEdge,
                enterEdge,
                laneA: laneOut,
                laneB: laneIn,
              });

              // Pre-open bridge on host right as traveler begins sprinting!
              host.world.portal.edge = enterEdge;
              host.world.portal.lane = laneIn;
              host.world.portal.mode = "bridge";
              host.world.portal.targetOpen = 1;
              host.world.portal.neighborName = traveler.world.homeDino.name;
              host.world.portal.neighborColor = SPECIES_CATALOG[traveler.species].accent;

              startHomeCrossOut(traveler.world, {
                targetPeerId: host.id,
                targetLabel: host.world.homeDino.name,
                exitEdge,
                laneRatio: laneOut,
              });
            }
          } else if (phase !== "docked" && existingVisit) {
            // Phones separated -> send visitor running back home across the bridge!
            const host = list.find((p) => p.id === existingVisit.hostId);
            const traveler = list.find((p) => p.id === existingVisit.travelerId);
            visitsRef.current.delete(pairKey);
            if (host && host.world.visitors.some((v) => v.ownerPeerId === existingVisit.travelerId)) {
              sendVisitorHome(host.world, existingVisit.travelerId);
            } else if (traveler && traveler.world.homeDino.aiState === "away") {
              bringHomeBackIn(traveler.world, existingVisit.exitEdge, existingVisit.laneA);
            }
          }
        }
      }

      // Step every phone's Tamagotchi meadow & render its pixel canvas!
      for (const p of list) {
        const neighbor = nearestFor.get(p.id) ?? null;

        // Keep bridge lane synced with exact visual alignment while docked!
        for (const v of visitsRef.current.values()) {
          if (v.travelerId === p.id) p.world.portal.lane = v.laneA;
          else if (v.hostId === p.id) p.world.portal.lane = v.laneB;
        }

        stepMeadow(p.world, dt, p.telemetry, neighbor, {
          onHomeCrossedOut: (info) => {
            const target = list.find((other) => other.id === info.targetPeerId);
            if (!target) return;
            // Find aligned entry edge & lane
            let enterEdge = oppositeEdge(info.exitEdge);
            let laneIn = info.laneRatio;
            for (const v of visitsRef.current.values()) {
              if (v.travelerId === p.id && v.hostId === target.id) {
                enterEdge = v.enterEdge;
                laneIn = v.laneB;
                break;
              }
            }
            spawnVisitingDino(target.world, {
              peerId: p.id,
              species: info.species,
              dinoName: info.dinoName,
              enterEdge,
              laneRatio: laneIn,
              fromBattery: p.telemetry.battery,
              fromPlatform: p.platform,
              hostBattery: target.telemetry.battery,
              hostPlatform: target.platform,
            });
            // Real phones run their own visits from the distances they get (measured, or set
            // here by hand): the table only mirrors them, so it sends no visit events itself.
          },
          onVisitorReturnedOut: (info) => {
            const home = list.find((other) => other.id === info.visitorPeerId);
            if (!home) return;
            bringHomeBackIn(home.world, oppositeEdge(info.exitEdge), info.laneRatio);
          },
        });

        const canvas = canvasMapRef.current.get(p.id);
        if (canvas) {
          const rect = canvas.getBoundingClientRect();
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const cw = Math.max(1, Math.round(rect.width * dpr));
          const ch = Math.max(1, Math.round(rect.height * dpr));
          if (canvas.width !== cw || canvas.height !== ch) {
            canvas.width = cw;
            canvas.height = ch;
          }
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            renderMeadowCanvas(ctx, rect.width, rect.height, p.world, spritesRef.current);
          }
        }
      }

      // Sync lightweight DOM frame positions + rulers at ~30 Hz (canvases stay locked at 60 FPS!)
      if (now - lastUiSync > 28) {
        lastUiSync = now;
        setRenderPhones(
          list.map((p) => ({
            id: p.id,
            label: p.label,
            platform: p.platform,
            species: p.species,
            dinoName: p.world.homeDino.name,
            x: p.x,
            y: p.y,
            rollDeg: p.telemetry.rollDeg,
            pitchDeg: p.telemetry.pitchDeg,
            pose: p.telemetry.pose,
            batteryPct: p.telemetry.battery !== null ? Math.round(p.telemetry.battery * 100) : null,
            coins: p.world.stats.coins,
            isAway: p.world.homeDino.aiState === "away",
            visitorCount: p.world.visitors.length,
            isLivePeer: Boolean(p.isLivePeer),
            shake: p.world.screenShake > 0.2 ? Math.sin(now * 0.08) * p.world.screenShake * 1.8 : 0,
          })),
        );
        setPairs(pairOverlays);
        setTableChirps(tableChirpsRef.current.map((c) => ({ ...c })));
      }

      raf = window.requestAnimationFrame(tick);
    };

    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [viewMode, liveSessionMode]);

  // Unified drag-phone / tap-meadow pointer handling!
  const startPhonePointer = (e: React.PointerEvent, phoneId: string, fromCanvas: boolean) => {
    const p = phonesRef.current.find((x) => x.id === phoneId);
    if (!p) return;
    setSelectedId(phoneId);
    dragRef.current = {
      phoneId,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPhoneX: p.x,
      startPhoneY: p.y,
      moved: false,
      fromCanvas,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const movePhonePointer = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(dx, dy) > 6) {
      drag.moved = true;
      setActivePreset("custom");
    }
    if (!drag.moved) return;

    const p = phonesRef.current.find((x) => x.id === drag.phoneId);
    if (!p) return;
    const dims = phoneDimsRef.current;
    const nx = Math.max(dims.w * 0.5 + 12, Math.min(stageSize.w - dims.w * 0.5 - 12, drag.startPhoneX + dx));
    const ny = Math.max(dims.h * 0.5 + 68, Math.min(stageSize.h - dims.h * 0.5 - 92, drag.startPhoneY + dy));
    p.x = nx;
    p.y = ny;
    p.targetX = nx;
    p.targetY = ny;
  };

  const endPhonePointer = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    // If it was a quick tap inside the canvas (not a drag!), interact directly with the Tamagotchi!
    if (!drag.moved && drag.fromCanvas) {
      const p = phonesRef.current.find((x) => x.id === drag.phoneId);
      const canvas = canvasMapRef.current.get(drag.phoneId);
      if (p && canvas) {
        const { wx, wy } = clientToMeadowCoords(canvas, e.clientX, e.clientY);
        handleMeadowTap(p.world, wx, wy);
      }
    }
  };

  if (viewMode === "phone" && isValidLive) {
    // A real phone needs the microphone and the room's Rounds: that is /phone (Dino is its
    // first view). This page's own phone mode stays as the offline demo.
    return (
      <main className="flex h-dvh w-screen items-center justify-center bg-ink-0 p-6">
        <Link
          href={`/phone?code=${resolvedCode}`}
          className="flex h-12 items-center justify-center rounded-[8px] bg-signal px-5 text-[14px] font-semibold text-ink-0"
        >
          Entrar con este celular a {resolvedCode}
        </Link>
      </main>
    );
  }

  if (viewMode === "phone") {
    return (
      <main className="h-dvh w-screen overflow-hidden bg-[#323e4f]">
        <DinoPhoneView
          sessionCode={resolvedCode}
          onSwitchToStage={() => setViewMode("stage")}
        />
      </main>
    );
  }

  const selectedPhone = renderPhones.find((p) => p.id === selectedId) ?? renderPhones[0];
  const anyVisiting = renderPhones.some((p) => p.visitorCount > 0 || p.isAway);

  return (
    <main
      ref={stageRef}
      className="relative h-dvh w-screen select-none overflow-hidden bg-ink-0 text-text"
    >
      {/* Measured BeepBeep tabletop grid (10 cm minor / 50 cm major, matching DESIGN.md) */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: `
            linear-gradient(to right, rgba(255,255,255,0.035) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(255,255,255,0.035) 1px, transparent 1px),
            linear-gradient(to right, rgba(255,255,255,0.085) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(255,255,255,0.085) 1px, transparent 1px)
          `,
          backgroundSize: "40px 40px, 40px 40px, 200px 200px, 200px 200px",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,rgba(8,10,13,0.72)_100%)]"
      />

      {/* Acoustic Chirp Waves & Live Hairline Distance Rulers SVG Layer */}
      <svg className="pointer-events-none absolute inset-0 z-10 h-full w-full" aria-hidden>
        {tableChirps.map((c, idx) => (
          <circle
            key={idx}
            cx={c.x}
            cy={c.y}
            r={c.radius}
            fill="none"
            stroke="#c6f135"
            strokeWidth="1.5"
            opacity={c.alpha}
          />
        ))}

        {pairs.map((pr) => {
          const isDocked = pr.phase === "docked";
          const isCurious = pr.phase === "curious";
          const stroke = isDocked ? "#c6f135" : isCurious ? "#c6f135" : "#4b5563";
          return (
            <g key={pr.key}>
              {isDocked && (
                <line
                  x1={pr.ax}
                  y1={pr.ay}
                  x2={pr.bx}
                  y2={pr.by}
                  stroke="#c6f135"
                  strokeWidth="10"
                  strokeLinecap="round"
                  opacity="0.28"
                />
              )}
              <line
                x1={pr.ax}
                y1={pr.ay}
                x2={pr.bx}
                y2={pr.by}
                stroke={stroke}
                strokeWidth={isDocked ? 2.5 : isCurious ? 1.5 : 1}
                strokeDasharray={isCurious ? "5 4" : undefined}
                opacity={isDocked ? 1 : isCurious ? 0.9 : 0.55}
              />
              <circle cx={pr.ax} cy={pr.ay} r={isDocked ? 4 : 2.5} fill={stroke} />
              <circle cx={pr.bx} cy={pr.by} r={isDocked ? 4 : 2.5} fill={stroke} />
            </g>
          );
        })}
      </svg>

      {/* Midpoint cm Ruler Badges */}
      <div className="pointer-events-none absolute inset-0 z-30">
        {pairs.map((pr) => (
          <div
            key={`lbl-${pr.key}`}
            style={{
              transform: `translate3d(${pr.mx.toFixed(1)}px, ${(pr.my - 22).toFixed(1)}px, 0) translate(-50%, -50%)`,
            }}
            className={`num absolute left-0 top-0 whitespace-nowrap rounded-[6px] border px-2 py-0.5 text-[11px] font-medium shadow-md transition-colors ${
              pr.phase === "docked"
                ? "border-signal bg-signal text-ink-0 font-semibold"
                : pr.phase === "curious"
                  ? "border-signal/60 bg-ink-0/95 text-signal"
                  : "border-line bg-ink-0/90 text-text-dim"
            }`}
          >
            {pr.distCm.toFixed(1)} cm
            {pr.phase === "docked" ? " · Puente abierto" : pr.phase === "curious" ? " · Mirándose" : ""}
          </div>
        ))}
      </div>

      {/* Draggable Live Smartphone Frames on the Tabletop */}
      <div className="absolute inset-0 z-20">
        {renderPhones.map((p) => {
          const isSelected = p.id === selectedId;
          const spec = SPECIES_CATALOG[p.species];
          const rotY = Math.max(-22, Math.min(22, p.rollDeg * 0.45));
          const rotX = Math.max(-18, Math.min(18, -p.pitchDeg * 0.35));
          const shakeX = p.shake;

          return (
            <div
              key={p.id}
              style={{
                width: `${phoneDims.w}px`,
                height: `${phoneDims.h}px`,
                transform: `translate3d(${(p.x - phoneDims.w / 2 + shakeX).toFixed(1)}px, ${(p.y - phoneDims.h / 2).toFixed(1)}px, 0) perspective(900px) rotateY(${rotY.toFixed(1)}deg) rotateX(${rotX.toFixed(1)}deg)`,
              }}
              className={`absolute left-0 top-0 flex flex-col overflow-hidden rounded-[26px] border-2 bg-ink-2 p-[7px] shadow-[0_24px_65px_rgba(0,0,0,0.72)] transition-[border-color,box-shadow] duration-150 ${
                isSelected
                  ? "border-signal shadow-[0_0_0_1px_rgba(198,241,53,0.45),0_26px_70px_rgba(0,0,0,0.82)]"
                  : "border-line-strong hover:border-text-faint"
              }`}
            >
              {/* Drag Handle Top Bezel (Dynamic Island + Name + Telemetry) */}
              <div
                onPointerDown={(e) => startPhonePointer(e, p.id, false)}
                onPointerMove={movePhonePointer}
                onPointerUp={endPhonePointer}
                onPointerCancel={endPhonePointer}
                className="flex cursor-grab items-center justify-between gap-1.5 px-2 pb-1.5 pt-0.5 active:cursor-grabbing"
                title="Arrastrá este celular por la mesa"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: spec.accent }} aria-hidden />
                  <span className="truncate text-[11px] font-semibold text-text">{p.label}</span>
                </div>
                <div className="num flex shrink-0 items-center gap-1.5 text-[10px] text-text-dim">
                  {p.batteryPct !== null && (
                    <span className={p.batteryPct < 25 ? "text-lost font-semibold" : ""}>{p.batteryPct}%</span>
                  )}
                  <span className="text-connecting">{p.coins}m</span>
                </div>
              </div>

              {/* Crisp Pixel-Art Tamagotchi Screen */}
              <div className="relative flex-1 overflow-hidden rounded-[18px] border border-black/70 bg-[#323e4f]">
                <canvas
                  ref={(el) => {
                    if (el) canvasMapRef.current.set(p.id, el);
                    else canvasMapRef.current.delete(p.id);
                  }}
                  onPointerDown={(e) => startPhonePointer(e, p.id, true)}
                  onPointerMove={movePhonePointer}
                  onPointerUp={endPhonePointer}
                  onPointerCancel={endPhonePointer}
                  className="block h-full w-full cursor-pointer touch-none"
                />

                {/* Only show visit status badge inside canvas when a cross-screen visit is happening */}
                {(p.visitorCount > 0 || p.isAway) && (
                  <div className="pointer-events-none absolute left-2 top-2 flex items-center gap-1.5 rounded-full border border-white/15 bg-ink-0/85 px-2 py-0.5 text-[10px] font-medium text-text">
                    {p.visitorCount > 0 && <span className="text-signal">+{p.visitorCount} visita</span>}
                    {p.isAway && <span className="text-connecting">de visita →</span>}
                  </div>
                )}
              </div>

              {/* Minimal phone chin */}
              <div
                onPointerDown={(e) => startPhonePointer(e, p.id, false)}
                onPointerMove={movePhonePointer}
                onPointerUp={endPhonePointer}
                onPointerCancel={endPhonePointer}
                className="flex cursor-grab items-center justify-between px-2 pt-1.5 text-[10px] text-text-faint active:cursor-grabbing"
              >
                <span className="truncate">{p.dinoName} · {p.platform}</span>
                {(p.pose === "face-down" || Math.abs(p.rollDeg) > 10 || p.isLivePeer) && (
                  <span className="num">
                    {p.pose === "face-down"
                      ? "Durmiendo"
                      : Math.abs(p.rollDeg) > 10
                        ? `${Math.round(p.rollDeg)}°`
                        : "En vivo"}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Top Command Header */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-40 flex flex-wrap items-center justify-between gap-2 p-3 sm:p-4">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-[12px] border border-line-strong bg-ink-1/95 p-1.5 pl-3 shadow-[0_12px_36px_rgba(0,0,0,0.55)]">
          <Link href="/" className="flex items-center gap-2 text-[14px] font-semibold">
            <Mark size={16} />
            <span>{copy.appName}</span>
          </Link>
          <span className="h-4 w-px bg-line" aria-hidden />
          <span className="text-[12px] font-medium text-signal">Dino Tamagotchi</span>
          <span className="h-4 w-px bg-line" aria-hidden />

          {/* View Mode Toggle: Mesa Demo vs Mi Celu */}
          <div className="flex items-center rounded-[8px] border border-line bg-ink-0 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setViewMode("stage")}
              className="rounded-[6px] bg-signal px-2.5 py-1 font-semibold text-ink-0"
            >
              Mesa ({phoneCount})
            </button>
            <button
              type="button"
              onClick={() => setViewMode("phone")}
              className="rounded-[6px] px-2.5 py-1 font-medium text-text-dim transition-colors hover:text-text"
            >
              Mi Celu
            </button>
          </div>

          {isValidLive && (
            <button
              type="button"
              onClick={() => {
                const next = !liveSessionMode;
                setLiveSessionMode(next);
                if (!next) initDemoPhones(stageSize.w, stageSize.h);
              }}
              className={`inline-flex h-7 items-center gap-1.5 rounded-[7px] border px-2.5 text-[11px] font-medium transition-colors ${
                liveSessionMode
                  ? "border-signal bg-signal/15 text-signal"
                  : "border-line bg-ink-2 text-text-dim hover:text-text"
              }`}
            >
              <span className="state-dot" data-state={liveSessionMode ? "ready" : "connecting"} aria-hidden />
              Sesión · {resolvedCode}
            </button>
          )}

          {measuring && (
            <button
              type="button"
              onClick={() => rounds.setRunning((v) => !v)}
              title={rounds.problem ?? "Mide las distancias reales con sonido y acomoda los celulares en la mesa"}
              className={`inline-flex h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-[11px] font-semibold transition-colors ${
                rounds.running
                  ? "border border-lost/60 bg-lost/15 text-lost"
                  : "bg-signal text-ink-0 hover:opacity-90"
              }`}
            >
              {rounds.running ? `Parar · ${rounds.rounds}` : `Medir (${rounds.ready.length} listos)`}
            </button>
          )}
        </div>

        {/* One-Click Hackathon Story Presets! */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-[12px] border border-line-strong bg-ink-1/95 p-1.5 shadow-[0_12px_36px_rgba(0,0,0,0.55)]">
          <button
            type="button"
            onClick={() => applyPreset("far")}
            className={`h-8 rounded-[7px] border px-2.5 text-[12px] font-medium transition-colors ${
              activePreset === "far"
                ? "border-signal/60 bg-signal/15 text-signal"
                : "border-line bg-ink-2 text-text-dim hover:text-text"
            }`}
          >
            1. Lejos
          </button>
          <button
            type="button"
            onClick={() => applyPreset("curious")}
            className={`h-8 rounded-[7px] border px-2.5 text-[12px] font-medium transition-colors ${
              activePreset === "curious"
                ? "border-signal/60 bg-signal/15 text-signal"
                : "border-line bg-ink-2 text-text-dim hover:text-text"
            }`}
          >
            2. Mirándose
          </button>
          <button
            type="button"
            onClick={() => applyPreset("docked")}
            className={`h-8 rounded-[7px] px-3 text-[12px] font-semibold transition-opacity ${
              activePreset === "docked"
                ? "bg-signal text-ink-0"
                : "bg-signal/90 text-ink-0 hover:opacity-95"
            }`}
          >
            3. Pegar y cruzar
          </button>

          {anyVisiting && (
            <button
              type="button"
              onClick={callAllVisitorsHome}
              className="h-8 rounded-[7px] border border-connecting/60 bg-connecting/15 px-2.5 text-[12px] font-medium text-connecting transition-colors hover:bg-connecting/25"
            >
              Separar
            </button>
          )}

          <span className="h-4 w-px bg-line" aria-hidden />

          <button
            type="button"
            onClick={addDemoPhone}
            disabled={phoneCount >= 4 || liveSessionMode}
            className="inline-flex h-8 items-center gap-1 rounded-[7px] border border-line bg-ink-2 px-2.5 text-[12px] font-medium text-text-dim transition-colors hover:border-signal/60 hover:text-signal disabled:opacity-35"
          >
            <PlusIcon size={13} />
            Celu
          </button>

          <button
            type="button"
            onClick={() => {
              dinoAudio.muted = !muted;
              setMuted(!muted);
            }}
            aria-label={muted ? "Activar audio 8-bit" : "Silenciar audio 8-bit"}
            className="flex h-8 w-8 items-center justify-center rounded-[7px] border border-line bg-ink-2 text-text-dim transition-colors hover:border-signal/60 hover:text-text"
          >
            {muted ? (
              <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                <path d="M3 8H7L12 4V16L7 12H3V8Z" />
                <path d="M15 8L18 12M18 8L15 12" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                <path d="M3 8H7L12 4V16L7 12H3V8Z" />
                <path d="M15 7.5A4 4 0 0 1 15 12.5" />
              </svg>
            )}
          </button>
        </div>
      </header>

      {/* Minimal Bottom Controls for Selected Phone */}
      <div className="pointer-events-none absolute inset-x-0 bottom-[74px] z-40 flex flex-col items-center px-4">
        {selectedPhone && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-[12px] border border-line-strong bg-ink-1/95 p-1.5 pl-3 shadow-[0_14px_40px_rgba(0,0,0,0.65)]">
            <div className="flex items-center gap-2 pr-1">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ background: SPECIES_CATALOG[selectedPhone.species].accent }}
                aria-hidden
              />
              <span className="text-[12px] font-semibold text-text">{selectedPhone.dinoName}</span>
            </div>

            <span className="h-4 w-px bg-line" aria-hidden />

            <button
              type="button"
              onClick={() => {
                const p = phonesRef.current.find((x) => x.id === selectedId);
                if (p) petHomeDino(p.world);
              }}
              className="h-8 rounded-[7px] border border-line bg-ink-2 px-2.5 text-[11px] font-medium text-text transition-colors hover:border-signal/60 hover:text-signal"
            >
              Mimos
            </button>
            <button
              type="button"
              onClick={() => {
                const p = phonesRef.current.find((x) => x.id === selectedId);
                if (p) dropSnackForDino(p.world);
              }}
              className="h-8 rounded-[7px] border border-line bg-ink-2 px-2.5 text-[11px] font-medium text-text transition-colors hover:border-signal/60 hover:text-signal"
            >
              Snack
            </button>
            <button
              type="button"
              onClick={() => pulseTilt(1)}
              className="h-8 rounded-[7px] border border-line bg-ink-2 px-2.5 text-[11px] font-medium text-text-dim transition-colors hover:border-signal/60 hover:text-text"
              title="Simular inclinación del giroscopio"
            >
              Inclinar
            </button>
            <button
              type="button"
              onClick={triggerSelectedShake}
              className="h-8 rounded-[7px] border border-line bg-ink-2 px-2.5 text-[11px] font-medium text-text-dim transition-colors hover:border-connecting/60 hover:text-connecting"
              title="Simular sacudida del acelerómetro"
            >
              Sacudir
            </button>
            <button
              type="button"
              onClick={toggleSelectedSleep}
              className={`h-8 rounded-[7px] border px-2.5 text-[11px] font-medium transition-colors ${
                selectedPhone.pose === "face-down"
                  ? "border-signal/60 bg-signal/15 text-signal"
                  : "border-line bg-ink-2 text-text-dim hover:text-text"
              }`}
              title="Simular celular boca abajo"
            >
              {selectedPhone.pose === "face-down" ? "Despertar" : "Boca abajo"}
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
