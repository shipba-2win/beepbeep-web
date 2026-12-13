"use client";

import { useEffect, useRef } from "react";

interface Wave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

interface AcousticRippleGridProps {
  className?: string;
  /** Spacing between grid nodes in CSS px. */
  gap?: number;
  /** Automatically emit soft ambient sonar pings. */
  ambientPings?: boolean;
  /** Interactive click shockwaves and cursor lens. */
  interactive?: boolean;
}

/**
 * Interactive acoustic sonar grid inspired by React Bits' Ripple Grid & Dot Grid.
 * Draws a precision measured floor of dots and subtle hairlines that bends and illuminates
 * in --signal lime under cursor proximity and expanding acoustic chirp wavefronts.
 */
export function AcousticRippleGrid({
  className = "",
  gap = 34,
  ambientPings = true,
  interactive = true,
}: AcousticRippleGridProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let width = 0;
    let height = 0;
    const pointer = { x: -9999, y: -9999, active: false };
    const waves: Wave[] = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const spawnWave = (x: number, y: number, maxRadius = 460) => {
      if (reduced) return;
      waves.push({ x, y, radius: 6, maxRadius, alpha: 0.9 });
      if (waves.length > 6) waves.shift();
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active = pointer.x >= 0 && pointer.y >= 0 && pointer.x <= rect.width && pointer.y <= rect.height;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!interactive) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (x >= 0 && y >= 0 && x <= rect.width && y <= rect.height) {
        spawnWave(x, y, Math.max(width, height) * 0.52);
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    if (interactive) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("pointerdown", onPointerDown, { passive: true });
    }

    const ambientInterval =
      ambientPings && !reduced
        ? window.setInterval(() => {
            if (document.visibilityState !== "visible") return;
            spawnWave(width * (0.28 + Math.random() * 0.52), height * (0.22 + Math.random() * 0.52), 420);
          }, 3600)
        : null;

    if (ambientPings && !reduced) {
      window.setTimeout(() => spawnWave(width * 0.68, height * 0.42, 480), 400);
    }

    const draw = () => {
      ctx.clearRect(0, 0, width, height);

      // Update expanding chirp wavefronts
      for (let i = waves.length - 1; i >= 0; i--) {
        const w = waves[i];
        w.radius += 5.4;
        w.alpha = Math.max(0, 1 - w.radius / w.maxRadius);
        if (w.radius >= w.maxRadius) waves.splice(i, 1);
      }

      // Faint major grid hairlines every 4 steps
      const majorStep = gap * 4;
      ctx.strokeStyle = "rgba(151, 163, 179, 0.045)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = majorStep; x < width; x += majorStep) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, height);
      }
      for (let y = majorStep; y < height; y += majorStep) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(width, y + 0.5);
      }
      ctx.stroke();

      // Subtle wavefront arcs
      for (const w of waves) {
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(198, 241, 53, ${w.alpha * 0.16})`;
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }

      // Precision node lattice with springy pointer & acoustic wave response
      const cols = Math.ceil(width / gap) + 1;
      const rows = Math.ceil(height / gap) + 1;
      const offsetX = (width % gap) / 2;
      const offsetY = (height % gap) / 2;

      for (let r = 0; r < rows; r++) {
        const baseY = offsetY + r * gap;
        for (let c = 0; c < cols; c++) {
          const baseX = offsetX + c * gap;
          let dx = 0;
          let dy = 0;
          let glow = 0;

          if (pointer.active && !reduced) {
            const px = baseX - pointer.x;
            const py = baseY - pointer.y;
            const d = Math.hypot(px, py);
            if (d < 170 && d > 0.1) {
              const t = 1 - d / 170;
              const ease = t * t;
              dx += (px / d) * ease * 9;
              dy += (py / d) * ease * 9;
              glow = Math.max(glow, ease * 0.85);
            }
          }

          for (const w of waves) {
            const wx = baseX - w.x;
            const wy = baseY - w.y;
            const d = Math.hypot(wx, wy);
            const band = Math.abs(d - w.radius);
            if (band < 46 && d > 0.1) {
              const waveStrength = (1 - band / 46) * w.alpha;
              dx += (wx / d) * waveStrength * 6;
              dy += (wy / d) * waveStrength * 6;
              glow = Math.max(glow, waveStrength);
            }
          }

          const x = baseX + dx;
          const y = baseY + dy;
          const isMajor = r % 4 === 0 && c % 4 === 0;
          const radius = (isMajor ? 1.55 : 1.05) + glow * 1.45;

          if (glow > 0.04) {
            ctx.fillStyle = `rgba(198, 241, 53, ${0.18 + glow * 0.78})`;
          } else {
            ctx.fillStyle = isMajor ? "rgba(151, 163, 179, 0.22)" : "rgba(103, 115, 134, 0.16)";
          }

          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!reduced) raf = window.requestAnimationFrame(draw);
    };

    draw();

    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
      if (ambientInterval !== null) window.clearInterval(ambientInterval);
      if (interactive) {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerdown", onPointerDown);
      }
    };
  }, [gap, ambientPings, interactive]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className={`pointer-events-none h-full w-full ${className}`}
    />
  );
}
