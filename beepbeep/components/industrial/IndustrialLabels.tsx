"use client";

import { useSyncExternalStore } from "react";
import { SceneLabel } from "@/components/ui/SceneLabel";
import { copy } from "@/lib/copy";
import { identityColor } from "@/lib/identity";
import { RANGES, useRulers } from "@/lib/rulers";
import { useMap } from "@/lib/store";
import type { Point } from "@/lib/solver/layout";
import type { DeviceSnapshot } from "@/lib/types";
import { machineTelemetry } from "./machineTelemetry";
import type { OperatorSafetyStatus, SafetyEvaluation, SafetyMode, SafetyThresholds } from "./safetyEngine";

interface IndustrialLabelsProps {
  safety: SafetyEvaluation;
  thresholds: SafetyThresholds;
  machineAnchorId: string | null;
  anchorOffset: Point;
}

const MODE_BADGE: Record<SafetyMode, { label: string; colorClass: string; borderClass: string }> = {
  normal: { label: "100% PROD", colorClass: "text-signal", borderClass: "border-signal/60" },
  caution: { label: "25% SEGURO", colorClass: "text-connecting", borderClass: "border-connecting/70" },
  failsafe: { label: "FAIL-SAFE", colorClass: "text-connecting", borderClass: "border-connecting/70" },
  estop: { label: "PARADA SEGURA", colorClass: "text-lost", borderClass: "border-lost/80" },
};

/**
 * DOM overlay labels projected cleanly onto the 3D industrial factory scene:
 * - Machine Andon status tag above CNC-01
 * - Safety perimeter radius captions on the factory floor
 * - Operator phone tags with live distance to the machine and zone state
 * - Pairwise acoustic ruler readouts aligned with the machine anchor
 */
