import type { Camera } from "three";
import { Vector3 } from "three";

/**
 * Labels for the 3D scene, drawn as ordinary DOM over the canvas instead of drei's <Html>
 * (which mounts one React root per label and errors when those unmount mid-render).
 *
 * The scene registers anchors (moving points, e.g. a device); the overlay registers elements
 * with either an anchor key or a fixed world point. A projector inside the canvas places every
 * element each frame by writing its transform: no React re-render per frame.
 */
type Point = readonly [number, number, number];

interface Entry {
  el: HTMLElement;
  anchor?: string;
  offset?: Point;
  world?: Point;
}

const anchors = new Map<string, () => Vector3 | null>();
const entries = new Map<string, Entry>();
const v = new Vector3();

export const labels = {
  setAnchor(key: string, get: () => Vector3 | null) {
    anchors.set(key, get);
    return () => {
      if (anchors.get(key) === get) anchors.delete(key);
    };
  },
  setElement(id: string, entry: Entry | null) {
    if (entry) entries.set(id, entry);
    else entries.delete(id);
  },
  /** Place every label for this frame. `width`/`height` are the canvas size in CSS pixels. */
  project(camera: Camera, width: number, height: number) {
    for (const { el, anchor, offset, world } of entries.values()) {
      const base = anchor ? anchors.get(anchor)?.() : null;
      if (anchor && !base) {
        el.style.visibility = "hidden";
        continue;
      }
      if (base) v.copy(base);
      else if (world) v.set(world[0], world[1], world[2]);
      else continue;
      if (offset) v.set(v.x + offset[0], v.y + offset[1], v.z + offset[2]);
      v.project(camera);
      // Behind the camera or far outside the frustum: hide instead of mirroring.
      if (v.z > 1 || Math.abs(v.x) > 1.4 || Math.abs(v.y) > 1.4) {
        el.style.visibility = "hidden";
        continue;
      }
      const x = ((v.x + 1) / 2) * width;
      const y = ((1 - v.y) / 2) * height;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
      el.style.visibility = "visible";
    }
  },
};
