// Draws an island in isometric view as one PNG: sea round a sand beach, grass where you build, and a
// theme's ground (dirt, desert) round each landmark. Tiles are PixelLab isometric tiles in
// art/source/tiles/iso (64 px wide diamonds). renderIsland adds every placed object for visits and
// shared links; the app draws objects itself on top of renderGround.
//
// Geometry (art pixels, before GROUND_SCALE): N = size + 2 * MARGIN cells per side. A point (u, v)
// in cell units, with (0, 0) the window's top corner including the margin, lands at
//   x = (u - v) * ISO_W / 2 + N * ISO_W / 2,   y = (u + v) * ISO_H / 2 + TOP_PAD
// so cell (i, j) has its diamond centre at (i + 0.5, j + 0.5). apps/mobile/src/ui/iso.ts mirrors this.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pngjs from 'pngjs';
import { decorations } from '../rules/data.js';
import { footprint, windowFor, type Placed } from '../rules/island.js';

const { PNG } = pngjs;
type Png = InstanceType<typeof PNG>;

const artDir = join(import.meta.dirname, '../../../../art/source');
const tilesDir = process.env.TILES_DIR ?? join(artDir, 'tiles/iso');
/** Width of one cell's diamond in art pixels (also the width per cell of the whole picture). */
export const TILE_PX = 64;
export const ISO_W = 64;
export const ISO_H = 32;
/** Room above the top corner for tall things at the back. */
export const TOP_PAD = 96;
/** Room below the bottom corner for the island's earth sides. */
export const BOTTOM_PAD = 24;
/** Cells of beach and sea drawn round the island on each side. */
export const MARGIN = 2;
/** Output scale, so phones zoomed in still see whole pixels. */
export const GROUND_SCALE = 2;

export const isoSize = (size: number) => {
  const N = size + MARGIN * 2;
  return { N, width: N * ISO_W, height: N * ISO_H + TOP_PAD + BOTTOM_PAD };
};
export const isoPoint = (N: number, u: number, v: number) => ({ x: ((u - v) * ISO_W) / 2 + (N * ISO_W) / 2, y: ((u + v) * ISO_H) / 2 + TOP_PAD });

// ---------------------------------------------------------------------------------------------
// Tiles

interface Tile { img: Png; top: number } // top: first opaque row (the diamond's top corner)
const tileCache = new Map<string, Tile>();
function tile(name: string): Tile {
  let t = tileCache.get(name);
  if (!t) {
    const img = PNG.sync.read(readFileSync(join(tilesDir, `${name}.png`)));
    let top = 0;
    outer: for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (img.data[(y * img.width + x) * 4 + 3] > 0) { top = y; break outer; }
    tileCache.set(name, (t = { img, top }));
  }
  return t;
}

