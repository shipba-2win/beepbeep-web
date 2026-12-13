"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Mark } from "@/components/ui/Mark";
import { copy } from "@/lib/copy";
import { readBattery } from "@/lib/motion/device";
import { attitude, flatOrientationToQuat } from "@/lib/motion/orientation";
import {
  type DinoEventPayload,
  type DinoSpecies,
  type DinoStatePayload,
  type EdgeSide,
  type Member,
  type PeerId,
  type RoomDistancePayload,
  SessionCode,
} from "@/lib/motion/protocol";
import { useMotionSession } from "@/lib/motion/useMotionSession";
import { useMap } from "@/lib/store";
import { dinoAudio } from "./audio";
import {
  bringHomeBackIn,
  createMeadowWorld,
  getDinoMood,
  handleMeadowTap,
  sendVisitorHome,
  setMeadowDinoSpecies,
  spawnVisitingDino,
  startHomeCrossOut,
  stepMeadow,
  triggerChirpWave,
} from "./meadowEngine";
import { clientToMeadowCoords, renderMeadowCanvas } from "./meadowRenderer";
import { getLoadedDinoSprites, loadDinoSprites, type DinoSpriteBundle } from "./sprites";
import {
  CURIOUS_DIST_CM,
  DOCK_DIST_CM,
  IDLE_TELEMETRY,
  SPECIES_CATALOG,
  SPECIES_LIST,
  UNDOCK_DIST_CM,
  oppositeEdge,
  speciesForPeer,
  type MeadowWorld,
  type NeighborLink,
  type PhoneTelemetryInput,
} from "./types";

const SPECIES_KEY = "beepbeep.dino.species";

export interface ExternalPhoneDinoSession {
  selfId: PeerId;
  selfName: string;
  members: Member[];
  connection: string;
  dinoStates: Record<PeerId, DinoStatePayload>;
  pairDistances: React.RefObject<Map<string, RoomDistancePayload>>;
  sendDinoState: (state: DinoStatePayload) => void;
  sendDinoEvent: (event: DinoEventPayload) => void;
  sendRoomDistance: (distance: RoomDistancePayload) => void;
  subscribeDinoEvents: (listener: (peerId: PeerId, event: DinoEventPayload) => void) => () => void;
  telemetryRef?: React.RefObject<PhoneTelemetryInput>;
  battery?: number | null;
  platform?: string | null;
}

export interface DinoPhoneViewProps {
  sessionCode: string;
  externalSession?: ExternalPhoneDinoSession;
  embedded?: boolean;
  activeSubMode?: "dino" | "radar" | "sensor";
  onSubModeChange?: (mode: "dino" | "radar" | "sensor") => void;
  onExit?: () => void;
  onSwitchToStage?: () => void;
}

interface HudReadout {
  coins: number;
  species: DinoSpecies;
  dinoName: string;
  isAway: boolean;
  visitorCount: number;
  nearestPeer: { id: string; label: string; dinoName: string; species: DinoSpecies; distCm: number | null } | null;
}

