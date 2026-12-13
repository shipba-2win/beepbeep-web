"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { labels } from "@/lib/labels";

/** Moves the DOM labels over the canvas to their points in the scene, once per frame. */
export function LabelProjector() {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  // Runs after the camera controls have updated, so labels never lag the view by a frame.
  useFrame(() => labels.project(camera, size.width, size.height), 1);
  return null;
}