/** A stable 0..1 number for a cell and a salt. */
function hash(x: number, y: number, k: number) {
  let h = (x * 374761393 + y * 668265263 + k * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth value noise (cells of 4), so edges wander in runs instead of single teeth. */
function smooth(x: number, y: number, k: number) {
  const C = 4, gx = Math.floor(x / C), gy = Math.floor(y / C), fx = (x - gx * C) / C, fy = (y - gy * C) / C;
  const a = hash(gx, gy, k), b = hash(gx + 1, gy, k), c = hash(gx, gy + 1, k), d = hash(gx + 1, gy + 1, k);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

type Ground = 'deep' | 'shallow' | 'sand' | 'grass' | 'dirt' | 'desert';

/** What ground each cell of the window (margin included) shows. */
export function groundMap(size: number, landmarks: Placed[]): Ground[][] {
  const N = size + MARGIN * 2, w = windowFor(size);
  const ax = (i: number) => i - MARGIN + w.x0, ay = (j: number) => j - MARGIN + w.y0; // island coordinates
  const map: Ground[][] = [];
  for (let j = 0; j < N; j++) {
    const row: Ground[] = [];
    for (let i = 0; i < N; i++) {
      const x = i - MARGIN, y = j - MARGIN; // inside the island when 0 <= x, y < size
      const d = Math.max(-x, x - size + 1, -y, y - size + 1, 0); // 0 inside, 1 = first ring out, ...
      let g: Ground = d === 0 ? 'grass' : d === 1 ? 'sand' : d === 2 ? 'shallow' : 'deep';
      // The coast wanders: some edge grass shows sand, some of the first sea ring is beach.
      const n = smooth(ax(i), ay(j), 23);
      const edge = d === 0 && (x === 0 || y === 0 || x === size - 1 || y === size - 1);
      if (edge && n < 0.3) g = 'sand';
      if (d === 2 && n > 0.68) g = 'sand';
      // Corners of the beach are rounded off.
      if (d === 1 && (x < 0 || x >= size) && (y < 0 || y >= size)) g = 'shallow';
      row.push(g);
    }
    map.push(row);
  }
  // Theme ground under and round each landmark, with a wandering edge.
  for (const l of landmarks) {
    const kind: Ground = (decorations.theme_ground[l.ref] ?? decorations.theme_ground.default) === 'desert' ? 'desert' : 'dirt';
    const lx = l.x - w.x0 + MARGIN, ly = l.y - w.y0 + MARGIN, f = footprint(l);
    for (let j = ly - 1; j <= ly + f; j++) for (let i = lx - 1; i <= lx + f; i++) {
      if (i < MARGIN || j < MARGIN || i >= N - MARGIN || j >= N - MARGIN) continue;
      const ring = i === lx - 1 || i === lx + f || j === ly - 1 || j === ly + f;
      if (ring && smooth(ax(i), ay(j), 11) < 0.35) continue;
      map[j][i] = kind;
    }
  }
  return map;
}

const TILE_FOR: Record<Ground, (i: number, j: number) => string> = {
  deep: () => 'water_deep',
  shallow: () => 'water_shallow',
  sand: () => 'sand',
  grass: (i, j) => (hash(i, j, 7) < 0.22 ? 'grass_b' : 'grass_a'),
  dirt: () => 'dirt',
  desert: () => 'desert',
};

/** Draws src into dst (both art pixels) with its top-left at (dx, dy), alpha-blended. */
function blit(dst: Png, src: Png, dx: number, dy: number, flip = false) {
  for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) {
    const s = (y * src.width + (flip ? src.width - 1 - x : x)) * 4, a = src.data[s + 3];
    if (a < 8) continue;
    const tx = Math.round(dx) + x, ty = Math.round(dy) + y;
    if (tx < 0 || ty < 0 || tx >= dst.width || ty >= dst.height) continue;
    const d = (ty * dst.width + tx) * 4;
    for (let c = 0; c < 3; c++) dst.data[d + c] = Math.round((src.data[s + c] * a + dst.data[d + c] * (255 - a)) / 255);
    dst.data[d + 3] = Math.max(dst.data[d + 3], a);
  }
}

function drawGround(size: number, landmarks: Placed[]): Png {
  const { N, width, height } = isoSize(size);
  const out = new PNG({ width, height });
  // Sea colour behind everything, so the corners of the picture aren't empty.
  // Open sea: one calm colour (the deep tile's darkest common blue); the app animates glints on it.
  const sea = tile('water_deep');
  const mid = ((sea.top + ISO_H / 2 + 3) * sea.img.width + (sea.img.width >> 1) - 9) * 4;
  for (let i = 0; i < out.data.length; i += 4) { out.data[i] = sea.img.data[mid]; out.data[i + 1] = sea.img.data[mid + 1]; out.data[i + 2] = sea.img.data[mid + 2]; out.data[i + 3] = 255; }
  const map = groundMap(size, landmarks), w = windowFor(size);
  // Two passes, back to front: the sea first (open sea is the flat background colour, only the shallow
  // ring is tiled), then land, so the beach and grass show their earth sides over the water.
  for (const pass of ['water', 'land'] as const)
    for (let s = 0; s < 2 * N - 1; s++) for (let i = 0; i < N; i++) {
      const j = s - i;
      if (j < 0 || j >= N) continue;
      const g = map[j][i], water = g === 'deep' || g === 'shallow';
      if ((pass === 'water') !== water || g === 'deep') continue;
      const t = tile(TILE_FOR[g](i - MARGIN + w.x0, j - MARGIN + w.y0)), c = isoPoint(N, i + 0.5, j + 0.5);
      const drop = water ? 6 : 0; // water sits lower than land
      blit(out, t.img, c.x - t.img.width / 2, c.y - ISO_H / 2 - t.top + drop, g !== 'sand' && hash(i, j, 5) < 0.5);
    }
  return out;
}

function scaleUp(src: Png, k: number): Png {
  const out = new PNG({ width: src.width * k, height: src.height * k });
  for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++) {
    const s = (Math.floor(y / k) * src.width + Math.floor(x / k)) * 4;
    src.data.copy(out.data, (y * out.width + x) * 4, s, s + 4);
  }
  return out;
}

export function renderGround(size: number, landmarks: Placed[]): Buffer {
  return PNG.sync.write(scaleUp(drawGround(size, landmarks), GROUND_SCALE), { deflateLevel: 6 });
}

// ---------------------------------------------------------------------------------------------
// Whole-island snapshot: ground plus every placed object, for visits and shared links.

const objectsDir = process.env.OBJECTS_DIR ?? join(artDir, 'objects');
const objectsHdDir = process.env.OBJECTS_HD_DIR ?? join(artDir, 'objects-hd');
const objectCache = new Map<string, Png | null>();
/** HD isometric art when it exists (art/source/objects-hd), else the 16-bit art doubled. */
export function objectImage(name: string): Png | null {
  if (!objectCache.has(name)) {
    try {
      const hd = join(objectsHdDir, `${name}.png`);
      objectCache.set(name, existsSync(hd) ? PNG.sync.read(readFileSync(hd)) : scaleUp(PNG.sync.read(readFileSync(join(objectsDir, `${name}.png`))), 2));
    } catch {
      objectCache.set(name, null);
    }
  }
  return objectCache.get(name)!;
}
export const objectArtName = (o: Pick<Placed, 'kind' | 'ref' | 'level'>) =>
  o.kind === 'landmark' ? `landmark_${o.ref}${o.level && o.level > 1 ? `_${Math.min(3, o.level)}` : ''}` : o.ref;

/** Contact shadow: a flat ellipse of dark ink on the ground under an object's footprint. */
function shadow(dst: Png, cx: number, cy: number, rx: number, ry: number) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
    if (x < 0 || y < 0 || x >= dst.width || y >= dst.height || ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 > 1) continue;
    const d = (y * dst.width + x) * 4;
    for (let c = 0; c < 3; c++) dst.data[d + c] = Math.round(dst.data[d + c] * 0.72 + [0x1f, 0x17, 0x24][c] * 0.28);
  }
}