export function IndustrialLabels({
  safety,
  thresholds,
  machineAnchorId,
  anchorOffset,
}: IndustrialLabelsProps) {
  const { speedPct: liveSpeedPct } = useSyncExternalStore(
    machineTelemetry.subscribe,
    machineTelemetry.get,
    machineTelemetry.get,
  );
  const devices = useMap((s) => s.snapshot.devices);
  const selectedId = useMap((s) => s.selectedId);
  const unplaced = useMap((s) => s.unplaced);
  const rulers = useRulers();

  const ox = anchorOffset.x / 100;
  const oz = anchorOffset.z / 100;

  const opById = new Map<string, OperatorSafetyStatus>(safety.operators.map((o) => [o.id, o]));
  const selectedPlaced =
    selectedId !== null && selectedId !== machineAnchorId && !unplaced.includes(selectedId);
  const badge = MODE_BADGE[safety.mode];

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {/* Perimeter zone captions anchored directly onto the floor rings */}
      <SceneLabel
        id="zone:stop"
        world={[0, 0.008, thresholds.stopRadiusCm / 100]}
        z={1}
      >
        <span className="num rounded-[4px] border border-lost/40 bg-ink-0/90 px-1.5 py-0.5 text-[10px] text-lost">
          {thresholds.stopRadiusCm} cm · parada
        </span>
      </SceneLabel>
      <SceneLabel
        id="zone:caution"
        world={[0, 0.008, thresholds.cautionRadiusCm / 100]}
        z={1}
      >
        <span className="num rounded-[4px] border border-connecting/40 bg-ink-0/90 px-1.5 py-0.5 text-[10px] text-connecting">
          {thresholds.cautionRadiusCm} cm · precaución
        </span>
      </SceneLabel>

      {/* Selected operator range rings */}
      {selectedPlaced &&
        RANGES.map((r) => (
          <SceneLabel
            key={`range:${r}`}
            id={`range:${r}`}
            anchor={`floor:${selectedId}`}
            offset={[r * 0.7071, 0, r * 0.7071]}
            z={1}
          >
            <span className="range-label">{r >= 1 ? `${r} m` : `${r * 100} cm`}</span>
          </SceneLabel>
        ))}

      {/* Pairwise distance ruler readouts shifted into machine-anchored world coordinates */}
      {rulers
        .filter((r) => r.labelled)
        .map((r) => {
          const involvesAnchor =
            machineAnchorId !== null &&
            (r.key.startsWith(`${machineAnchorId}|`) || r.key.endsWith(`|${machineAnchorId}`));
          return (
            <SceneLabel
              key={r.key}
              id={`ruler:${r.key}`}
              world={[r.mid[0] - ox, r.mid[1], r.mid[2] - oz]}
              z={2}
            >
              <span
                className={`ruler-label${r.related || involvesAnchor ? " is-related" : ""}${
                  r.missing ? " is-missing" : ""
                }`}
              >
                {r.missing || r.cm === null ? copy.noSignal : `${r.cm.toFixed(1)} cm`}
              </span>
            </SceneLabel>
          );
        })}

      {/* Floating Machine Workcell Tag above the Andon tower */}
      <SceneLabel id="machine:cell" anchor="machine:cell" z={4}>
        <div
          className={`flex items-center gap-2 rounded-[7px] border bg-ink-0/95 px-2.5 py-1 text-[11px] shadow-md ${badge.borderClass}`}
        >
          <span
            className="state-dot"
            data-state={
              safety.mode === "estop"
                ? "lost"
                : safety.mode === "caution" || safety.mode === "failsafe"
                  ? "reconnecting"
                  : "ready"
            }
          />
          <span className="font-medium text-text">{copy.industrial.cellName}</span>
          <span className={`num font-semibold ${badge.colorClass}`}>
            {safety.mode === "normal" ? `${liveSpeedPct}%` : badge.label}
          </span>
        </div>
      </SceneLabel>

      {/* Operator phone floating tags */}
      {devices
        .filter((d) => d.id !== machineAnchorId && !d.isHost)
        .map((d) => {
          const status = opById.get(d.id);
          return (
            <SceneLabel
              key={d.id}
              id={`dev:${d.id}`}
              anchor={`dev:${d.id}`}
              z={d.id === selectedId ? 4 : 3}
            >
              <OperatorTag
                device={d}
                status={status}
                color={identityColor(d, devices)}
                selected={d.id === selectedId}
                parked={unplaced.includes(d.id)}
              />
            </SceneLabel>
          );
        })}
    </div>
  );
}

function OperatorTag({
  device,
  status,
  color,
  selected,
  parked,
}: {
  device: DeviceSnapshot;
  status?: OperatorSafetyStatus;
  color: string;
  selected: boolean;
  parked: boolean;
}) {
  const zone = status?.zone ?? "safe";
  const borderOverride =
    zone === "critical"
      ? "!border-lost"
      : zone === "caution" || zone === "lost"
        ? "!border-connecting"
        : "";
  const distText =
    parked
      ? copy.unplaced
      : zone === "lost"
        ? copy.noSignal
        : status?.distCm != null
          ? `${status.distCm.toFixed(1)} cm`
          : null;

  return (
    <div className={`scene-tag ${selected ? "is-selected" : ""} ${borderOverride}`} data-state={device.state}>
      {zone === "lost" || device.state !== "ready" ? (
        <span className="state-dot" data-state={device.state === "ready" ? "lost" : device.state} aria-hidden />
      ) : (
        <span
          className="identity-dot"
          style={{
            background: zone === "critical" ? "#ff6b5e" : zone === "caution" ? "#f2b84b" : color,
          }}
          aria-hidden
        />
      )}
      <span className="scene-tag-name">{device.label}</span>
      {distText && (
        <span
          className={`num text-[11px] ${
            zone === "critical"
              ? "font-semibold text-lost"
              : zone === "caution" || zone === "lost"
                ? "text-connecting"
                : "text-text-dim"
          }`}
        >
          {distText}
        </span>
      )}
    </div>
  );
}
