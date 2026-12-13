import { DINO_ANIM_FRAMES, GRASS_FLOOR_TILES, type DinoSpriteBundle } from "./sprites";
import {
  GRID_COLS,
  GRID_ROWS,
  SPECIES_CATALOG,
  TILE_SIZE,
  WORLD_H,
  WORLD_W,
  type DinoEmoteKind,
  type DinoEntity,
  type EdgeSide,
  type MeadowProp,
  type MeadowWorld,
} from "./types";

const PIXEL_HEART = [
  "0110110",
  "1111111",
  "1111111",
  "0111110",
  "0011100",
  "0001000",
];

const PIXEL_STAR = [
  "0001000",
  "0011100",
  "1111111",
  "0111110",
  "0110110",
  "1000001",
];

const PIXEL_EXCLAIM = [
  "0110",
  "0110",
  "0110",
  "0110",
  "0000",
  "0110",
];

const PIXEL_QUESTION = [
  "01110",
  "10001",
  "00010",
  "00100",
  "00000",
  "00100",
];

const PIXEL_MUSIC = [
  "001111",
  "001001",
  "001001",
  "111011",
  "111011",
];

function drawBitmap(
  ctx: CanvasRenderingContext2D,
  map: readonly string[],
  cx: number,
  cy: number,
  color: string,
  outlineColor?: string,
) {
  const h = map.length;
  const w = map[0].length;
  const x0 = Math.round(cx - w / 2);
  const y0 = Math.round(cy - h / 2);
  if (outlineColor) {
    ctx.fillStyle = outlineColor;
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        if (map[r][c] === "1") {
          ctx.fillRect(x0 + c - 1, y0 + r, 3, 1);
          ctx.fillRect(x0 + c, y0 + r - 1, 1, 3);
        }
      }
    }
  }
  ctx.fillStyle = color;
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      if (map[r][c] === "1") ctx.fillRect(x0 + c, y0 + r, 1, 1);
    }
  }
}

/**
 * Renders the 192x288 logical pixel-art Tamagotchi world onto a crisp scaled canvas,
 * then draws crisp readable retro speech bubbles & edge radar hints on top in screen pixels.
 */
