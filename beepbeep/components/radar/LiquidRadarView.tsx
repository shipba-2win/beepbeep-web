"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { DinoIcon, PlusIcon } from "@/components/bits/Icons";
import { Mark } from "@/components/ui/Mark";
import { copy } from "@/lib/copy";
import { identityColor } from "@/lib/identity";
import { type Member, type PeerId, SessionCode } from "@/lib/motion/protocol";
import { rememberSession, useLastSession } from "@/lib/sessionMemory";
import { useMap } from "@/lib/store";
import { useRelaySource } from "@/lib/useRelaySource";
import { useSimulator } from "@/lib/useSimulator";
import { ServerPanel, useServerRadar } from "./ServerRadar";
import { LiquidGlassCanvas, type LiquidGlassFrameState } from "./LiquidGlassCanvas";
import {
  clampToViewportRect,
  hexToRgb01,
  projectNodeToScreen,
  stepOrbPhysics,
  type PhysicsOrb,
  type RadarNodeInput,
} from "./proximityEngine";

const PEER_PALETTE = [
  "#c6f135", // signal lime
  "#38bdf8", // sky cyan
  "#fb7185", // coral rose
  "#fbbf24", // warm amber
  "#34d399", // emerald mint
  "#f97316", // vivid orange
  "#2dd4bf", // teal
  "#e2e8f0", // ice silver
];

const EXTRA_NAMES = ["Bauti", "Berni", "Tomi", "Uri", "Pixel 9", "Galaxy S25", "iPad Air", "Dummy"];

interface SandboxPeer {
  id: string;
  label: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  color: string;
}

const INITIAL_SANDBOX_PEERS: SandboxPeer[] = [
  { id: "p1", label: "iPhone 17", x: 14, z: -48, vx: 6, vz: 5, color: "#38bdf8" },
  { id: "p2", label: "Xiaomi 14", x: -42, z: 34, vx: -5, vz: -4, color: "#fb7185" },
  { id: "p3", label: "Dummy A", x: 138, z: -72, vx: -9, vz: 6, color: "#fbbf24" },
  { id: "p4", label: "Dummy B", x: -128, z: -98, vx: 8, vz: 7, color: "#34d399" },
  { id: "p5", label: "ThinkPad", x: 96, z: 126, vx: -6, vz: -8, color: "#f97316" },
];

const LOCK_THRESHOLD_CM = 26;
const RANGES_CM = [90, 140, 220] as const;

interface OverlaySnapshot {
  orbs: {
    id: string;
    label: string;
    color: string;
    isSelf: boolean;
    sx: number;
    sy: number;
    radius: number;
    distCm: number;
    inViewport: boolean;
    edgeX: number;
    edgeY: number;
    edgeAngle: number;
  }[];
  nearest: { label: string; distCm: number; color: string } | null;
  locked: boolean;
  onScreenCount: number;
  offScreenCount: number;
}

interface LiquidRadarViewProps {
  /** Optional session code override when embedded inside /phone. */
  sessionCode?: string | null;
  /** Reuse an already-open Motion session (from PhoneView) instead of opening a second WebSocket. */
  externalSession?: {
    selfId: PeerId;
    members: Member[];
    connection: string;
    /** Measured distance per pair ("a|b", sorted), from the room's Rounds. */
    pairDistances?: React.RefObject<Map<string, { cm: number | null }>>;
  };
  /** Compact embedded mode hides top navigation header when used inside PhoneView. */
  embedded?: boolean;
  /** Optional bottom pill mode switch callback when embedded in PhoneView. */
  activeSubMode?: "dino" | "radar" | "sensor";
  onSubModeChange?: (mode: "dino" | "radar" | "sensor") => void;
  /** Optional leave-session button rendered cleanly inside the top bar when embedded. */
  onExit?: () => void;
}

