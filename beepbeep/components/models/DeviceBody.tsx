"use client";

import type { ModelKind } from "@/lib/types";
import { Laptop } from "./Laptop";
import { SLATES, Slate } from "./Slate";

/** Picks the 3D model for a device kind. This is the only place that knows the list. */
export function DeviceBody({ kind, tint, dim }: { kind: ModelKind; tint: string; dim: boolean }) {
  if (kind === "laptop") return <Laptop tint={tint} dim={dim} />;
  return <Slate config={SLATES[kind]} tint={tint} dim={dim} />;
}
