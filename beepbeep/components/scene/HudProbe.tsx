"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useMemo } from "react";
import { Vector3 } from "three";
import type CameraControlsImpl from "camera-controls";
import { hud, pickScale } from "@/lib/hud";

/** Reads the camera every frame and publishes the compass heading and scale bar to the overlay. */
export function HudProbe({ controls }: { controls: React.RefObject<CameraControlsImpl | null> }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const v = useMemo(() => ({ target: new Vector3(), right: new Vector3(), a: new Vector3(), b: new Vector3() }), []);

  useFrame(() => {
    const c = controls.current;
    if (!c) return;
    c.getTarget(v.target);
    const dx = v.target.x - camera.position.x;
    const dz = v.target.z - camera.position.z;
    // Looking straight down there is no horizontal direction: use the camera's up vector instead.
    const flat = Math.hypot(dx, dz) > 1e-4;
    const up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const azimuth = ((Math.atan2(flat ? dx : up.x, flat ? -dz : -up.z) * 180) / Math.PI + 360) % 360;

    // One metre along the floor, across the screen, at the point the camera looks at.
    v.right.set(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize();
    v.a.copy(v.target).project(camera);
    v.b.copy(v.target).add(v.right).project(camera);
    const pxPerMetre = Math.hypot(((v.b.x - v.a.x) * size.width) / 2, ((v.b.y - v.a.y) * size.height) / 2);
    const { cm, px } = pickScale(pxPerMetre);
    hud.set({ azimuth, scalePx: px, scaleCm: cm });
  });

  return null;
}