/** Props have no rule of their own: a big picture means a 2 x 2 one. */
const footprintOf = (o: Placed) => (o.kind === 'prop' ? ((objectImage(objectArtName(o))?.width ?? 0) > 96 ? 2 : 1) : footprint(o));

export function renderIsland(size: number, objects: Placed[]): Buffer {
  const out = drawGround(size, objects.filter((o) => o.kind === 'landmark'));
  const { N } = isoSize(size), w = windowFor(size);
  // Back to front: things nearer the bottom corner cover the ones behind.
  const sorted = [...objects].sort((a, b) => a.x + a.y + 2 * footprintOf(a) - (b.x + b.y + 2 * footprintOf(b)) || a.x - b.x);
  for (const o of sorted) {
    const img = objectImage(objectArtName(o));
    if (!img) continue;
    const f = footprintOf(o), u = o.x - w.x0 + MARGIN, v = o.y - w.y0 + MARGIN;
    const centre = isoPoint(N, u + f / 2, v + f / 2), front = isoPoint(N, u + f, v + f);
    shadow(out, centre.x, centre.y + 2, f * ISO_W * 0.34, f * ISO_H * 0.3);
    blit(out, img, front.x - img.width / 2, front.y - img.height - f * 2);
  }
  return PNG.sync.write(scaleUp(out, GROUND_SCALE), { deflateLevel: 6 });
}