export function renderMeadowCanvas(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  world: MeadowWorld,
  sprites: DinoSpriteBundle | null,
) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Dark forest outer backdrop (#323e4f matches Props.png canopy corner pixels!)
  ctx.fillStyle = "#323e4f";
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  // Fit 192x288 world cleanly to fill the canvas while preserving crisp pixel art aspect
  const scaleX = canvasWidth / WORLD_W;
  const scaleY = canvasHeight / WORLD_H;
  const scale = Math.max(scaleX, scaleY);
  const offsetX = Math.floor((canvasWidth - WORLD_W * scale) * 0.5);
  const offsetY = Math.floor((canvasHeight - WORLD_H * scale) * 0.5);

  const shakeX = world.screenShake > 0.1 ? (Math.random() - 0.5) * world.screenShake * 2 : 0;
  const shakeY = world.screenShake > 0.1 ? (Math.random() - 0.5) * world.screenShake * 2 : 0;

  ctx.save();
  ctx.translate(offsetX + shakeX * scale, offsetY + shakeY * scale);
  ctx.scale(scale, scale);

  if (!sprites) {
    // Instant crisp fallback while PNGs finish decoding (<30ms)
    ctx.fillStyle = "#8fde5d";
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    ctx.restore();
    ctx.restore();
    return;
  }

  // 1. Solid grass base prevents any fractional-DPR hairline seams between tiles
  ctx.fillStyle = "#8fde5d";
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  // Grass & wildflowers floor
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const idx = world.grassGrid[row * GRID_COLS + col] ?? 0;
      const [tx, ty] = GRASS_FLOOR_TILES[idx % GRASS_FLOOR_TILES.length];
      ctx.drawImage(
        sprites.grassHills,
        tx * TILE_SIZE,
        ty * TILE_SIZE,
        TILE_SIZE,
        TILE_SIZE,
        col * TILE_SIZE,
        row * TILE_SIZE,
        TILE_SIZE,
        TILE_SIZE,
      );
    }
  }

  // 2. Raised grassy hill plateau (3x3 decorated tiles in grass-hills.png cols 13..15, rows 0..2)
  const h = world.hill;
  for (let dy = 0; dy < h.h; dy++) {
    for (let dx = 0; dx < h.w; dx++) {
      const sx = (13 + (dx === 0 ? 0 : dx === h.w - 1 ? 2 : 1)) * TILE_SIZE;
      const sy = (dy === 0 ? 0 : dy === h.h - 1 ? 2 : 1) * TILE_SIZE;
      ctx.drawImage(
        sprites.grassHills,
        sx,
        sy,
        TILE_SIZE,
        TILE_SIZE,
        (h.tx + dx) * TILE_SIZE,
        (h.ty + dy) * TILE_SIZE,
        TILE_SIZE,
        TILE_SIZE,
      );
    }
  }

  // 3. Shimmering blue pixel lake/pond (3x3 tiles in lake.png cols 5..7, rows 0..2)
  const p = world.pond;
  for (let dy = 0; dy < p.h; dy++) {
    for (let dx = 0; dx < p.w; dx++) {
      const sx = (5 + (dx === 0 ? 0 : dx === p.w - 1 ? 2 : 1)) * TILE_SIZE;
      const sy = (dy === 0 ? 0 : dy === p.h - 1 ? 2 : 1) * TILE_SIZE;
      ctx.drawImage(
        sprites.lake,
        sx,
        sy,
        TILE_SIZE,
        TILE_SIZE,
        (p.tx + dx) * TILE_SIZE,
        (p.ty + dy) * TILE_SIZE,
        TILE_SIZE,
        TILE_SIZE,
      );
    }
  }
  // Pond pebbles & subtle animated water glint
  for (const peb of p.pebbles) {
    const sx = (12 + (peb.variant % 4)) * TILE_SIZE;
    const sy = 3 * TILE_SIZE;
    ctx.drawImage(
      sprites.lake,
      sx,
      sy,
      TILE_SIZE,
      TILE_SIZE,
      peb.tx * TILE_SIZE,
      peb.ty * TILE_SIZE,
      TILE_SIZE,
      TILE_SIZE,
    );
  }
  const glintFrame = Math.floor(world.time * 2.5) % 4;
  ctx.fillStyle = "rgba(255,255,255,0.65)";
  ctx.fillRect((p.tx + 0.6) * TILE_SIZE + glintFrame * 2, (p.ty + 0.8) * TILE_SIZE, 3, 1);
  ctx.fillRect((p.tx + 1.8) * TILE_SIZE - glintFrame, (p.ty + 2.1) * TILE_SIZE, 2, 1);

  // 4. Wooden fence garden nook (props.png cols 0..2, rows 0..2)
  const f = world.fence;
  for (let dy = 0; dy < f.h; dy++) {
    for (let dx = 0; dx < f.w; dx++) {
      // Leave an entrance gap at bottom middle so dino can stroll in!
      if (dy === f.h - 1 && dx === 1) continue;
      const sx = (dx === 0 ? 0 : dx === f.w - 1 ? 2 : 1) * TILE_SIZE;
      const sy = (dy === 0 ? 0 : dy === f.h - 1 ? 2 : 1) * TILE_SIZE;
      ctx.drawImage(
        sprites.props,
        sx,
        sy,
        TILE_SIZE,
        TILE_SIZE,
        (f.tx + dx) * TILE_SIZE,
        (f.ty + dy) * TILE_SIZE,
        TILE_SIZE,
        TILE_SIZE,
      );
    }
  }

  // 5. Ripples on grass/water (acoustic BeepBeep chirp rings, tap rings, pond splashes)
  for (const r of world.ripples) {
    ctx.save();
    ctx.globalAlpha = r.alpha;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = r.kind === "chirp" ? 2 : 1.2;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
    ctx.stroke();
    if (r.kind === "chirp" && r.radius > 14) {
      ctx.globalAlpha = r.alpha * 0.45;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius - 8, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 6. Portal bridge on docked edge!
  const openPortalEdge = world.portal.openProgress > 0.12 ? world.portal.edge : null;
  if (openPortalEdge) {
    drawPortalBridge(ctx, sprites, openPortalEdge, world.portal.lane, world.portal.openProgress, world.time, world.portal.neighborColor);
  }

  // 7. Footsteps when home dino is visiting away
  if (world.homeDino.aiState === "away" && world.portal.edge) {
    drawAwayFootprints(ctx, world.portal.edge, world.portal.lane, world.time);
  }

  // 8. Y-sorted props, collectibles, and dinos (depth feels genuinely 2.5D RPG!)
  type DrawItem = { y: number; draw: () => void };
  const drawList: DrawItem[] = [];

  for (const prop of world.props) {
    drawList.push({
      y: prop.cy,
      draw: () => drawProp(ctx, sprites, prop, world.time),
    });
  }

  for (const item of world.items) {
    drawList.push({
      y: item.y,
      draw: () => {
        const bob = Math.sin(item.bobPhase) * 1.5;
        // Shadow
        ctx.fillStyle = "rgba(0,0,0,0.22)";
        ctx.fillRect(Math.round(item.x - 4), Math.round(item.y + 2), 8, 3);
        if (item.kind === "coin") {
          // Gold coin sprite at props.png col 6, row 3
          ctx.drawImage(
            sprites.props,
            6 * TILE_SIZE,
            3 * TILE_SIZE,
            TILE_SIZE,
            TILE_SIZE,
            Math.round(item.x - 6),
            Math.round(item.y - 10 - item.z + bob),
            12,
            12,
          );
        } else {
          // Juicy pixel berry snack!
          const bx = Math.round(item.x);
          const by = Math.round(item.y - 5 - item.z + bob);
          ctx.fillStyle = "#14532d";
          ctx.fillRect(bx - 1, by - 5, 3, 2);
          ctx.fillStyle = "#4ade80";
          ctx.fillRect(bx - 2, by - 4, 4, 1);
          ctx.fillStyle = "#9f1239";
          ctx.fillRect(bx - 3, by - 3, 6, 5);
          ctx.fillStyle = "#fb7185";
          ctx.fillRect(bx - 2, by - 2, 4, 3);
          ctx.fillStyle = "#ffe4e6";
          ctx.fillRect(bx - 1, by - 2, 1, 1);
        }
      },
    });
  }

  const allDinos: DinoEntity[] = [
    ...(world.homeDino.aiState !== "away" ? [world.homeDino] : []),
    ...world.visitors,
  ];
  for (const dino of allDinos) {
    drawList.push({
      y: dino.y + 4,
      draw: () => drawDino(ctx, sprites, dino),
    });
  }

  drawList.sort((a, b) => a.y - b.y);
  for (const d of drawList) d.draw();

  // 9. Scalloped dark forest canopy border around the 12x18 perimeter (with open gap for active bridge!)
  drawCanopyBorder(ctx, sprites, openPortalEdge, world.portal.lane);

  // Re-draw dinos that are currently mid-crossing so they cleanly pass OVER the border gap to the bezel!
  for (const dino of allDinos) {
    if (dino.aiState === "crossing_out" || dino.aiState === "crossing_in" || dino.aiState === "returning_out") {
      drawDino(ctx, sprites, dino);
    }
  }

  // 10. Butterflies
  for (const b of world.butterflies) {
    const wing = Math.sin(b.phase * 2.5) > 0 ? 2 : 1;
    ctx.fillStyle = b.color;
    ctx.fillRect(Math.round(b.x - wing), Math.round(b.y), wing, 2);
    ctx.fillRect(Math.round(b.x + 1), Math.round(b.y), wing, 2);
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(Math.round(b.x), Math.round(b.y), 1, 2);
  }

  // 11. Pixel particles
  for (const pt of world.particles) {
    const a = Math.max(0, Math.min(1, pt.life / Math.max(0.2, pt.maxLife)));
    ctx.save();
    ctx.globalAlpha = a;
    if (pt.kind === "heart") {
      drawBitmap(ctx, PIXEL_HEART, pt.x, pt.y, pt.color ?? "#fb7185", "#4c0519");
    } else if (pt.kind === "star") {
      drawBitmap(ctx, PIXEL_STAR, pt.x, pt.y, pt.color ?? "#fde047", "#713f12");
    } else if (pt.kind === "music") {
      drawBitmap(ctx, PIXEL_MUSIC, pt.x, pt.y, "#c6f135", "#1a2e05");
    } else if (pt.kind === "zzz") {
      ctx.fillStyle = "#e0f2fe";
      ctx.fillRect(Math.round(pt.x - 2), Math.round(pt.y - 2), 4, 1);
      ctx.fillRect(Math.round(pt.x), Math.round(pt.y - 1), 1, 1);
      ctx.fillRect(Math.round(pt.x - 1), Math.round(pt.y), 1, 1);
      ctx.fillRect(Math.round(pt.x - 2), Math.round(pt.y + 1), 4, 1);
    } else if (pt.kind === "footstep") {
      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.fillRect(Math.round(pt.x - 1), Math.round(pt.y - 1), 3, 2);
    } else {
      ctx.fillStyle = pt.color ?? "#fde047";
      ctx.fillRect(Math.round(pt.x - 1), Math.round(pt.y - 1), 2, 2);
    }
    ctx.restore();
  }

  // 12. Pixel emote badges above dinos
  for (const dino of allDinos) {
    if (dino.emote) {
      drawEmoteBubble(ctx, dino.x, dino.y - 22 - dino.hopZ, dino.emote.kind, world.time);
    }
  }

  // 13. Sleep / low-battery twilight overlay + warm firefly glow
  if (world.nightTint > 0.02) {
    ctx.fillStyle = `rgba(10, 18, 36, ${world.nightTint.toFixed(3)})`;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    // Warm cozy firefly around the dino
    const glowR = 26 + Math.sin(world.time * 3) * 3;
    const grad = ctx.createRadialGradient(world.homeDino.x, world.homeDino.y, 2, world.homeDino.x, world.homeDino.y, glowR);
    grad.addColorStop(0, `rgba(253, 224, 71, ${(world.nightTint * 0.42).toFixed(3)})`);
    grad.addColorStop(1, "rgba(253, 224, 71, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(world.homeDino.x - glowR, world.homeDino.y - glowR, glowR * 2, glowR * 2);
  }

  // 14. Curious edge pulsing arrow indicator (when another phone is 18..56 cm away!)
  if (world.portal.mode === "curious" && world.portal.edge) {
    drawCuriousEdgeBeacon(ctx, world.portal.edge, world.portal.lane, world.portal.neighborColor, world.time);
  }

  ctx.restore(); // Exit logical pixel transform -> draw razor-sharp screen-space speech bubbles & name tags!

  // 15. Crisp RPG Speech Bubbles & Name Tags (readable at ANY phone or stage scale!)
  const toScreen = (wx: number, wy: number) => ({
    sx: offsetX + (wx + shakeX) * scale,
    sy: offsetY + (wy + shakeY) * scale,
  });

  // Name tag for visiting dino(s) so you immediately see two distinct dinos!
  for (const v of world.visitors) {
    const pos = toScreen(v.x, v.y + 13);
    drawCrispTag(ctx, pos.sx, pos.sy, `${v.name} · visita`, SPECIES_CATALOG[v.species].accent, scale);
  }

  // "Visiting away" wooden signpost on the empty home meadow
  if (world.homeDino.aiState === "away" && world.homeDino.visitingLabel) {
    const pos = toScreen(WORLD_W * 0.5, WORLD_H * 0.48);
    drawSpeechBubble(
      ctx,
      pos.sx,
      pos.sy,
      `${world.homeDino.name} fue a visitar a ${world.homeDino.visitingLabel}`,
      "#c6f135",
      canvasWidth,
      scale,
      false,
    );
  }

  // Active speech bubbles above talking dinos
  for (const dino of allDinos) {
    if (!dino.speech) continue;
    const pos = toScreen(dino.x, dino.y - 23 - dino.hopZ);
    drawSpeechBubble(
      ctx,
      pos.sx,
      pos.sy,
      dino.speech.text,
      SPECIES_CATALOG[dino.species].accent,
      canvasWidth,
      scale,
      true,
    );
  }

  // Curious edge pill label showing neighbor name & live distance in cm
  if (world.portal.mode === "curious" && world.portal.edge && world.portal.distCm !== null) {
    const edgePt = edgeLabelAnchor(world.portal.edge, world.portal.lane);
    const pos = toScreen(edgePt.x, edgePt.y);
    drawCrispTag(
      ctx,
      Math.max(58, Math.min(canvasWidth - 58, pos.sx)),
      Math.max(24, Math.min(canvasHeight - 24, pos.sy)),
      `${world.portal.neighborName} · ${Math.round(world.portal.distCm)} cm`,
      world.portal.neighborColor,
      scale,
    );
  }

  ctx.restore();
}

function drawDino(ctx: CanvasRenderingContext2D, sprites: DinoSpriteBundle, d: DinoEntity) {
  const frames = DINO_ANIM_FRAMES[d.anim];
  const fps = d.anim === "dash" ? 13 : d.anim === "walk" ? 9 : d.anim === "kick" ? 10 : 5;
  const frameIdx = frames[Math.floor(d.animTime * fps) % frames.length];
  const sheet = sprites.dinos[d.species];

  // Ground shadow directly beneath dino feet (oval sits at y=18..22 inside 24x24 shadow.png)
  const shadowScale = Math.max(0.55, 1 - d.hopZ / 36);
  const sw = 24 * shadowScale;
  const sh = 24 * shadowScale;
  ctx.save();
  ctx.globalAlpha = 0.55 * shadowScale;
  ctx.drawImage(
    sprites.shadow,
    0,
    0,
    24,
    24,
    Math.round(d.x - sw / 2),
    Math.round(d.y - sh + 2),
    Math.round(sw),
    Math.round(sh),
  );
  ctx.restore();

  // Crisp 24x24 pixel dino sprite (drawn slightly larger: 26x26 for unmistakable Tamagotchi presence)
  const size = 26;
  ctx.save();
  ctx.translate(Math.round(d.x), Math.round(d.y - 11 - d.hopZ));
  if (d.facing < 0) ctx.scale(-1, 1);
  ctx.drawImage(sheet, frameIdx * 24, 0, 24, 24, -size / 2, -size / 2, size, size);
  ctx.restore();
}

function drawProp(ctx: CanvasRenderingContext2D, sprites: DinoSpriteBundle, prop: MeadowProp, time: number) {
  const jitter = prop.shakeTimer > 0 ? Math.sin(time * 55) * 1.6 : 0;
  const x = prop.tx * TILE_SIZE + jitter;
  const y = prop.ty * TILE_SIZE;

  if (prop.kind === "tree_round") {
    ctx.drawImage(sprites.props, 0, 4 * TILE_SIZE, 32, 32, Math.round(x), Math.round(y), 32, 32);
  } else if (prop.kind === "tree_pine") {
    ctx.drawImage(sprites.props, 2 * TILE_SIZE, 4 * TILE_SIZE, 32, 32, Math.round(x), Math.round(y), 32, 32);
  } else if (prop.kind === "bush") {
    ctx.drawImage(sprites.props, 4 * TILE_SIZE, 3 * TILE_SIZE, 16, 16, Math.round(x), Math.round(y), 16, 16);
  } else if (prop.kind === "rock") {
    ctx.drawImage(sprites.props, 5 * TILE_SIZE, 3 * TILE_SIZE, 16, 16, Math.round(x), Math.round(y), 16, 16);
  } else if (prop.kind === "key") {
    const bob = Math.sin(time * 3.2) * 1;
    ctx.drawImage(
      sprites.props,
      (prop.keyCol ?? 4) * TILE_SIZE,
      (prop.keyRow ?? 4) * TILE_SIZE,
      16,
      16,
      Math.round(x),
      Math.round(y + bob),
      16,
      16,
    );
  } else if (prop.kind === "chest") {
    const col = prop.chestCol ?? 4;
    if (prop.open) {
      // Open chest is 16x32 in props.png rows 1..2
      ctx.drawImage(sprites.props, col * TILE_SIZE, 1 * TILE_SIZE, 16, 32, Math.round(x), Math.round(y - 16), 16, 32);
    } else {
      // Closed chest is 16x16 in props.png row 0
      ctx.drawImage(sprites.props, col * TILE_SIZE, 0, 16, 16, Math.round(x), Math.round(y), 16, 16);
    }
  }
}

function drawCanopyBorder(
  ctx: CanvasRenderingContext2D,
  sprites: DinoSpriteBundle,
  openEdge: EdgeSide | null,
  laneRatio: number,
) {
  const laneRow = Math.max(2, Math.min(GRID_ROWS - 4, Math.round(laneRatio * GRID_ROWS) - 1));
  const laneCol = Math.max(2, Math.min(GRID_COLS - 4, Math.round(laneRatio * GRID_COLS) - 1));

  const drawCanopyTile = (sxCol: number, syRow: number, gx: number, gy: number) => {
    ctx.drawImage(
      sprites.props,
      sxCol * TILE_SIZE,
      syRow * TILE_SIZE,
      TILE_SIZE,
      TILE_SIZE,
      gx * TILE_SIZE,
      gy * TILE_SIZE,
      TILE_SIZE,
      TILE_SIZE,
    );
  };

  // Corners
  drawCanopyTile(7, 3, 0, 0);
  drawCanopyTile(9, 3, GRID_COLS - 1, 0);
  drawCanopyTile(7, 5, 0, GRID_ROWS - 1);
  drawCanopyTile(9, 5, GRID_COLS - 1, GRID_ROWS - 1);

  // Top & Bottom edges
  for (let c = 1; c < GRID_COLS - 1; c++) {
    if (!(openEdge === "top" && (c === laneCol || c === laneCol + 1))) {
      drawCanopyTile(8, 3, c, 0);
    }
    if (!(openEdge === "bottom" && (c === laneCol || c === laneCol + 1))) {
      drawCanopyTile(8, 5, c, GRID_ROWS - 1);
    }
  }

  // Left & Right edges
  for (let r = 1; r < GRID_ROWS - 1; r++) {
    if (!(openEdge === "left" && (r === laneRow || r === laneRow + 1))) {
      drawCanopyTile(7, 4, 0, r);
    }
    if (!(openEdge === "right" && (r === laneRow || r === laneRow + 1))) {
      drawCanopyTile(9, 4, GRID_COLS - 1, r);
    }
  }
}

function drawPortalBridge(
  ctx: CanvasRenderingContext2D,
  sprites: DinoSpriteBundle,
  edge: EdgeSide,
  laneRatio: number,
  progress: number,
  time: number,
  accent: string,
) {
  const laneRow = Math.max(2, Math.min(GRID_ROWS - 4, Math.round(laneRatio * GRID_ROWS) - 1));
  const laneCol = Math.max(2, Math.min(GRID_COLS - 4, Math.round(laneRatio * GRID_COLS) - 1));

  ctx.save();
  ctx.globalAlpha = Math.min(1, progress * 1.25);

  // Soft glowing meadow seam right at the touching bezel!
  const pulse = 0.45 + 0.35 * Math.sin(time * 5.5);
  ctx.fillStyle = accent;
  ctx.globalAlpha = pulse * progress * 0.42;

  if (edge === "right") {
    ctx.fillRect(WORLD_W - 10, laneRow * TILE_SIZE - 2, 10, TILE_SIZE * 2 + 4);
    ctx.globalAlpha = Math.min(1, progress);
    // Horizontal wooden bridge (props.png cols 0..2, row 3)
    ctx.drawImage(sprites.props, 0, 3 * TILE_SIZE, 48, 16, WORLD_W - 36, (laneRow + 0.5) * TILE_SIZE, 36, 16);
  } else if (edge === "left") {
    ctx.fillRect(0, laneRow * TILE_SIZE - 2, 10, TILE_SIZE * 2 + 4);
    ctx.globalAlpha = Math.min(1, progress);
    ctx.drawImage(sprites.props, 0, 3 * TILE_SIZE, 48, 16, 0, (laneRow + 0.5) * TILE_SIZE, 36, 16);
  } else if (edge === "top") {
    ctx.fillRect(laneCol * TILE_SIZE - 2, 0, TILE_SIZE * 2 + 4, 10);
    ctx.globalAlpha = Math.min(1, progress);
    // Vertical wooden bridge (props.png col 3, rows 0..2)
    ctx.drawImage(sprites.props, 3 * TILE_SIZE, 0, 16, 48, (laneCol + 0.5) * TILE_SIZE, 0, 16, 36);
  } else if (edge === "bottom") {
    ctx.fillRect(laneCol * TILE_SIZE - 2, WORLD_H - 10, TILE_SIZE * 2 + 4, 10);
    ctx.globalAlpha = Math.min(1, progress);
    ctx.drawImage(sprites.props, 3 * TILE_SIZE, 0, 16, 48, (laneCol + 0.5) * TILE_SIZE, WORLD_H - 36, 16, 36);
  }

  ctx.restore();
}

function drawAwayFootprints(ctx: CanvasRenderingContext2D, edge: EdgeSide, laneRatio: number, time: number) {
  const cx = WORLD_W * 0.5;
  const cy = WORLD_H * 0.52;
  const tx = edge === "right" ? WORLD_W - 8 : edge === "left" ? 8 : WORLD_W * laneRatio;
  const ty = edge === "bottom" ? WORLD_H - 8 : edge === "top" ? 8 : WORLD_H * laneRatio;
  ctx.save();
  for (let i = 1; i <= 6; i++) {
    const t = i / 7;
    const x = cx + (tx - cx) * t;
    const y = cy + (ty - cy) * t + (i % 2 === 0 ? -2 : 2);
    const wave = 0.25 + 0.35 * Math.sin(time * 4 - i * 0.8);
    ctx.fillStyle = `rgba(34, 62, 28, ${wave.toFixed(2)})`;
    ctx.fillRect(Math.round(x - 1), Math.round(y - 1), 3, 2);
  }
  ctx.restore();
}

function drawEmoteBubble(ctx: CanvasRenderingContext2D, x: number, y: number, kind: DinoEmoteKind, time: number) {
  const bob = Math.sin(time * 7) * 1.4;
  const bx = Math.round(x);
  const by = Math.round(y + bob);

  // Tiny crisp white pixel speech badge
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(bx - 7, by - 6, 14, 11);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(bx - 6, by - 5, 12, 9);
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(bx - 1, by + 5, 2, 2);

  if (kind === "heart") drawBitmap(ctx, PIXEL_HEART, bx, by - 0.5, "#f43f5e");
  else if (kind === "exclaim") drawBitmap(ctx, PIXEL_EXCLAIM, bx, by - 0.5, "#ea580c");
  else if (kind === "question") drawBitmap(ctx, PIXEL_QUESTION, bx, by - 0.5, "#2563eb");
  else if (kind === "music") drawBitmap(ctx, PIXEL_MUSIC, bx, by - 0.5, "#16a34a");
  else if (kind === "star" || kind === "coin") drawBitmap(ctx, PIXEL_STAR, bx, by - 0.5, "#eab308");
  else if (kind === "wave") drawBitmap(ctx, PIXEL_HEART, bx, by - 0.5, "#c6f135", "#365314");
  else if (kind === "zzz") {
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(bx - 2, by - 2, 4, 1);
    ctx.fillRect(bx, by - 1, 1, 1);
    ctx.fillRect(bx - 1, by, 1, 1);
    ctx.fillRect(bx - 2, by + 1, 4, 1);
  }
}

function drawCuriousEdgeBeacon(
  ctx: CanvasRenderingContext2D,
  edge: EdgeSide,
  laneRatio: number,
  color: string,
  time: number,
) {
  const pulse = 0.5 + 0.5 * Math.sin(time * 6.5);
  const shift = Math.sin(time * 6.5) * 2.5;
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.32 + pulse * 0.45;
  if (edge === "right") {
    const y = Math.round(WORLD_H * laneRatio);
    ctx.fillRect(WORLD_W - 4, y - 16, 4, 32);
    drawBitmap(ctx, PIXEL_EXCLAIM, WORLD_W - 10 + shift, y, color, "#080a0d");
  } else if (edge === "left") {
    const y = Math.round(WORLD_H * laneRatio);
    ctx.fillRect(0, y - 16, 4, 32);
    drawBitmap(ctx, PIXEL_EXCLAIM, 10 - shift, y, color, "#080a0d");
  } else if (edge === "top") {
    const x = Math.round(WORLD_W * laneRatio);
    ctx.fillRect(x - 16, 0, 32, 4);
    drawBitmap(ctx, PIXEL_EXCLAIM, x, 10 - shift, color, "#080a0d");
  } else {
    const x = Math.round(WORLD_W * laneRatio);
    ctx.fillRect(x - 16, WORLD_H - 4, 32, 4);
    drawBitmap(ctx, PIXEL_EXCLAIM, x, WORLD_H - 10 + shift, color, "#080a0d");
  }
  ctx.restore();
}

function edgeLabelAnchor(edge: EdgeSide, laneRatio: number) {
  switch (edge) {
    case "right":
      return { x: WORLD_W - 48, y: WORLD_H * laneRatio - 22 };
    case "left":
      return { x: 48, y: WORLD_H * laneRatio - 22 };
    case "top":
      return { x: WORLD_W * laneRatio, y: 24 };
    case "bottom":
      return { x: WORLD_W * laneRatio, y: WORLD_H - 24 };
  }
}

function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  text: string,
  accent: string,
  canvasWidth: number,
  scale: number,
  withTail: boolean,
) {
  const fontSize = Math.max(10, Math.min(13, Math.round(scale * 4.4)));
  ctx.save();
  ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
  const maxTextW = Math.min(canvasWidth - 28, Math.max(120, canvasWidth * 0.78));
  const lines = wrapText(ctx, text, maxTextW);
  const lineH = Math.round(fontSize * 1.3);
  const textW = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const padX = 9;
  const padY = 6;
  const bw = Math.round(textW + padX * 2);
  const bh = Math.round(lines.length * lineH + padY * 2);
  const bx = Math.round(Math.max(8, Math.min(canvasWidth - bw - 8, sx - bw / 2)));
  const by = Math.round(Math.max(8, sy - bh - (withTail ? 8 : 0)));

  // Crisp pixel-inspired retro dialogue card (dark border, crisp off-white fill, species color bar)
  ctx.fillStyle = "rgba(8, 10, 13, 0.94)";
  roundRect(ctx, bx - 1.5, by - 1.5, bw + 3, bh + 3, 7);
  ctx.fill();

  ctx.fillStyle = "#f8fafc";
  roundRect(ctx, bx, by, bw, bh, 5.5);
  ctx.fill();

  // Accent top hairline
  ctx.fillStyle = accent;
  ctx.fillRect(bx + 5, by, bw - 10, 2);

  if (withTail) {
    const tx = Math.max(bx + 10, Math.min(bx + bw - 10, sx));
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.moveTo(tx - 5, by + bh - 1);
    ctx.lineTo(tx + 5, by + bh - 1);
    ctx.lineTo(tx, by + bh + 6);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = "#0f172a";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  lines.forEach((line, i) => {
    ctx.fillText(line, bx + padX, by + padY + i * lineH);
  });
  ctx.restore();
}

function drawCrispTag(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  text: string,
  dotColor: string,
  scale: number,
) {
  const fontSize = Math.max(9, Math.min(11, Math.round(scale * 3.8)));
  ctx.save();
  ctx.font = `600 ${fontSize}px ui-monospace, monospace`;
  const tw = ctx.measureText(text).width;
  const bw = Math.round(tw + 20);
  const bh = Math.round(fontSize + 9);
  const bx = Math.round(sx - bw / 2);
  const by = Math.round(sy - bh / 2);

  ctx.fillStyle = "rgba(8, 10, 13, 0.86)";
  roundRect(ctx, bx, by, bw, bh, 999);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = dotColor;
  ctx.beginPath();
  ctx.arc(bx + 8, by + bh / 2, 3, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#e8edf3";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, bx + 14, by + bh / 2 + 0.5);
  ctx.restore();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width <= maxWidth || !cur) cur = next;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Convert pointer CSS coordinates inside canvas into logical meadow coordinates (0..WORLD_W, 0..WORLD_H). */
export function clientToMeadowCoords(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
): { wx: number; wy: number } {
  const rect = canvas.getBoundingClientRect();
  const px = clientX - rect.left;
  const py = clientY - rect.top;
  const scale = Math.max(rect.width / WORLD_W, rect.height / WORLD_H);
  const offsetX = (rect.width - WORLD_W * scale) * 0.5;
  const offsetY = (rect.height - WORLD_H * scale) * 0.5;
  return {
    wx: (px - offsetX) / scale,
    wy: (py - offsetY) / scale,
  };
}
