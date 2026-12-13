"use client";

import { copy } from "@/lib/copy";
import { identityColor } from "@/lib/identity";
import { RANGES, useRulers } from "@/lib/rulers";
import { useMap } from "@/lib/store";
import type { DeviceSnapshot } from "@/lib/types";
import { SceneLabel } from "./SceneLabel";

/** Every text label of the map: device tags, ruler distances and range rings, over the canvas. */
export function SceneLabels() {
  const devices = useMap((s) => s.snapshot.devices);
  const selectedId = useMap((s) => s.selectedId);
  const unplaced = useMap((s) => s.unplaced);
  const rulers = useRulers();
  const selectedPlaced = selectedId !== null && !unplaced.includes(selectedId);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {selectedPlaced &&
        RANGES.map((r) => (
          <SceneLabel key={`range:${r}`} id={`range:${r}`} anchor={`floor:${selectedId}`} offset={[r * 0.7071, 0, r * 0.7071]} z={1}>
            <span className="range-label">{r >= 1 ? `${r} m` : `${r * 100} cm`}</span>
          </SceneLabel>
        ))}

      {rulers
        .filter((r) => r.labelled)
        .map((r) => (
          <SceneLabel key={r.key} id={`ruler:${r.key}`} world={r.mid} z={2}>
            <span className={`ruler-label${r.related ? " is-related" : ""}${r.missing ? " is-missing" : ""}`}>
              {r.missing || r.cm === null ? copy.noSignal : `${r.cm.toFixed(1)} cm`}
            </span>
          </SceneLabel>
        ))}

      {devices.map((d) => (
        <SceneLabel key={d.id} id={`dev:${d.id}`} anchor={`dev:${d.id}`} z={d.id === selectedId ? 4 : 3}>
          <DeviceTag
            device={d}
            color={identityColor(d, devices)}
            selected={d.id === selectedId}
            parked={unplaced.includes(d.id)}
          />
        </SceneLabel>
      ))}
    </div>
  );
}

/** Just the name in the device's colour. A state shows only when something is off. */
function DeviceTag({
  device,
  color,
  selected,
  parked,
}: {
  device: DeviceSnapshot;
  color: string;
  selected: boolean;
  parked: boolean;
}) {
  const note = parked ? copy.unplaced : device.state === "ready" ? null : copy.state[device.state];
  return (
    <div className={`scene-tag${selected ? " is-selected" : ""}`} data-state={device.state}>
      {note ? (
        <span className="state-dot" data-state={device.state} aria-hidden />
      ) : (
        <span className="identity-dot" style={{ background: color }} aria-hidden />
      )}
      <span className="scene-tag-name">{device.label}</span>
      {note && <span className="scene-tag-state">{note}</span>}
    </div>
  );
}
