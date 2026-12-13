"use client";

import { copy } from "@/lib/copy";
import { identityColor } from "@/lib/identity";
import { attitude, POSE_LABEL, quatOf } from "@/lib/motion/orientation";
import { useMap } from "@/lib/store";
import type { DeviceSnapshot } from "@/lib/types";
import { AttitudeIndicator } from "./AttitudeIndicator";
import { StateBadge } from "./StateBadge";

export function DevicePanel({ onCollapse }: { onCollapse?: () => void } = {}) {
  const snapshot = useMap((s) => s.snapshot);
  const selectedId = useMap((s) => s.selectedId);
  const select = useMap((s) => s.select);
  const unplaced = useMap((s) => s.unplaced);
  const devices = snapshot.devices;
  // Real phones: "ready" means it can measure (mic on), not just that it streams motion.
  const live = devices.some((d) => d.mic !== undefined);
  const ready = live
    ? devices.filter((d) => d.mic === "ready").length
    : devices.filter((d) => d.state === "ready").length;

  const move = (dir: 1 | -1) => {
    if (!devices.length) return;
    const i = devices.findIndex((d) => d.id === selectedId);
    select(devices[(i + dir + devices.length) % devices.length].id);
  };

  return (
    <section
      aria-label={copy.devices}
      className="pointer-events-auto flex max-h-[calc(100dvh-11rem)] w-[340px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-[12px] border border-line-strong bg-ink-1/95 shadow-[0_16px_48px_rgba(0,0,0,0.55)]"
    >
      <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-line px-4">
        <div className="flex items-center gap-2">
          <h2 className="text-[14px] font-semibold">{copy.devices}</h2>
          <span className="num rounded-[5px] border border-line bg-ink-0 px-1.5 py-0.5 text-[11px] text-text-dim">
            {ready}/{devices.length} {live ? copy.measureCount : copy.readyCount}
          </span>
        </div>
        {onCollapse && (
          <button
            type="button"
            onClick={onCollapse}
            aria-label="Ocultar panel de dispositivos"
            className="h-7 rounded-[6px] border border-line bg-ink-2 px-2 text-[11px] text-text-dim transition-colors hover:border-line-strong hover:text-text"
          >
            Ocultar
          </button>
        )}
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
          {devices.map((d) => {
            const selected = d.id === selectedId;
            const a = attitude(quatOf(d.orientation));
            return (
              <li key={d.id} role="option" aria-selected={selected} className="border-b border-line last:border-b-0">
                <button
                  type="button"
                  onClick={() => select(selected ? null : d.id)}
                  className={`flex h-10 w-full items-center justify-between gap-3 px-4 text-left transition-colors duration-150 hover:bg-ink-2 ${
                    selected ? "bg-ink-2" : ""
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="identity-dot" style={{ background: identityColor(d, devices) }} aria-hidden />
                    <span className="truncate">{d.label}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    {unplaced.includes(d.id) && <span className="text-[12px] text-text-faint">{copy.unplaced}</span>}
                    {d.mic === "off" && d.state !== "reconnecting" && (
                      <span className="flex items-center gap-1.5 text-[12px] text-connecting">
                        <span className="state-dot" data-state="connecting" aria-hidden />
                        {copy.micOff}
                      </span>
                    )}
                    {d.state === "ready" ? (
                      <span className="text-[12px] text-text-dim">{POSE_LABEL[a.pose]}</span>
                    ) : (
                      <StateBadge state={d.state} />
                    )}
                  </span>
                </button>
                {selected && <Detail device={d} />}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Detail({ device }: { device: DeviceSnapshot }) {
  const snapshot = useMap((s) => s.snapshot);
  const unplaced = useMap((s) => s.unplaced);
  const color = identityColor(device, snapshot.devices);
  const a = attitude(quatOf(device.orientation));
  const live = device.state === "ready";
  const t = device.telemetry;

  const rows = snapshot.distances
    .filter((p) => p.a === device.id || p.b === device.id)
    .map((p) => {
      const other = snapshot.devices.find((x) => x.id === (p.a === device.id ? p.b : p.a));
      return { id: other?.id ?? "", label: other?.label ?? "", color: other ? identityColor(other, snapshot.devices) : "", cm: p.cm };
    })
    .sort((x, y) => (x.cm ?? Infinity) - (y.cm ?? Infinity));
  const longest = Math.max(1, ...rows.map((r) => r.cm ?? 0));

  return (
    <div className="space-y-4 bg-ink-2 px-4 pb-4 pt-2 text-[12px]">
      {unplaced.includes(device.id) && <p className="text-connecting">{copy.unplacedHint}</p>}

      <div className="flex items-center gap-4">
        <AttitudeIndicator attitude={a} color={color} size={132} dim={!live} />
        <dl className="grid flex-1 grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
          <dt className="text-text-dim">{copy.pitch}</dt>
          <dd className="num text-right">{signed(a.pitch)}°</dd>
          <dt className="text-text-dim">{copy.roll}</dt>
          <dd className="num text-right">{signed(a.roll)}°</dd>
          <dt className="text-text-dim">{copy.heading}</dt>
          <dd className="num text-right">{Math.round(a.heading).toString().padStart(3, "0")}°</dd>
          <dt className="text-text-dim">{copy.pose}</dt>
          <dd className="text-right">{POSE_LABEL[a.pose]}</dd>
        </dl>
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t border-line pt-3">
        <dt className="text-text-dim">{copy.size}</dt>
        <dd className="num text-right">
          {device.sizeMm.w} × {device.sizeMm.h} × {device.sizeMm.d} mm
        </dd>
        {t && (
          <>
            <dt className="text-text-dim">{copy.sensor}</dt>
            <dd className="num text-right">
              {t.hz > 0 ? `${t.hz.toFixed(0)} Hz` : copy.noSamples}
              {t.rotationRate != null && ` · ${t.rotationRate.toFixed(0)} °/s`}
            </dd>
            {t.battery != null && (
              <>
                <dt className="text-text-dim">{copy.battery}</dt>
                <dd className="num text-right">{Math.round(t.battery * 100)} %</dd>
              </>
            )}
            {t.platform && (
              <>
                <dt className="text-text-dim">{copy.platform}</dt>
                <dd className="truncate text-right">{t.platform}</dd>
              </>
            )}
          </>
        )}
      </dl>

      <div className="border-t border-line pt-3">
        <h3 className="mb-2 text-text-dim">{copy.distances}</h3>
        {rows.length === 0 ? (
          <p className="text-text-faint">{copy.noDistancesYet}</p>
        ) : (
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={r.id} className="grid grid-cols-[minmax(0,7rem)_1fr_auto] items-center gap-3">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="identity-dot" style={{ background: r.color }} aria-hidden />
                  <span className="truncate">{r.label}</span>
                </span>
                {r.cm === null ? (
                  <span className="h-px border-t border-dashed border-lost opacity-60" aria-hidden />
                ) : (
                  <span className="h-[3px] rounded-full bg-line" aria-hidden>
                    <span
                      className="block h-full rounded-full transition-[width] duration-200"
                      style={{ width: `${(r.cm / longest) * 100}%`, background: r.color }}
                    />
                  </span>
                )}
                <span className={`num text-right ${r.cm === null ? "text-lost" : ""}`}>
                  {r.cm === null ? copy.noSignal : `${r.cm.toFixed(1)} cm`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

const signed = (n: number) => {
  const r = Math.round(n);
  return r > 0 ? `+${r}` : `${r}`;
};
