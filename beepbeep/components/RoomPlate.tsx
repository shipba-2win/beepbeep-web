/**
 * A technical plate of what the product does: devices seen from above at true proportions,
 * the distances between them, where each one points, and one wavefront leaving the emitter.
 * Static and line-only; the live version is the map.
 */
const DEVICES = [
  { id: "a", x: 120, y: 300, w: 150, h: 104, r: 6, rot: -8, laptop: true, label: "ThinkPad" },
  { id: "b", x: 330, y: 150, w: 36, h: 76, r: 7, rot: 18, label: "iPhone 17" },
  { id: "c", x: 420, y: 330, w: 36, h: 78, r: 8, rot: -32, label: "Xiaomi 14" },
  { id: "d", x: 235, y: 95, w: 36, h: 74, r: 7, rot: 64, label: "iPhone 14" },
];
const PAIRS: [string, string, string][] = [
  ["a", "b", "52.7 cm"],
  ["b", "c", "58.5 cm"],
  ["a", "c", "48.4 cm"],
  ["b", "d", "54.7 cm"],
];

export function RoomPlate() {
  const at = (id: string) => DEVICES.find((d) => d.id === id)!;
  return (
    <svg viewBox="0 0 540 440" className="h-auto w-full" role="img" aria-label="Cuatro dispositivos vistos desde arriba, con la distancia entre cada par">
      <defs>
        <pattern id="plate-minor" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M 20 0 H 0 V 20" fill="none" stroke="var(--line)" strokeWidth="0.5" />
        </pattern>
        <pattern id="plate-major" width="100" height="100" patternUnits="userSpaceOnUse">
          <rect width="100" height="100" fill="url(#plate-minor)" />
          <path d="M 100 0 H 0 V 100" fill="none" stroke="var(--line-strong)" strokeWidth="0.75" />
        </pattern>
        <radialGradient id="plate-fade" cx="50%" cy="50%" r="60%">
          <stop offset="55%" stopColor="white" />
          <stop offset="100%" stopColor="black" />
        </radialGradient>
        <mask id="plate-mask">
          <rect width="540" height="440" fill="url(#plate-fade)" />
        </mask>
      </defs>

      <rect width="540" height="440" fill="url(#plate-major)" mask="url(#plate-mask)" />

      {/* The wavefront leaving the phone that is chirping. */}
      {[44, 88, 132].map((r, i) => (
        <circle key={r} cx={at("b").x} cy={at("b").y} r={r} fill="none" stroke="var(--signal)" strokeWidth="1" opacity={0.5 - i * 0.15} />
      ))}

      {PAIRS.map(([p, q, label]) => {
        const a = at(p);
        const b = at(q);
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        return (
          <g key={p + q}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--text-faint)" strokeWidth="1" />
            <rect x={mx - 30} y={my - 9} width="60" height="18" rx="4" fill="var(--ink-0)" />
            <text x={mx} y={my} textAnchor="middle" dominantBaseline="central" fontSize="11" fontFamily="var(--font-mono)" fill="var(--text-dim)">
              {label}
            </text>
          </g>
        );
      })}

      {DEVICES.map((d) => (
        <g key={d.id} transform={`translate(${d.x} ${d.y}) rotate(${d.rot})`}>
          <rect
            x={-d.w / 2}
            y={-d.h / 2}
            width={d.w}
            height={d.h}
            rx={d.r}
            fill="var(--ink-1)"
            stroke={d.id === "b" ? "var(--signal)" : "var(--text-dim)"}
            strokeWidth="1"
          />
          {d.laptop ? (
            <rect x={-d.w / 2 + 12} y={-d.h / 2 + 10} width={d.w - 24} height={d.h * 0.42} rx="2" fill="none" stroke="var(--line-strong)" />
          ) : (
            <>
              <rect x={-d.w / 2 + 3} y={-d.h / 2 + 3} width={d.w - 6} height={d.h - 6} rx={d.r - 2} fill="none" stroke="var(--line-strong)" />
              <line x1="-5" y1={-d.h / 2 + 7} x2="5" y2={-d.h / 2 + 7} stroke="var(--text-faint)" strokeWidth="2" strokeLinecap="round" />
              {/* Heading: where the top edge points. */}
              <path d={`M 0 ${-d.h / 2 - 12} l -4 7 h 8 z`} fill={d.id === "b" ? "var(--signal)" : "var(--text-faint)"} />
            </>
          )}
        </g>
      ))}

      {DEVICES.map((d) => (
        <text
          key={`${d.id}-label`}
          x={d.x}
          y={d.y + (d.laptop ? 72 : 58)}
          textAnchor="middle"
          fontSize="11"
          fill={d.id === "b" ? "var(--text)" : "var(--text-dim)"}
        >
          {d.label}
        </text>
      ))}

      {/* Scale bar, as on the map. */}
      <g transform="translate(24 404)">
        <path d="M 0 0 V 8 H 100 V 0" fill="none" stroke="var(--text-dim)" />
        <text x="108" y="8" fontSize="10" fontFamily="var(--font-mono)" fill="var(--text-dim)">
          50 cm
        </text>
      </g>
    </svg>
  );
}
