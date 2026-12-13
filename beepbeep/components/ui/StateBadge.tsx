import { copy } from "@/lib/copy";
import type { DeviceState } from "@/lib/types";

export function StateBadge({ state }: { state: DeviceState }) {
  return (
    <span className="inline-flex items-center gap-2 text-[12px] text-text-dim">
      <span className="state-dot" data-state={state} aria-hidden />
      {copy.state[state]}
    </span>
  );
}