export function LiquidRadarView({
  sessionCode,
  externalSession,
  embedded = false,
  activeSubMode = "radar",
  onSubModeChange,
  onExit,
}: LiquidRadarViewProps) {
  const params = useSearchParams();
  const lastSession = useLastSession();
  const urlCode = (params.get("code") ?? "").toUpperCase();
  const resolvedCode = sessionCode ?? (urlCode || lastSession || "DEMO42");
  const isDemoSession = resolvedCode === "DEMO42";
  const isValidLive = SessionCode.safeParse(resolvedCode).success;

  // Source mode: "sandbox" (interactive drag & walk demo) or "session" (real WebSocket/simulator positions)
  // ?mode=server wins; a real code (prop or ?code=) opens straight into the live session;
  // otherwise the sandbox, until the user picks a mode.
  const liveFromRoute = SessionCode.safeParse(sessionCode ?? urlCode).success;
  const [pickedMode, setSourceMode] = useState<"sandbox" | "session" | "server" | null>(null);
  const sourceMode =
    pickedMode ??
    (params.get("mode") === "server"
      ? "server"
      : externalSession || liveFromRoute
        ? "session"
        : "sandbox");
  const [rangeIdx, setRangeIdx] = useState<number>(0);
  const [autoDrift, setAutoDrift] = useState<boolean>(true);
  const [compassFollow, setCompassFollow] = useState<boolean>(false);
  const [peerCount, setPeerCount] = useState<number>(INITIAL_SANDBOX_PEERS.length);

  const halfSpanCm = RANGES_CM[rangeIdx];

  // Keep latest externalSession in a ref so the 60 FPS loop reads it without restarting
  const externalSessionRef = useRef(externalSession);
  useEffect(() => {
    externalSessionRef.current = externalSession;
  }, [externalSession]);

  // Only open a RelaySource/Simulator when NOT sharing PhoneView's active WebSocket session!
  const needsOwnSource = sourceMode === "session" && !externalSession;
  // "server" mode is rendered by ServerRadar, which owns its connections.
  const server = useServerRadar(sourceMode === "server", isValidLive && !isDemoSession ? resolvedCode : "");
  const serverRef = useRef(server);
  serverRef.current = server;
  const sim = useSimulator(needsOwnSource && isDemoSession);
  const relay = useRelaySource(needsOwnSource && !isDemoSession && isValidLive ? resolvedCode : null);
  const activeSource = sim ?? relay;

  const containerRef = useRef<HTMLDivElement>(null);
  const sandboxPeersRef = useRef<SandboxPeer[]>(INITIAL_SANDBOX_PEERS.map((p) => ({ ...p })));
  const selfWorldRef = useRef<{ x: number; z: number; targetX: number; targetZ: number }>({
    x: 0,
    z: 0,
    targetX: 0,
    targetZ: 0,
  });
  const headingRef = useRef<number>(0);
  const orbsRef = useRef<Map<string, PhysicsOrb>>(new Map());
  const dragRef = useRef<{
    type: "orb" | "pan";
    orbId?: string;
    startX: number;
    startY: number;
    startWorldX: number;
    startWorldZ: number;
  } | null>(null);
  const lockRef = useRef<number>(0);
  const wasLockedRef = useRef<boolean>(false);
  const chirpRef = useRef<{ radius: number; alpha: number }>({ radius: 0, alpha: 0 });

  const shaderStateRef = useRef<LiquidGlassFrameState>({
    orbs: [],
    lockStrength: 0,
    lockColor: [0.14, 0.78, 0.36],
    chirpRadius: 0,
    chirpAlpha: 0,
    gridAngle: 0,
  });

  const [overlay, setOverlay] = useState<OverlaySnapshot>({
    orbs: [],
    nearest: null,
    locked: false,
    onScreenCount: 0,
    offScreenCount: 0,
  });

  // Remember session if live
  useEffect(() => {
    if (sourceMode === "session" && (isDemoSession || isValidLive)) {
      rememberSession(resolvedCode);
    }
  }, [sourceMode, isDemoSession, isValidLive, resolvedCode]);

  // Listen to real phone compass heading when enabled
  useEffect(() => {
    if (!compassFollow) {
      headingRef.current = 0;
      return;
    }
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.alpha == null) return;
      headingRef.current = (e.alpha * Math.PI) / 180;
    };
    window.addEventListener("deviceorientation", onOrientation);
    return () => window.removeEventListener("deviceorientation", onOrientation);
  }, [compassFollow]);

  // Trigger chirp ring when the live ranging source fires a chirp
  useEffect(() => {
    if (!activeSource) return;
    return activeSource.subscribeChirps(() => {
      chirpRef.current = { radius: 8, alpha: 0.9 };
    });
  }, [activeSource]);

  const emitChirp = useCallback(() => {
    chirpRef.current = { radius: 8, alpha: 0.95 };
  }, []);

  const addSandboxPeer = useCallback(() => {
    const list = sandboxPeersRef.current;
    if (list.length >= 10) return;
    const idx = list.length;
    const angle = Math.random() * Math.PI * 2;
    const dist = 55 + Math.random() * 115;
    list.push({
      id: `p-${Date.now()}-${idx}`,
      label: EXTRA_NAMES[idx % EXTRA_NAMES.length],
      x: selfWorldRef.current.x + Math.cos(angle) * dist,
      z: selfWorldRef.current.z + Math.sin(angle) * dist,
      vx: (Math.random() - 0.5) * 14,
      vz: (Math.random() - 0.5) * 14,
      color: PEER_PALETTE[(idx + 1) % PEER_PALETTE.length],
    });
    setPeerCount(list.length);
    emitChirp();
  }, [emitChirp]);

  const resetSandbox = useCallback(() => {
    sandboxPeersRef.current = INITIAL_SANDBOX_PEERS.map((p) => ({ ...p }));
    selfWorldRef.current = { x: 0, z: 0, targetX: 0, targetZ: 0 };
    setPeerCount(sandboxPeersRef.current.length);
    emitChirp();
  }, [emitChirp]);

  // Walk smoothly toward a clicked Minecraft off-screen edge dot!
  const walkToward = useCallback(
    (peerId: string) => {
      if (sourceMode !== "sandbox") return;
      const peer = sandboxPeersRef.current.find((p) => p.id === peerId);
      if (!peer) return;
      // Walk 70% of the way toward that peer so it glides right into the viewport & merges!
      const sw = selfWorldRef.current;
      sw.targetX = sw.x + (peer.x - sw.x) * 0.72;
      sw.targetZ = sw.z + (peer.z - sw.z) * 0.72;
      emitChirp();
    },
    [sourceMode, emitChirp],
  );

  // Main 60 FPS simulation + WebGL state sync loop
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let prev = performance.now();
    let lastOverlayPush = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.04, Math.max(0.001, (now - prev) / 1000));
      prev = now;

      const el = containerRef.current;
      const width = el?.clientWidth || window.innerWidth;
      const height = el?.clientHeight || window.innerHeight;
      const minDim = Math.min(width, height);
      const baseRadius = Math.max(44, Math.min(82, minDim * 0.145));

      // Step smooth self-walking interpolation in sandbox
      const sw = selfWorldRef.current;
      sw.x += (sw.targetX - sw.x) * Math.min(1, dt * 4.2);
      sw.z += (sw.targetZ - sw.z) * Math.min(1, dt * 4.2);

      // Step gentle autonomous drift in sandbox so devices naturally enter/exit viewport & collide
      if (sourceMode === "sandbox" && autoDrift && !reduced) {
        for (const p of sandboxPeersRef.current) {
          if (dragRef.current?.type === "orb" && dragRef.current.orbId === p.id) continue;
          p.x += p.vx * dt;
          p.z += p.vz * dt;
          const dx = p.x - sw.x;
          const dz = p.z - sw.z;
          const maxWander = halfSpanCm * 1.85;
          if (dx > maxWander) p.vx = -Math.abs(p.vx);
          if (dx < -maxWander) p.vx = Math.abs(p.vx);
          if (dz > maxWander) p.vz = -Math.abs(p.vz);
          if (dz < -maxWander) p.vz = Math.abs(p.vz);
        }
      }

      // Build current list of RadarNodeInputs
      const inputs: RadarNodeInput[] = [];
      let selfOrigin = { x: sw.x, z: sw.z };

      if (sourceMode === "sandbox") {
        inputs.push({ id: "self", label: "Vos", x: sw.x, z: sw.z, color: "#c6f135", isSelf: true, state: "ready" });
        for (const p of sandboxPeersRef.current) {
          inputs.push({ id: p.id, label: p.label, x: p.x, z: p.z, color: p.color, state: "ready" });
        }
      } else if (sourceMode === "server") {
        // Real data from beepbeep-server: the first device is the center, the rest sit at their aligned cm positions.
        const nodes = serverRef.current.getNodes();
        if (nodes.length > 0) {
          selfOrigin = { x: nodes[0].x, z: nodes[0].y };
          nodes.forEach((n, i) => {
            inputs.push({
              id: n.id,
              label: n.name,
              x: n.x,
              z: n.y,
              color: serverRef.current.colorFor(n.id),
              isSelf: i === 0,
              state: n.status === "ready" ? "ready" : "reconnecting",
            });
          });
        } else {
          inputs.push({ id: "self", label: "Vos", x: 0, z: 0, color: "#c6f135", isSelf: true, state: "connecting" });
        }
      } else if (externalSessionRef.current) {
        // Embedded inside PhoneView: reuse the phone's single WebSocket session directly!
        const ext = externalSessionRef.current;
        const peers = ext.members.filter((m) => m.role === "peer");
        const selfMember = peers.find((m) => m.id === ext.selfId);
        const others = peers.filter((m) => m.id !== ext.selfId);

        inputs.push({
          id: ext.selfId,
          label: selfMember ? `${selfMember.name} (Vos)` : "Vos",
          x: 0,
          z: 0,
          color: "#c6f135",
          isSelf: true,
          state: ext.connection === "connected" ? "ready" : "connecting",
        });

        // Arrange live session peers cleanly around self (uses real map positions if available, otherwise ring fallback until acoustic SDK distances arrive)
        const mapState = useMap.getState();
        const selfPt = mapState.positions.get(ext.selfId);
        others.forEach((m, idx) => {
          const pt = mapState.positions.get(m.id);
          const angle = (idx / Math.max(1, others.length)) * Math.PI * 2 - Math.PI / 2;
          // The measured distance gives the true radius; the direction is not known from one pair.
          const key = ext.selfId < m.id ? `${ext.selfId}|${m.id}` : `${m.id}|${ext.selfId}`;
          const measured = ext.pairDistances?.current?.get(key)?.cm ?? null;
          const radius = measured ?? 56;
          const x = pt && selfPt ? pt.x - selfPt.x : Math.cos(angle) * radius;
          const z = pt && selfPt ? pt.z - selfPt.z : Math.sin(angle) * radius;
          inputs.push({
            id: m.id,
            label: m.name,
            x,
            z,
            color: PEER_PALETTE[(idx + 1) % PEER_PALETTE.length],
            isSelf: false,
            state: m.status === "disconnected" ? "reconnecting" : "ready",
          });
        });
      } else {
        const mapState = useMap.getState();
        const devs = mapState.snapshot.devices;
        const posMap = mapState.positions;
        if (devs.length > 0) {
          // Treat the first device (host or first phone) as local origin for the map window
          const selfDev = devs[0];
          const sp = posMap.get(selfDev.id) ?? { x: 0, z: 0 };
          selfOrigin = { x: sp.x, z: sp.z };
          for (let i = 0; i < devs.length; i++) {
            const d = devs[i];
            const pt = posMap.get(d.id) ?? { x: sp.x + i * 45, z: sp.z };
            inputs.push({
              id: d.id,
              label: i === 0 ? `${d.label} (Vos)` : d.label,
              x: pt.x,
              z: pt.z,
              color: identityColor(d, devs),
              isSelf: i === 0,
              state: d.state,
            });
          }
        } else {
          inputs.push({ id: "self", label: "Vos", x: 0, z: 0, color: "#c6f135", isSelf: true, state: "connecting" });
        }
      }

      // Sync PhysicsOrb map
      const activeIds = new Set(inputs.map((n) => n.id));
      for (const existingId of orbsRef.current.keys()) {
        if (!activeIds.has(existingId)) orbsRef.current.delete(existingId);
      }

      const insetX = 34;
      const insetYTop = embedded ? 74 : 92;
      const insetYBottom = embedded ? 116 : 168;

      const orbList: PhysicsOrb[] = [];
      let nearestPeer: { label: string; distCm: number; color: string; rgb: [number, number, number] } | null = null;

      for (const node of inputs) {
        const proj = projectNodeToScreen(node, selfOrigin, headingRef.current, width, height, halfSpanCm);
        const clamped = node.isSelf
          ? { inViewport: true, edgeX: width * 0.5, edgeY: height * 0.5, angle: 0 }
          : clampToViewportRect(proj.tx, proj.ty, width, height, insetX, insetYTop, insetYBottom);

        const proximity = node.isSelf ? 1 : Math.max(0, Math.min(1, 1 - proj.distCm / (halfSpanCm * 1.1)));
        const radius = node.isSelf ? baseRadius * 1.05 : baseRadius * (0.78 + proximity * 0.28);

        let orb = orbsRef.current.get(node.id);
        if (!orb) {
          orb = {
            id: node.id,
            label: node.label,
            color: node.color,
            rgb: hexToRgb01(node.color),
            isSelf: Boolean(node.isSelf),
            sx: clamped.inViewport ? proj.tx : clamped.edgeX,
            sy: clamped.inViewport ? proj.ty : clamped.edgeY,
            vx: 0,
            vy: 0,
            tx: proj.tx,
            ty: proj.ty,
            radius,
            distCm: proj.distCm,
            inViewport: clamped.inViewport,
            edgeX: clamped.edgeX,
            edgeY: clamped.edgeY,
            edgeAngle: clamped.angle,
            proximity,
            state: node.state ?? "ready",
          };
          orbsRef.current.set(node.id, orb);
        } else {
          orb.label = node.label;
          orb.color = node.color;
          orb.rgb = hexToRgb01(node.color);
          orb.tx = proj.tx;
          orb.ty = proj.ty;
          orb.radius = radius;
          orb.distCm = proj.distCm;
          orb.inViewport = clamped.inViewport;
          orb.edgeX = clamped.edgeX;
          orb.edgeY = clamped.edgeY;
          orb.edgeAngle = clamped.angle;
          orb.proximity = proximity;
          orb.state = node.state ?? "ready";
        }

        orbList.push(orb);

        if (!node.isSelf && (!nearestPeer || proj.distCm < nearestPeer.distCm)) {
          nearestPeer = { label: node.label, distCm: proj.distCm, color: node.color, rgb: orb.rgb };
        }
      }

      // Step soft-body liquid physics
      stepOrbPhysics(orbList, dt, dragRef.current?.orbId ?? null, reduced);

      // Update lock-in transition (like iOS Level turning full vibrant green at 0°!)
      const isLocked = nearestPeer !== null && nearestPeer.distCm <= LOCK_THRESHOLD_CM;
      if (isLocked && !wasLockedRef.current) {
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          try {
            navigator.vibrate(14);
          } catch {
            /* ignore */
          }
        }
      }
      wasLockedRef.current = isLocked;
      const lockTarget = isLocked ? 1 : 0;
      lockRef.current += (lockTarget - lockRef.current) * Math.min(1, dt * 7.5);

      // Step acoustic chirp pulse
      if (chirpRef.current.alpha > 0.005) {
        chirpRef.current.radius += dt * 420;
        chirpRef.current.alpha = Math.max(0, chirpRef.current.alpha - dt * 0.95);
      } else {
        chirpRef.current.radius = 0;
        chirpRef.current.alpha = 0;
      }

      // Push on-screen orbs to WebGL shader uniform state
      const visibleShaderOrbs = orbList
        .filter((o) => o.inViewport)
        .map((o) => ({
          x: o.sx,
          y: o.sy,
          radius: o.radius,
          rgb: o.rgb,
        }));

      shaderStateRef.current = {
        orbs: visibleShaderOrbs,
        lockStrength: lockRef.current,
        // Vibrant iOS-inspired emerald/lime lock color tinted subtly by the matched peer
        lockColor: [0.16, 0.80, 0.36],
        chirpRadius: chirpRef.current.radius,
        chirpAlpha: chirpRef.current.alpha,
        gridAngle: headingRef.current,
      };

      // Throttle React overlay updates to ~30 Hz (WebGL stays locked at full 60-120 Hz!)
      if (now - lastOverlayPush > 32) {
        lastOverlayPush = now;
        const onScreenCount = orbList.filter((o) => o.inViewport && !o.isSelf).length;
        const offScreenCount = orbList.filter((o) => !o.inViewport && !o.isSelf).length;
        setOverlay({
          orbs: orbList.map((o) => ({
            id: o.id,
            label: o.label,
            color: o.color,
            isSelf: o.isSelf,
            sx: o.sx,
            sy: o.sy,
            radius: o.radius,
            distCm: o.distCm,
            inViewport: o.inViewport,
            edgeX: o.edgeX,
            edgeY: o.edgeY,
            edgeAngle: o.edgeAngle,
          })),
          nearest: nearestPeer
            ? { label: nearestPeer.label, distCm: nearestPeer.distCm, color: nearestPeer.color }
            : null,
          locked: isLocked,
          onScreenCount,
          offScreenCount,
        });
      }

      raf = window.requestAnimationFrame(tick);
    };

    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [sourceMode, halfSpanCm, autoDrift, embedded]);

  // Pointer interaction: drag any peer orb directly, or drag background to walk around the Minecraft map!
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (sourceMode !== "sandbox") return;
    // Controls handle their own clicks: capturing the pointer here would swallow them.
    if ((e.target as Element).closest("button, a, input, select, textarea")) return;
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    // Hit-test on-screen peer orbs first
    for (const orb of orbsRef.current.values()) {
      if (orb.isSelf || !orb.inViewport) continue;
      if (Math.hypot(px - orb.sx, py - orb.sy) <= orb.radius * 1.12) {
        const peer = sandboxPeersRef.current.find((p) => p.id === orb.id);
        if (peer) {
          dragRef.current = {
            type: "orb",
            orbId: peer.id,
            startX: px,
            startY: py,
            startWorldX: peer.x,
            startWorldZ: peer.z,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
          return;
        }
      }
    }

    // Otherwise pan self position (walk across the room!)
    dragRef.current = {
      type: "pan",
      startX: px,
      startY: py,
      startWorldX: selfWorldRef.current.x,
      startWorldZ: selfWorldRef.current.z,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || sourceMode !== "sandbox") return;
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const pxPerCm = Math.min(rect.width, rect.height) * 0.44 / Math.max(20, halfSpanCm);

    const dxScreen = (px - drag.startX) / pxPerCm;
    const dyScreen = (py - drag.startY) / pxPerCm;
    const cos = Math.cos(-headingRef.current);
    const sin = Math.sin(-headingRef.current);
    const dxWorld = dxScreen * cos + dyScreen * sin;
    const dzWorld = -dxScreen * sin + dyScreen * cos;

    if (drag.type === "orb" && drag.orbId) {
      const peer = sandboxPeersRef.current.find((p) => p.id === drag.orbId);
      if (peer) {
        peer.x = drag.startWorldX + dxWorld;
        peer.z = drag.startWorldZ + dzWorld;
      }
    } else if (drag.type === "pan") {
      // Dragging the map right moves "self" left, matching direct-manipulation map panning
      selfWorldRef.current.x = drag.startWorldX - dxWorld;
      selfWorldRef.current.z = drag.startWorldZ - dzWorld;
      selfWorldRef.current.targetX = selfWorldRef.current.x;
      selfWorldRef.current.targetZ = selfWorldRef.current.z;
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current) {
      dragRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    }
  };

  const nearestDistText = overlay.nearest
    ? overlay.nearest.distCm >= 100
      ? `${(overlay.nearest.distCm / 100).toFixed(2)} m`
      : `${Math.round(overlay.nearest.distCm)} cm`
    : "—";

  return (
    <div
      ref={containerRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      className="relative h-full w-full touch-none select-none overflow-hidden bg-black"
    >
      {/* 60-120 FPS WebGL Liquid Glass Metaball Shader Canvas */}
      <LiquidGlassCanvas stateRef={shaderStateRef} className="absolute inset-0" />

      {sourceMode === "server" && !embedded && <ServerPanel s={server} />}

      {/* Top minimal glass HUD bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex flex-wrap items-center justify-between gap-2 p-3 sm:p-4">
        {!embedded ? (
          <div className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-white/15 bg-black/55 px-3.5 py-1.5 backdrop-blur-md">
            <Link href="/" className="flex items-center gap-2 text-[13px] font-semibold text-white">
              <Mark size={15} />
              <span>{copy.appName}</span>
            </Link>
            <span className="h-3.5 w-px bg-white/15" aria-hidden />
            <span className="text-[12px] text-white/75">Radar Líquido</span>
          </div>
        ) : (
          <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/15 bg-black/50 px-3 py-1.5 text-[11px] text-white/80 backdrop-blur-md">
            <span className="state-dot" data-state="ready" aria-hidden />
            <span>
              {overlay.onScreenCount} en vista · {overlay.offScreenCount} fuera de mapa
            </span>
          </div>
        )}

        {/* Controls pill (ultra-minimal when embedded on a real phone) */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          {!embedded && (
            <div className="flex items-center rounded-full border border-white/15 bg-black/55 p-0.5 text-[11px] backdrop-blur-md">
              <button
                type="button"
                onClick={() => setSourceMode("sandbox")}
                className={`h-7 rounded-full px-2.5 font-medium transition-colors ${
                  sourceMode === "sandbox" ? "bg-white/20 text-white" : "text-white/60 hover:text-white"
                }`}
              >
                Interactivo
              </button>
              <button
                type="button"
                onClick={() => setSourceMode("server")}
                className={`h-7 rounded-full px-2.5 font-medium transition-colors ${
                  sourceMode === "server" ? "bg-white/20 text-white" : "text-white/60 hover:text-white"
                }`}
              >
                Servidor
              </button>
              <button
                type="button"
                onClick={() => setSourceMode("session")}
                className={`h-7 rounded-full px-2.5 font-medium transition-colors ${
                  sourceMode === "session" ? "bg-white/20 text-white" : "text-white/60 hover:text-white"
                }`}
              >
                {isDemoSession ? "Simulador" : `Sesión · ${resolvedCode}`}
              </button>
            </div>
          )}

          {/* Range scale toggle */}
          <button
            type="button"
            onClick={() => setRangeIdx((i) => (i + 1) % RANGES_CM.length)}
            className="num h-8 rounded-full border border-white/15 bg-black/55 px-3 text-[11px] font-medium text-white/85 backdrop-blur-md transition-colors hover:border-white/35"
            title="Cambiar escala del radar"
          >
            ±{(halfSpanCm / 100).toFixed(1)} m
          </button>

          {!embedded && sourceMode === "sandbox" && (
            <>
              <button
                type="button"
                onClick={() => setAutoDrift((v) => !v)}
                className={`h-8 rounded-full border px-3 text-[11px] font-medium backdrop-blur-md transition-colors ${
                  autoDrift
                    ? "border-signal/60 bg-signal/20 text-signal"
                    : "border-white/15 bg-black/55 text-white/75 hover:text-white"
                }`}
              >
                {autoDrift ? "Flujo: sí" : "Flujo: no"}
              </button>
              <button
                type="button"
                onClick={addSandboxPeer}
                disabled={peerCount >= 10}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-white/15 bg-black/55 px-2.5 text-[11px] font-medium text-white/85 backdrop-blur-md transition-colors hover:border-signal/60 hover:text-signal disabled:opacity-40"
              >
                <PlusIcon size={12} />
                Peer
              </button>
              <button
                type="button"
                onClick={resetSandbox}
                className="h-8 rounded-full border border-white/15 bg-black/55 px-2.5 text-[11px] text-white/65 backdrop-blur-md transition-colors hover:text-white"
              >
                Reset
              </button>
            </>
          )}

          {!embedded && (
            <button
              type="button"
              onClick={() => setCompassFollow((v) => !v)}
              className={`hidden h-8 rounded-full border px-2.5 text-[11px] backdrop-blur-md transition-colors sm:inline-flex sm:items-center ${
                compassFollow
                  ? "border-signal/60 bg-signal/20 text-signal"
                  : "border-white/15 bg-black/55 text-white/65 hover:text-white"
              }`}
              title="Rotar el mapa según la brújula del teléfono"
            >
              {compassFollow ? "Rumbo" : "Norte"}
            </button>
          )}

          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="h-8 rounded-full border border-white/15 bg-black/55 px-3 text-[11px] font-medium text-white/80 backdrop-blur-md transition-colors hover:border-lost/60 hover:text-lost"
            >
              Salir
            </button>
          )}
        </div>
      </div>

      {/* Giant Centered Distance Typography — exact iOS Liquid Glass Level drama */}
      <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center text-center">
        <p
          className={`num font-normal leading-none tracking-[-0.04em] text-white drop-shadow-[0_2px_18px_rgba(0,0,0,0.45)] transition-transform duration-300 ${
            overlay.locked ? "scale-110 text-[64px] sm:text-[82px]" : "text-[52px] sm:text-[68px]"
          }`}
        >
          {nearestDistText}
        </p>
        {overlay.nearest && (
          <p
            className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition-colors ${
              overlay.locked
                ? "bg-black/25 text-white"
                : "bg-black/45 text-white/80"
            }`}
          >
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ background: overlay.locked ? "#ffffff" : overlay.nearest.color }}
              aria-hidden
            />
            {overlay.locked ? `Conectado con ${overlay.nearest.label}` : `Más cerca: ${overlay.nearest.label}`}
          </p>
        )}
      </div>

      {/* On-screen Liquid Glass Orb labels */}
      <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
        {overlay.orbs
          .filter((o) => o.inViewport && !o.isSelf)
          .map((o) => {
            // Hide individual peer tag when completely coalesced on top of center to keep the giant number ultra-clean
            const mergedIntoCenter = o.distCm < LOCK_THRESHOLD_CM * 0.9;
            if (mergedIntoCenter) return null;
            return (
              <div
                key={o.id}
                style={{
                  transform: `translate3d(${o.sx.toFixed(1)}px, ${(o.sy - o.radius - 14).toFixed(1)}px, 0) translate(-50%, -50%)`,
                }}
                className="absolute left-0 top-0 flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/15 bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm"
              >
                <span className="h-2 w-2 rounded-full" style={{ background: o.color }} aria-hidden />
                <span>{o.label}</span>
                <span className="num text-white/65">{Math.round(o.distCm)} cm</span>
              </div>
            );
          })}
      </div>

      {/* Minecraft-Map Off-Screen Dotted Edge Markers */}
      <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
        {overlay.orbs
          .filter((o) => !o.inViewport && !o.isSelf)
          .map((o) => {
            const deg = (o.edgeAngle * 180) / Math.PI;
            // Push label slightly inward toward screen center so it never clips off the viewport border
            const inwardX = -Math.cos(o.edgeAngle) * 38;
            const inwardY = -Math.sin(o.edgeAngle) * 26;
            return (
              <button
                key={`edge-${o.id}`}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  walkToward(o.id);
                }}
                style={{
                  transform: `translate3d(${o.edgeX.toFixed(1)}px, ${o.edgeY.toFixed(1)}px, 0) translate(-50%, -50%)`,
                }}
                title={`Caminar hacia ${o.label} (${Math.round(o.distCm)} cm)`}
                className="pointer-events-auto group absolute left-0 top-0 flex items-center justify-center focus-visible:outline-none"
              >
                {/* Dotted ring + directional pointer arrow (Minecraft map off-screen beacon) */}
                <span className="relative flex h-9 w-9 items-center justify-center">
                  <svg
                    width="36"
                    height="36"
                    viewBox="0 0 36 36"
                    className="transition-transform duration-200 group-hover:scale-110"
                    aria-hidden
                  >
                    <circle
                      cx="18"
                      cy="18"
                      r="12"
                      fill="rgba(8, 10, 13, 0.72)"
                      stroke={o.color}
                      strokeWidth="1.75"
                      strokeDasharray="3 3"
                    />
                    <circle cx="18" cy="18" r="4.5" fill={o.color} />
                  </svg>
                  {/* Directional chevron pointing outward along the vector to walk */}
                  <span
                    style={{ transform: `rotate(${deg}deg) translateX(17px)` }}
                    className="absolute flex items-center justify-center"
                    aria-hidden
                  >
                    <svg width="8" height="10" viewBox="0 0 8 10" fill={o.color}>
                      <path d="M0 1 L7 5 L0 9 Z" />
                    </svg>
                  </span>
                </span>

                {/* Name + distance chip tucked cleanly inward */}
                <span
                  style={{ transform: `translate3d(${inwardX.toFixed(0)}px, ${inwardY.toFixed(0)}px, 0)` }}
                  className="pointer-events-none absolute flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/15 bg-black/80 px-2.5 py-0.5 text-[11px] font-medium text-white shadow-lg backdrop-blur-md"
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: o.color }} aria-hidden />
                  <span>{o.label}</span>
                  <span className="num text-white/65">
                    {o.distCm >= 100 ? `${(o.distCm / 100).toFixed(1)}m` : `${Math.round(o.distCm)}cm`}
                  </span>
                </span>
              </button>
            );
          })}
      </div>

      {/* Bottom capsule switcher */}
      <div
        className={`pointer-events-none absolute inset-x-0 z-30 flex flex-col items-center gap-2.5 px-4 ${
          embedded ? "bottom-4" : "bottom-4 md:bottom-[76px]"
        }`}
      >
        {!embedded && sourceMode === "sandbox" && (
          <p className="rounded-full border border-white/10 bg-black/45 px-3 py-1 text-[11px] text-white/65 backdrop-blur-md">
            Arrastrá una burbuja para fusionar · Tocá un borde para caminar
          </p>
        )}

        {onSubModeChange && (
          <div
            role="tablist"
            aria-label="Modo del celular"
            className="pointer-events-auto relative grid grid-cols-3 rounded-full border border-white/20 bg-white/8 p-1 shadow-[0_12px_40px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.22)] backdrop-blur-xl"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeSubMode === "dino"}
              onClick={() => onSubModeChange("dino")}
              className={`flex min-w-[88px] flex-col items-center justify-center gap-0.5 rounded-full px-3.5 py-2 text-[11px] font-medium transition-all duration-200 ${
                activeSubMode === "dino"
                  ? "bg-white/22 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]"
                  : "text-white/65 hover:text-white"
              }`}
            >
              <DinoIcon size={17} />
              Dino
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeSubMode === "radar"}
              onClick={() => onSubModeChange("radar")}
              className={`flex min-w-[88px] flex-col items-center justify-center gap-0.5 rounded-full px-3.5 py-2 text-[11px] font-medium transition-all duration-200 ${
                activeSubMode === "radar"
                  ? "bg-white/22 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]"
                  : "text-white/65 hover:text-white"
              }`}
            >
              <svg width="20" height="16" viewBox="0 0 24 18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                <circle cx="9" cy="9" r="6" />
                <circle cx="15" cy="9" r="6" opacity="0.7" />
              </svg>
              Proximidad
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeSubMode === "sensor"}
              onClick={() => onSubModeChange("sensor")}
              className={`flex min-w-[88px] flex-col items-center justify-center gap-0.5 rounded-full px-3.5 py-2 text-[11px] font-medium transition-all duration-200 ${
                activeSubMode === "sensor"
                  ? "bg-white/22 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]"
                  : "text-white/65 hover:text-white"
              }`}
            >
              <svg width="20" height="16" viewBox="0 0 24 18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                <rect x="2" y="4" width="20" height="10" rx="5" />
                <circle cx="12" cy="9" r="2.2" fill="currentColor" stroke="none" />
              </svg>
              Horizonte
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
