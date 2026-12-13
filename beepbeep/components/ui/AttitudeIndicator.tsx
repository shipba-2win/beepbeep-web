import type { Attitude } from "@/lib/motion/orientation";

/** Pixels (in the 200-unit viewBox) the horizon moves per degree of pitch. */
const PITCH_PX = 1.1;
const ROLL_TICKS = [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60];
const LADDER = [-60, -40, -20, 20, 40, 60];
const CARDINAL = [
  { deg: 0, label: "N" },
  { deg: 90, label: "E" },
  { deg: 180, label: "S" },
  { deg: 270, label: "O" },
];

interface Props {
  attitude: Attitude;
  /** The device's identity colour: the fixed reference mark, so it reads as that device. */
  color: string;
  size?: number;
  /** Not live: the instrument dims and stops easing. */
  dim?: boolean;
}

/**
 * Attitude instrument for one device. Outer ring: compass, turned so the device's heading sits
 * under the top index. Inside: horizon tilted by roll and shifted by pitch, behind a fixed mark.
 */
export function AttitudeIndicator({ attitude, color, size = 156, dim = false }: Props) {
  const { pitch, roll, heading } = attitude;
  const ease = dim ? "none" : "transform 140ms cubic-bezier(0.16, 1, 0.3, 1)";
  const label = `Inclinación ${Math.round(pitch)}°, alabeo ${Math.round(roll)}°, rumbo ${Math.round(heading)}°`;

  return (
    <svg
      viewBox="-100 -100 200 200"
      width={size}
      height={size}
      role="img"
      aria-label={label}
      className="block shrink-0"
      style={{ opacity: dim ? 0.45 : 1 }}
    >
      <defs>
        <clipPath id="ai-clip">
          <circle r="60" />
        </clipPath>
      </defs>

      {/* Compass ring: rotates so the current heading is at the top index. */}
      <g style={{ transform: `rotate(${-heading}deg)`, transition: ease }}>
        <circle r="84" fill="none" stroke="var(--line)" strokeWidth="1" />
        {Array.from({ length: 36 }, (_, i) => i * 10).map((d) => (
          <line
            key={d}
            x1="0"
            y1={-84}
            x2="0"
            y2={d % 30 === 0 ? -76 : -80}
            stroke={d % 90 === 0 ? "var(--text-dim)" : "var(--text-faint)"}
            strokeWidth="1"
            transform={`rotate(${d})`}
          />
        ))}
        {CARDINAL.map((c) => (
          <text
            key={c.label}
            x="0"
            y="-64"
            transform={`rotate(${c.deg})`}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="11"
            fontFamily="var(--font-mono)"
            fill={c.deg === 0 ? "var(--signal)" : "var(--text-dim)"}
          >
            {c.label}
          </text>
        ))}
      </g>
      {/* Top index of the compass, fixed. */}
      <path d="M 0 -87 L -4 -94 L 4 -94 Z" fill={color} />

      {/* Horizon, clipped to the inner dial. */}
      <g clipPath="url(#ai-clip)">
        <circle r="60" fill="var(--ink-1)" />
        <g style={{ transform: `rotate(${-roll}deg) translateY(${pitch * PITCH_PX}px)`, transition: ease }}>
          <rect x="-200" y="0" width="400" height="200" fill="var(--ink-2)" />
          <line x1="-200" y1="0" x2="200" y2="0" stroke="var(--text)" strokeWidth="1" />
          {LADDER.map((p) => (
            <g key={p} transform={`translate(0 ${-p * PITCH_PX})`}>
              <line
                x1={Math.abs(p) % 40 === 0 ? -16 : -10}
                x2={Math.abs(p) % 40 === 0 ? 16 : 10}
                y1="0"
                y2="0"
                stroke="var(--text-faint)"
                strokeWidth="1"
              />
              {Math.abs(p) % 40 === 0 && (
                <text x="20" y="0" dominantBaseline="central" fontSize="7" fontFamily="var(--font-mono)" fill="var(--text-faint)">
                  {Math.abs(p)}
                </text>
              )}
            </g>
          ))}
        </g>
      </g>
      <circle r="60" fill="none" stroke="var(--line-strong)" strokeWidth="1" />

      {/* Roll scale on the dial edge, and the roll pointer that follows the device. */}
      {ROLL_TICKS.map((t) => (
        <line
          key={t}
          x1="0"
          y1="-60"
          x2="0"
          y2={t % 30 === 0 ? -53 : -56}
          stroke="var(--text-faint)"
          strokeWidth="1"
          transform={`rotate(${t})`}
        />
      ))}
      <g style={{ transform: `rotate(${-roll}deg)`, transition: ease }}>
        <path d="M 0 -52 L -3.5 -46 L 3.5 -46 Z" fill="var(--text)" />
      </g>

      {/* Fixed reference mark in the device's colour. */}
      <g stroke={color} strokeWidth="2" strokeLinecap="round" fill="none">
        <path d="M -30 0 L -12 0 L -7 6" />
        <path d="M 30 0 L 12 0 L 7 6" />
      </g>
      <circle r="2.2" fill={color} />
    </svg>
  );
}
