"use client";

import { useMemo } from "react";
import { Euler, Quaternion } from "three";
import { copy } from "@/lib/copy";
import { identityColor } from "@/lib/identity";
import { useMap } from "@/lib/store";
import type { DeviceSnapshot } from "@/lib/types";
import { StateBadge } from "./StateBadge";

const deg = (r: number) => Math.round((r * 180) / Math.PI);

export function DevicePanel() {
  const snapshot = useMap((s) => s.snapshot);
  const selectedId = useMap((s) => s.selectedId);
  const select = useMap((s) => s.select);
  const unplaced = useMap((s) => s.unplaced);
  const devices = snapshot.devices;

  const move = (dir: 1 | -1) => {
    if (!devices.length) return;
    const i = devices.findIndex((d) => d.id === selectedId);
    select(devices[(i + dir + devices.length) % devices.length].id);
  };

  return (
    <section
      aria-label={copy.devices}
      className="pointer-events-auto flex max-h-[calc(100dvh-8rem)] w-[320px] flex-col overflow-hidden rounded-[10px] border border-line bg-ink-1"
    >
      <header className="flex items-baseline justify-between border-b border-line px-4 py-3">
        <h2 className="text-[14px] font-medium">{copy.devices}</h2>
        <span className="num text-[12px] text-text-dim">{devices.length}</span>
      </header>

      {devices.length === 0 ? (
        <div className="px-4 py-6">
          <p className="font-medium">{copy.emptyTitle}</p>
          <p className="mt-1 text-text-dim">{copy.emptyBody}</p>
        </div>
      ) : (
        <ul
          role="listbox"
          aria-label={copy.devices}
          className="overflow-y-auto"
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              move(1);
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              move(-1);
            }
          }}
        >
          {devices.map((d) => (
            <li key={d.id} role="option" aria-selected={d.id === selectedId} className="border-b border-line last:border-b-0">
              <button
                type="button"
                onClick={() => select(d.id === selectedId ? null : d.id)}
                className={`flex h-10 w-full items-center justify-between gap-3 px-4 text-left transition-colors duration-150 hover:bg-ink-2 ${
                  d.id === selectedId ? "bg-ink-2" : ""
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="identity-dot" style={{ background: identityColor(d, devices) }} aria-hidden />
                  <span className="truncate">{d.label}</span>
                </span>
                <span className="flex items-center gap-3">
                  {unplaced.includes(d.id) && <span className="text-[12px] text-text-faint">{copy.unplaced}</span>}
                  {d.state !== "ready" && <StateBadge state={d.state} />}
                </span>
              </button>
              {d.id === selectedId && <Detail device={d} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Detail({ device }: { device: DeviceSnapshot }) {
  const snapshot = useMap((s) => s.snapshot);
  const unplaced = useMap((s) => s.unplaced);

  const tilt = useMemo(() => {
    const e = new Euler().setFromQuaternion(new Quaternion(...device.orientation), "YXZ");
    return { pitch: deg(e.x), yaw: deg(e.y), roll: deg(e.z) };
  }, [device.orientation]);

  const rows = snapshot.distances
    .filter((p) => p.a === device.id || p.b === device.id)
    .map((p) => {
      const other = snapshot.devices.find((x) => x.id === (p.a === device.id ? p.b : p.a));
      return { id: other?.id ?? "", label: other?.label ?? "", cm: p.cm };
    });

  return (
    <div className="space-y-3 bg-ink-2 px-4 pb-4 pt-1 text-[12px]">
      {unplaced.includes(device.id) && <p className="text-connecting">{copy.unplacedHint}</p>}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-text-dim">{copy.size}</dt>
        <dd className="num text-right">
          {device.sizeMm.w} × {device.sizeMm.h} × {device.sizeMm.d} mm
        </dd>
        <dt className="text-text-dim">{copy.tilt}</dt>
        <dd className="num text-right">
          X {tilt.pitch}° · Z {tilt.roll}°
        </dd>
        <dt className="text-text-dim">{copy.heading}</dt>
        <dd className="num text-right">{tilt.yaw}°</dd>
      </dl>
      <div>
        <h3 className="mb-1 text-text-dim">{copy.distances}</h3>
        <ul className="space-y-1">
          {rows.map((r) => (
            <li key={r.id} className="flex justify-between">
              <span>{r.label}</span>
              <span className={`num ${r.cm === null ? "text-lost" : ""}`}>{r.cm === null ? copy.noSignal : `${r.cm.toFixed(1)} cm`}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
