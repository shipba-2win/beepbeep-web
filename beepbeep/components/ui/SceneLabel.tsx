"use client";

import { useCallback } from "react";
import { labels } from "@/lib/labels";

type Point = readonly [number, number, number];

/** A DOM label pinned to a point in the 3D scene: an anchor the scene publishes, or a fixed world point. */
export function SceneLabel({
  id,
  anchor,
  offset,
  world,
  z = 0,
  children,
}: {
  id: string;
  anchor?: string;
  offset?: Point;
  world?: Point;
  z?: number;
  children: React.ReactNode;
}) {
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      labels.setElement(id, el ? { el, anchor, offset, world } : null);
      return () => labels.setElement(id, null);
    },
    // Re-register when the point changes; the element itself is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, anchor, offset?.[0], offset?.[1], offset?.[2], world?.[0], world?.[1], world?.[2]],
  );
  return (
    <div ref={ref} className="pointer-events-none absolute left-0 top-0 will-change-transform" style={{ visibility: "hidden", zIndex: z }}>
      {children}
    </div>
  );
}
