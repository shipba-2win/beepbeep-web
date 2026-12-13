import { SPECIES_CATALOG, type DinoSpecies } from "./types";

export interface DinoSpriteBundle {
  dinos: Record<DinoSpecies, HTMLImageElement>;
  shadow: HTMLImageElement;
  grassHills: HTMLImageElement;
  lake: HTMLImageElement;
  props: HTMLImageElement;
}

let cachedPromise: Promise<DinoSpriteBundle> | null = null;
let cachedBundle: DinoSpriteBundle | null = null;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/** Loads and caches all pixel-art PNGs from `/dino/` once across every mounted canvas. */
export function loadDinoSprites(): Promise<DinoSpriteBundle> {
  if (cachedBundle) return Promise.resolve(cachedBundle);
  if (!cachedPromise) {
    cachedPromise = Promise.all([
      loadImage(SPECIES_CATALOG.doux.spriteFile),
      loadImage(SPECIES_CATALOG.mort.spriteFile),
      loadImage(SPECIES_CATALOG.tard.spriteFile),
      loadImage(SPECIES_CATALOG.vita.spriteFile),
      loadImage("/dino/shadow.png"),
      loadImage("/dino/grass-hills.png"),
      loadImage("/dino/lake.png"),
      loadImage("/dino/props.png"),
    ]).then(([doux, mort, tard, vita, shadow, grassHills, lake, props]) => {
      cachedBundle = {
        dinos: { doux, mort, tard, vita },
        shadow,
        grassHills,
        lake,
        props,
      };
      return cachedBundle;
    });
  }
  return cachedPromise;
}

export function getLoadedDinoSprites(): DinoSpriteBundle | null {
  return cachedBundle;
}

/**
 * Verified 16x16 tile coordinates in `/dino/grass-hills.png` (256x80 = 16x5):
 * Solid opaque grass & flower tiles for the meadow floor.
 */
export const GRASS_FLOOR_TILES: readonly [number, number][] = [
  [6, 1], // plain grass (most common)
  [6, 1],
  [6, 1],
  [14, 1], // subtle grass tuft
  [12, 3], // tufted grass
  [13, 3], // tufted grass 2
  [14, 3], // grass + pink flower
  [15, 3], // grass + blue flower
  [12, 4], // grass blades
  [13, 4], // grass blades 2
  [14, 4], // grass + yellow flower
  [15, 4], // grass + pink & yellow flowers
];

/** Exact 24x24 frame indices in Arks' DinoSprites sheets (0..23). */
export const DINO_ANIM_FRAMES = {
  idle: [0, 1, 2, 3],
  walk: [4, 5, 6, 7, 8, 9],
  kick: [10, 11, 12],
  hurt: [13, 14, 15, 16],
  crouch: [17],
  dash: [18, 19, 20, 21, 22, 23],
} as const;