export function DinoPhoneView({
  sessionCode,
  externalSession,
  embedded = false,
  activeSubMode = "dino",
  onSubModeChange,
  onExit,
  onSwitchToStage,
}: DinoPhoneViewProps) {
  const validLiveCode = SessionCode.safeParse(sessionCode).success && sessionCode !== "DEMO42";
  const ownSession = useMotionSession({
    code: validLiveCode ? sessionCode : "DEMO42",
    name: "Mi Celu",
    role: "peer",
    device: null,
    enabled: !externalSession && validLiveCode,
  });

  const selfId = externalSession?.selfId ?? ownSession.selfId;
  const selfName = externalSession?.selfName ?? "Mi Celu";
  const members = externalSession?.members ?? ownSession.members;
  const connection = externalSession?.connection ?? (validLiveCode ? ownSession.connection : "connected");
  const dinoStates = externalSession?.dinoStates ?? ownSession.dinoStates;
  const pairDistancesRef = externalSession?.pairDistances ?? ownSession.pairDistances;
  const sendDinoState = externalSession?.sendDinoState ?? ownSession.sendDinoState;
  const sendDinoEvent = externalSession?.sendDinoEvent ?? ownSession.sendDinoEvent;
  const sendRoomDistance = externalSession?.sendRoomDistance ?? ownSession.sendRoomDistance;
  const subscribeDinoEvents = externalSession?.subscribeDinoEvents ?? ownSession.subscribeDinoEvents;

  const [species, setSpecies] = useState<DinoSpecies>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem(SPECIES_KEY);
      if (saved && SPECIES_LIST.includes(saved as DinoSpecies)) return saved as DinoSpecies;
    }
    return speciesForPeer(selfId);
  });
  const [muted, setMuted] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const spritesRef = useRef<DinoSpriteBundle | null>(getLoadedDinoSprites());
  const worldRef = useRef<MeadowWorld | null>(null);
  const localTelemetryRef = useRef<PhoneTelemetryInput>({ ...IDLE_TELEMETRY });
  const membersRef = useRef(members);
  const dinoStatesRef = useRef(dinoStates);
  const lastDockedPeerRef = useRef<string | null>(null);

  useEffect(() => {
    membersRef.current = members;
  }, [members]);

  useEffect(() => {
    dinoStatesRef.current = dinoStates;
  }, [dinoStates]);

  // Create meadow world once in effect (React 19 strict ref rule)
  useEffect(() => {
    if (!worldRef.current) {
      worldRef.current = createMeadowWorld({
        peerId: selfId,
        phoneLabel: selfName,
        species,
        dinoName: SPECIES_CATALOG[species].defaultName,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [hud, setHud] = useState<HudReadout>({
    coins: 3,
    species,
    dinoName: SPECIES_CATALOG[species].defaultName,
    isAway: false,
    visitorCount: 0,
    nearestPeer: null,
  });

  // Load sprites
  useEffect(() => {
    let alive = true;
    loadDinoSprites().then((bundle) => {
      if (alive) spritesRef.current = bundle;
    });
    return () => {
      alive = false;
    };
  }, []);

  // Listen to real device orientation/motion/battery when standalone (not embedded in PhoneView)
  useEffect(() => {
    if (externalSession?.telemetryRef) return;
    let alive = true;
    readBattery().then((b) => {
      if (alive) localTelemetryRef.current.battery = b;
    });
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.alpha == null && e.beta == null) return;
      const a = attitude(flatOrientationToQuat(e.alpha ?? 0, e.beta ?? 0, e.gamma ?? 0));
      localTelemetryRef.current.pitchDeg = a.pitch;
      localTelemetryRef.current.rollDeg = a.roll;
      localTelemetryRef.current.headingDeg = a.heading;
      localTelemetryRef.current.pose = a.pose;
      localTelemetryRef.current.hz = 20;
    };
    const onMotion = (e: DeviceMotionEvent) => {
      const acc = e.acceleration;
      const rot = e.rotationRate;
      localTelemetryRef.current.accel = acc && acc.x != null ? Math.hypot(acc.x ?? 0, acc.y ?? 0, acc.z ?? 0) : null;
      localTelemetryRef.current.rotationRate =
        rot && rot.alpha != null ? Math.hypot(rot.alpha ?? 0, rot.beta ?? 0, rot.gamma ?? 0) : null;
    };
    window.addEventListener("deviceorientation", onOrientation);
    window.addEventListener("devicemotion", onMotion);
    return () => {
      alive = false;
      window.removeEventListener("deviceorientation", onOrientation);
      window.removeEventListener("devicemotion", onMotion);
    };
  }, [externalSession]);

  // Broadcast Dino state periodically & whenever species changes
  const pushDinoState = useCallback(() => {
    const w = worldRef.current;
    if (!w) return;
    sendDinoState({
      species: w.homeDino.species,
      dinoName: w.homeDino.name,
      mood: getDinoMood(w),
      coins: w.stats.coins,
      energy: Math.round(w.stats.energy),
      happiness: Math.round(w.stats.happiness),
      visitingPeerId: w.homeDino.visitingPeerId,
    });
  }, [sendDinoState]);

  useEffect(() => {
    pushDinoState();
    const id = window.setInterval(pushDinoState, 3000);
    return () => window.clearInterval(id);
  }, [pushDinoState, species, connection]);

  // Subscribe to real WebSocket Dino events from other connected phones!
  useEffect(() => {
    return subscribeDinoEvents((fromPeerId, event) => {
      const w = worldRef.current;
      if (!w) return;

      if (event.action === "chirp") {
        triggerChirpWave(w, true);
        return;
      }

      if (event.action === "bump") {
        // Simultaneous phone tap detected by the relay! Deterministic initiator crosses over.
        if (event.targetPeerId !== selfId && fromPeerId !== selfId) return;
        const otherId = fromPeerId === selfId ? event.targetPeerId : fromPeerId;
        if (!otherId) return;
        const otherMember = membersRef.current.find((m) => m.id === otherId);
        const otherDino = dinoStatesRef.current[otherId];
        if (selfId < otherId) {
          startHomeCrossOut(w, {
            targetPeerId: otherId,
            targetLabel: otherDino?.dinoName ?? otherMember?.name ?? "Amigo",
            exitEdge: "right",
            laneRatio: 0.5,
          });
        }
        return;
      }

      if (event.action === "visit_arrive" && event.targetPeerId === selfId) {
        const fromMember = membersRef.current.find((m) => m.id === fromPeerId);
        const enterEdge = event.enterEdge ?? oppositeEdge(event.exitEdge ?? "right");
        spawnVisitingDino(w, {
          peerId: fromPeerId,
          species: event.species,
          dinoName: event.dinoName,
          enterEdge,
          laneRatio: event.laneRatio ?? 0.5,
          fromBattery: fromMember?.device?.battery ?? null,
          fromPlatform: fromMember?.device?.label ?? null,
          hostBattery: externalSession?.battery ?? localTelemetryRef.current.battery,
          hostPlatform: externalSession?.platform ?? localTelemetryRef.current.platform,
        });
        return;
      }

      if (event.action === "visit_return" && event.targetPeerId === selfId) {
        const enterEdge = event.enterEdge ?? oppositeEdge(event.exitEdge ?? "left");
        bringHomeBackIn(w, enterEdge, event.laneRatio ?? 0.5);
        return;
      }

      if (event.action === "visit_start" && event.targetPeerId === selfId) {
        // Pre-open the bridge on the receiving side as the friend starts running!
        const enterEdge = event.enterEdge ?? oppositeEdge(event.exitEdge ?? "right");
        w.portal.edge = enterEdge;
        w.portal.lane = event.laneRatio ?? 0.5;
        w.portal.mode = "bridge";
        w.portal.targetOpen = 1;
        w.portal.neighborName = event.dinoName;
        w.portal.neighborColor = SPECIES_CATALOG[event.species].accent;
      }
    });
  }, [subscribeDinoEvents, selfId, externalSession]);

  // Main 60 FPS loop
  useEffect(() => {
    let raf = 0;
    let prev = performance.now();
    let lastHudPush = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - prev) / 1000));
      prev = now;

      const world = worldRef.current;
      const canvas = canvasRef.current;
      if (world && canvas) {
        const telemetry = externalSession?.telemetryRef?.current ?? localTelemetryRef.current;
        if (externalSession?.battery !== undefined) telemetry.battery = externalSession.battery;
        if (externalSession?.platform !== undefined) telemetry.platform = externalSession.platform;

        // Resolve nearest neighbor (real session peers first, or solo virtual neighbor if activated)
        // "ready" (mic on, measuring) counts as present too; only a dropped seat is skipped.
        const otherPeers = membersRef.current.filter((m) => m.role === "peer" && m.id !== selfId && m.status !== "disconnected");
        let neighbor: NeighborLink | null = null;
        let hudPeer: HudReadout["nearestPeer"] = null;

        if (otherPeers.length > 0) {
          const mapState = useMap.getState();
          const selfPos = mapState.positions.get(selfId);

          let bestDist = Infinity;
          for (const p of otherPeers) {
            const pKey = selfId < p.id ? `${selfId}|${p.id}` : `${p.id}|${selfId}`;
            const relayDist = pairDistancesRef.current?.get(pKey);
            const mapPair = mapState.snapshot.distances.find(
              (d) => (d.a === selfId && d.b === p.id) || (d.b === selfId && d.a === p.id),
            );
            const posP = mapState.positions.get(p.id);
            const computedCm =
              relayDist?.cm ??
              mapPair?.cm ??
              (selfPos && posP ? Math.hypot(posP.x - selfPos.x, posP.z - selfPos.z) : null);

            const dInfo = dinoStatesRef.current[p.id];
            const pSpecies = dInfo?.species ?? speciesForPeer(p.id);
            const pDinoName = dInfo?.dinoName ?? SPECIES_CATALOG[pSpecies].defaultName;

            if (!hudPeer || (computedCm !== null && computedCm < bestDist)) {
              hudPeer = { id: p.id, label: p.name, dinoName: pDinoName, species: pSpecies, distCm: computedCm };
            }

            if (computedCm !== null && computedCm < bestDist) {
              bestDist = computedCm;
              let edge: EdgeSide = "right";
              if (relayDist?.angleDeg != null) {
                edge = angleToEdge(relayDist.angleDeg - telemetry.headingDeg);
              } else if (selfPos && posP) {
                const bearing = (Math.atan2(posP.x - selfPos.x, -(posP.z - selfPos.z)) * 180) / Math.PI;
                edge = angleToEdge(bearing - telemetry.headingDeg);
              }
              const wasDocked = lastDockedPeerRef.current === p.id;
              const phase =
                computedCm <= DOCK_DIST_CM || (wasDocked && computedCm <= UNDOCK_DIST_CM)
                  ? "docked"
                  : computedCm <= CURIOUS_DIST_CM
                    ? "curious"
                    : "far";
              neighbor = {
                peerId: p.id,
                label: p.name,
                dinoName: pDinoName,
                species: pSpecies,
                distCm: computedCm,
                edge,
                phase,
                battery: p.device?.battery ?? null,
                platform: p.device?.label ?? null,
              };
            }
          }
        }

        // Handle automatic docking & undocking cross-screen transitions!
        if (neighbor && neighbor.phase === "docked" && lastDockedPeerRef.current !== neighbor.peerId) {
          lastDockedPeerRef.current = neighbor.peerId;
          if (selfId < neighbor.peerId && world.homeDino.aiState !== "away" && world.homeDino.aiState !== "crossing_out") {
            // Real multi-phone mode: deterministic initiator crosses over!
            sendDinoEvent({
              action: "visit_start",
              targetPeerId: neighbor.peerId,
              species: world.homeDino.species,
              dinoName: world.homeDino.name,
              exitEdge: neighbor.edge,
              enterEdge: oppositeEdge(neighbor.edge),
              laneRatio: 0.5,
            });
            startHomeCrossOut(world, {
              targetPeerId: neighbor.peerId,
              targetLabel: neighbor.dinoName,
              exitEdge: neighbor.edge,
              laneRatio: 0.5,
            });
          }
        } else if ((!neighbor || neighbor.phase !== "docked") && lastDockedPeerRef.current) {
          const prevDocked = lastDockedPeerRef.current;
          lastDockedPeerRef.current = null;
          if (world.visitors.some((v) => v.ownerPeerId === prevDocked)) {
            sendVisitorHome(world, prevDocked);
          }
        }

        // Step Tamagotchi meadow simulation!
        stepMeadow(world, dt, telemetry, neighbor, {
          onHomeCrossedOut: (info) => {
            sendDinoEvent({
              action: "visit_arrive",
              targetPeerId: info.targetPeerId,
              species: info.species,
              dinoName: info.dinoName,
              exitEdge: info.exitEdge,
              enterEdge: oppositeEdge(info.exitEdge),
              laneRatio: info.laneRatio,
            });
          },
          onVisitorReturnedOut: (info) => {
            sendDinoEvent({
              action: "visit_return",
              targetPeerId: info.visitorPeerId,
              species: world.homeDino.species,
              dinoName: world.homeDino.name,
              exitEdge: info.exitEdge,
              enterEdge: oppositeEdge(info.exitEdge),
              laneRatio: info.laneRatio,
            });
          },
        });

        // Render crisp pixel canvas at full devicePixelRatio
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const targetW = Math.max(1, Math.round(rect.width * dpr));
        const targetH = Math.max(1, Math.round(rect.height * dpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          renderMeadowCanvas(ctx, rect.width, rect.height, world, spritesRef.current);
        }

        // Throttle React HUD readout updates to ~8 Hz
        if (now - lastHudPush > 120) {
          lastHudPush = now;
          setHud({
            coins: world.stats.coins,
            species: world.homeDino.species,
            dinoName: world.homeDino.name,
            isAway: world.homeDino.aiState === "away" || world.homeDino.aiState === "crossing_out",
            visitorCount: world.visitors.length,
            nearestPeer: hudPeer,
          });
        }
      }

      raf = window.requestAnimationFrame(tick);
    };

    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [selfId, externalSession, pairDistancesRef, sendDinoEvent]);

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const world = worldRef.current;
    if (!canvas || !world) return;
    const { wx, wy } = clientToMeadowCoords(canvas, e.clientX, e.clientY);
    handleMeadowTap(world, wx, wy);
  };

  const selectSpecies = (next: DinoSpecies) => {
    setSpecies(next);
    if (typeof window !== "undefined") localStorage.setItem(SPECIES_KEY, next);
    if (worldRef.current) {
      setMeadowDinoSpecies(worldRef.current, next);
      dinoAudio.playPet(next);
      pushDinoState();
    }
    setPickerOpen(false);
  };

  const toggleMute = () => {
    dinoAudio.muted = !muted;
    setMuted(!muted);
  };

  const triggerManualVisit = (targetPeerId: string, targetName: string) => {
    const w = worldRef.current;
    if (!w) return;
    sendRoomDistance({ a: selfId, b: targetPeerId, cm: 8, angleDeg: 90 });
    sendDinoEvent({
      action: "visit_start",
      targetPeerId,
      species: w.homeDino.species,
      dinoName: w.homeDino.name,
      exitEdge: "right",
      enterEdge: "left",
      laneRatio: 0.5,
    });
    startHomeCrossOut(w, {
      targetPeerId,
      targetLabel: targetName,
      exitEdge: "right",
      laneRatio: 0.5,
    });
  };

  const callBackOrReturn = () => {
    const w = worldRef.current;
    if (!w) return;
    if (w.visitors.length > 0) {
      const v = w.visitors[0];
      sendVisitorHome(w, v.ownerPeerId);
      sendRoomDistance({ a: selfId, b: v.ownerPeerId, cm: 68, angleDeg: 90 });
      return;
    }
    if (w.homeDino.aiState === "away" && w.homeDino.visitingPeerId) {
      const target = w.homeDino.visitingPeerId;
      sendRoomDistance({ a: selfId, b: target, cm: 68, angleDeg: 90 });
      bringHomeBackIn(w, w.homeDino.portalEdge ?? "right", 0.5);
    }
  };

  const spec = SPECIES_CATALOG[hud.species];

  return (
    <div className="relative h-full w-full select-none overflow-hidden bg-[#323e4f]">
      {/* Full-viewport crisp pixel-art meadow canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={onCanvasPointerDown}
        className="block h-full w-full cursor-pointer touch-none"
      />

      {/* Minimal single-row Top HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-3">
        <div className="pointer-events-auto relative flex flex-col gap-1.5">
          <div className="flex items-center gap-2 rounded-[10px] border border-line-strong bg-ink-0/88 px-2.5 py-1.5 shadow-lg">
            {!embedded && (
              <>
                <Link href="/" className="flex items-center text-text">
                  <Mark size={14} />
                </Link>
                <span className="h-3.5 w-px bg-line" aria-hidden />
              </>
            )}
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              className="flex items-center gap-2 rounded-[6px] px-1 py-0.5 text-left transition-colors hover:bg-ink-2"
              title="Cambiar dinosaurio"
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: spec.accent }} aria-hidden />
              <span className="text-[13px] font-semibold text-text">{hud.dinoName}</span>
            </button>
            <span className="h-3.5 w-px bg-line" aria-hidden />
            <span className="num text-[11px] text-connecting" title="Monedas">
              {hud.coins}
            </span>
          </div>

          {/* Compact 4-Dino Species Selector Popover */}
          {pickerOpen && (
            <div className="flex items-center gap-1 rounded-[10px] border border-line-strong bg-ink-1/95 p-1 shadow-xl">
              {SPECIES_LIST.map((sp) => {
                const info = SPECIES_CATALOG[sp];
                const active = sp === hud.species;
                return (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => selectSpecies(sp)}
                    className={`flex items-center gap-1.5 rounded-[7px] border px-2 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? "border-signal bg-signal/15 text-signal"
                        : "border-line bg-ink-2 text-text-dim hover:border-line-strong hover:text-text"
                    }`}
                  >
                    <span className="h-2 w-2 rounded-full" style={{ background: info.accent }} aria-hidden />
                    {info.defaultName}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          {onSwitchToStage && (
            <button
              type="button"
              onClick={onSwitchToStage}
              className="h-8 rounded-[8px] border border-signal/50 bg-ink-0/88 px-2.5 text-[11px] font-medium text-signal transition-colors hover:bg-signal/15"
            >
              Mesa
            </button>
          )}
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? "Activar sonido" : "Silenciar sonido"}
            className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-line-strong bg-ink-0/88 text-text-dim transition-colors hover:border-signal/60 hover:text-text"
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
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="h-8 rounded-[8px] border border-line-strong bg-ink-0/88 px-2.5 text-[11px] font-medium text-text-dim transition-colors hover:border-lost/60 hover:text-lost"
            >
              Salir
            </button>
          )}
        </div>
      </div>

      {/* Clean Bottom Overlay: contextual neighbor bridge (only when another peer is connected) + phone mode switcher */}
      <div
        className={`pointer-events-none absolute inset-x-0 z-20 flex flex-col items-center gap-2 px-3 ${
          embedded ? "bottom-4" : "bottom-4 md:bottom-[76px]"
        }`}
      >
        {hud.nearestPeer && (
          <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-line-strong bg-ink-0/92 px-3 py-1.5 text-[11px] shadow-xl">
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: SPECIES_CATALOG[hud.nearestPeer.species].accent }}
              aria-hidden
            />
            <span className="font-medium text-text">{hud.nearestPeer.dinoName}</span>
            {hud.nearestPeer.distCm !== null && (
              <span className="num text-signal">{Math.round(hud.nearestPeer.distCm)} cm</span>
            )}
            {!hud.isAway && hud.visitorCount === 0 ? (
              <button
                type="button"
                onClick={() => triggerManualVisit(hud.nearestPeer!.id, hud.nearestPeer!.dinoName)}
                className="rounded-full bg-signal px-2.5 py-0.5 text-[11px] font-semibold text-ink-0 hover:opacity-90"
              >
                Cruzar
              </button>
            ) : (
              <button
                type="button"
                onClick={callBackOrReturn}
                className="rounded-full border border-signal/60 bg-signal/15 px-2.5 py-0.5 text-[11px] font-medium text-signal"
              >
                {hud.isAway ? "Volver" : "Despedir"}
              </button>
            )}
          </div>
        )}

        {/* Embedded /phone 3-way switcher (Dino | Proximidad | Horizonte) */}
        {onSubModeChange && (
          <div
            role="tablist"
            aria-label="Modo del celular"
            className="pointer-events-auto grid grid-cols-3 rounded-full border border-line-strong bg-ink-1/95 p-1 shadow-[0_12px_40px_rgba(0,0,0,0.65)]"
          >
            {(
              [
                { id: "dino", label: "Dino" },
                { id: "radar", label: "Proximidad" },
                { id: "sensor", label: "Horizonte" },
              ] as const
            ).map((tab) => {
              const active = activeSubMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSubModeChange(tab.id)}
                  className={`min-w-[88px] rounded-full px-3.5 py-2 text-[11px] font-medium transition-colors ${
                    active ? "bg-signal font-semibold text-ink-0" : "text-text-dim hover:text-text"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Subtle connection tag if reconnecting */}
      {connection === "reconnecting" && (
        <div className="pointer-events-none absolute left-1/2 top-14 z-30 -translate-x-1/2 rounded-[8px] border border-connecting/50 bg-ink-0/95 px-3 py-1 text-[11px] text-connecting">
          {copy.state.reconnecting}…
        </div>
      )}
    </div>
  );
}

function angleToEdge(relativeDeg: number): EdgeSide {
  const norm = ((relativeDeg % 360) + 360) % 360;
  if (norm >= 315 || norm < 45) return "top";
  if (norm >= 45 && norm < 135) return "right";
  if (norm >= 135 && norm < 225) return "bottom";
  return "left";
}
