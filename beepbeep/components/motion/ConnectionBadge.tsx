import type { ConnectionState } from "@/lib/motion/useMotionSession";

const STYLE: Record<ConnectionState, { label: string; dot: string }> = {
  connecting: { label: "Conectando…", dot: "bg-amber-400 animate-pulse" },
  connected: { label: "Conectado", dot: "bg-emerald-400" },
  reconnecting: { label: "Reconectando…", dot: "bg-orange-500 animate-pulse" },
  closed: { label: "Cerrado", dot: "bg-slate-500" },
};

export function ConnectionBadge({ state }: { state: ConnectionState }) {
  const s = STYLE[state];
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-slate-800 px-3 py-1 text-xs font-medium text-slate-200">
      <span className={`h-2 w-2 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}
