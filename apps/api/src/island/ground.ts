// Draws an island's ground as one PNG from the PixelLab Wang tilesets in art/source/tiles:
// water around a sand beach, grass where you build, and a theme's ground (desert, dirt) under each corner.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import pngjs from 'pngjs';
import { decorations } from '../rules/data.js';
import { windowFor, type Placed } from '../rules/island.js';

const { PNG } = pngjs;
type Png = InstanceType<typeof PNG>;

const tilesDir = process.env.TILES_DIR ?? join(import.meta.dirname, '../../../../art/source/tiles');
/** Art pixels per island tile: each tile is 2 x 2 ground tiles of 16 px. */
export const TILE_PX = 32;
const SUB = 16;
/** Tiles of beach and sea drawn around the island on each side. */
export const MARGIN = 2;
/** Output scale, so phones never smooth the pixels (3x screens show it 1:1 at 1 art px = 1 pt). */
export const GROUND_SCALE = 3;

interface Tileset { img: Png; byMask: Map<number, { x: number; y: number }> }
function loadTileset(name: string): Tileset {
  const img = PNG.sync.read(readFileSync(join(tilesDir, `${name}.png`)));
  const meta = JSON.parse(readFileSync(join(tilesDir, `${name}.json`), 'utf8'));
  const byMask = new Map<number, { x: number; y: number }>();
  for (const t of meta.tileset_data.tiles) {
    const c = t.corners, up = (k: string) => (c[k] === 'upper' ? 1 : 0);
    byMask.set(up('NW') * 8 + up('NE') * 4 + up('SW') * 2 + up('SE'), { x: t.bounding_box.x, y: t.bounding_box.y });
  }
  return { img, byMask };
}

let sets: Record<string, Tileset> | null = null;
const tilesets = () =>
  (sets ??= {
    water_sand: loadTileset('water_sand'),
    sand_grass: loadTileset('sand_grass'),
    grass_dirt: loadTileset('grass_dirt'),
    grass_desert: loadTileset('grass_desert'),
  });

// Terrain levels at tile corners. 3 is a theme ground, whose kind is kept separately.
const WATER = 0, SAND = 1, GRASS = 2, THEME = 3;

export function renderGround(size: number, landmarks: Placed[]): Buffer {
  const T = (size + MARGIN * 2) * 2; // ground tiles per side
  const V = T + 1;
  const level = new Uint8Array(V * V);
  const kind: Array<string | null> = new Array(V * V).fill(null);
  const m = MARGIN * 2;
  for (let j = 0; j < V; j++)
    for (let i = 0; i < V; i++) {
      const inGrass = i >= m && i <= T - m && j >= m && j <= T - m;
      const inSand = i >= m - 1 && i <= T - m + 1 && j >= m - 1 && j <= T - m + 1;
      level[j * V + i] = inGrass ? GRASS : inSand ? SAND : WATER;
    }
  // Round the beach corners.
  for (const [i, j] of [[m - 1, m - 1], [T - m + 1, m - 1], [m - 1, T - m + 1], [T - m + 1, T - m + 1]]) level[j * V + i] = WATER;

  // Theme ground: the landmark's 2 x 2 plus one tile around, inset so the edge blends into grass.
  const w = windowFor(size);
  for (const l of landmarks) {
    const ground = decorations.theme_ground[l.ref] ?? decorations.theme_ground.default;
    const lx = l.x - w.x0, ly = l.y - w.y0;
    const i0 = Math.max(m + 1, m + 2 * (lx - 1) + 1), i1 = Math.min(T - m - 1, m + 2 * (lx + 3) - 1);
    const j0 = Math.max(m + 1, m + 2 * (ly - 1) + 1), j1 = Math.min(T - m - 1, m + 2 * (ly + 3) - 1);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const idx = j * V + i;
        if (level[idx] !== GRASS) continue;
        // Two different grounds may not touch: a tile can only blend grass with one of them.
        let clash = false;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const k = kind[(j + dj) * V + i + di];
          if (k && k !== ground) clash = true;
        }
        if (clash) continue;
        level[idx] = THEME;
        kind[idx] = ground;
      }
  }

  // Organic edges. Hashes use island-space corners, so the ground stays the same as the island grows.
  const ax = (i: number) => i - m + 2 * w.x0, ay = (j: number) => j - m + 2 * w.y0;
  const near = (i: number, j: number, test: (v: number, k: string | null) => boolean) => {
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = i + di, jj = j + dj;
      if (ii >= 0 && jj >= 0 && ii < V && jj < V && test(level[jj * V + ii], kind[jj * V + ii])) return true;
    }
    return false;
  };
  // Theme ground: bite into or bulge out of the rectangle, never under the landmark itself.
  const underLandmark = (i: number, j: number) =>
    landmarks.some((l) => { const li = m + 2 * (l.x - w.x0), lj = m + 2 * (l.y - w.y0); return i >= li - 1 && i <= li + 5 && j >= lj - 1 && j <= lj + 5; });
  const themeEdits: Array<[number, number, string | null]> = [];
  for (let j = 1; j < V - 1; j++)
    for (let i = 1; i < V - 1; i++) {
      const idx = j * V + i, h = smoothHash(ax(i), ay(j), 11);
      if (level[idx] === THEME && !underLandmark(i, j) && near(i, j, (v) => v === GRASS) && h < 0.38) themeEdits.push([i, j, null]);
      else if (level[idx] === GRASS && h > 0.62) {
        const ks = new Set<string>();
        if (near(i, j, (v) => v < GRASS)) continue;
        near(i, j, (v, k) => { if (k) ks.add(k); return false; });
        if (ks.size === 1) themeEdits.push([i, j, [...ks][0]]);
      }
    }
  for (const [i, j, k] of themeEdits) { level[j * V + i] = k ? THEME : GRASS; kind[j * V + i] = k; }
  // Coast: the grass edge and the beach's outer edge wander by a corner here and there.
  const coast: number[] = [];
  for (let j = 1; j < V - 1; j++)
    for (let i = 1; i < V - 1; i++) {
      const idx = j * V + i, h = smoothHash(ax(i), ay(j), 23);
      if (level[idx] === GRASS && near(i, j, (v) => v === SAND) && !near(i, j, (v) => v === THEME) && h < 0.38) coast.push(idx);
      else if (level[idx] === WATER && near(i, j, (v) => v === SAND) && !near(i, j, (v) => v === GRASS) && h > 0.62) coast.push(idx);
    }
  for (const idx of coast) level[idx] = SAND;
  // No lone teeth: a corner that differs from three or four of its sides takes their ground.
  for (let pass = 0; pass < 2; pass++)
    for (let j = 1; j < V - 1; j++)
      for (let i = 1; i < V - 1; i++) {
        const idx = j * V + i;
        const sides = [idx - 1, idx + 1, idx - V, idx + V];
        for (const n of sides) {
          if (level[n] === level[idx]) continue;
          if (sides.filter((o) => level[o] === level[n] && kind[o] === kind[n]).length >= 3 && !(level[idx] === THEME && underLandmark(i, j))) {
            level[idx] = level[n]; kind[idx] = kind[n];
          }
          break;
        }
      }

  const ts = tilesets();
  const out = new PNG({ width: T * SUB * GROUND_SCALE, height: T * SUB * GROUND_SCALE });
  for (let ty = 0; ty < T; ty++)
    for (let tx = 0; tx < T; tx++) {
      const corners = [ty * V + tx, ty * V + tx + 1, (ty + 1) * V + tx, (ty + 1) * V + tx + 1]; // NW NE SW SE
      const lv = corners.map((c) => level[c]);
      const hi = Math.max(...lv);
      const lo = Math.max(Math.min(...lv), hi - 1);
      const themeKind = corners.map((c) => kind[c]).find((k) => k) ?? 'dirt';
      let set: Tileset, mask: number;
      if (hi === lo) {
        set = hi === WATER || hi === SAND ? ts.water_sand : hi === GRASS ? ts.sand_grass : themeKind === 'desert' ? ts.grass_desert : ts.grass_dirt;
        mask = hi === WATER ? 0 : 15;
      } else {
        set = lo === WATER ? ts.water_sand : lo === SAND ? ts.sand_grass : themeKind === 'desert' ? ts.grass_desert : ts.grass_dirt;
        mask = lv.reduce((acc, v, k) => acc | ((v >= hi ? 1 : 0) << (3 - k)), 0);
      }
      const src = set.byMask.get(mask) ?? set.byMask.get(15)!;
      // Plain tiles are mirrored at random so the one grass, sand or sea tile doesn't show a grid.
      const flip = hi === lo ? Math.floor(cornerHash(ax(tx), ay(ty), 5) * 4) : 0;
      blit(set.img, src.x, src.y, out, tx * SUB, ty * SUB, flip);
      if (hi === lo && hi === GRASS) tuft(out, tx * SUB, ty * SUB, ax(tx), ay(ty), grassTones());
    }
  return PNG.sync.write(out, { deflateLevel: 6 });
}

/** A stable 0..1 number for a ground corner (or tile) and a salt. */
function cornerHash(x: number, y: number, k: number) {
  let h = (x * 374761393 + y * 668265263 + k * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise (cells of 4 corners), so edges wander in runs instead of single teeth. */
function smoothHash(x: number, y: number, k: number) {
  const C = 4, gx = Math.floor(x / C), gy = Math.floor(y / C), fx = (x - gx * C) / C, fy = (y - gy * C) / C;
  const a = cornerHash(gx, gy, k), b = cornerHash(gx + 1, gy, k), c = cornerHash(gx, gy + 1, k), d = cornerHash(gx + 1, gy + 1, k);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

/** flip: bit 1 mirrors left-right, bit 2 top-bottom. */
function blit(src: Png, sx: number, sy: number, dst: Png, dx: number, dy: number, flip = 0) {
  const S = GROUND_SCALE;
  for (let y = 0; y < SUB * S; y++)
    for (let x = 0; x < SUB * S; x++) {
      const u = Math.floor(x / S), v = Math.floor(y / S);
      const s = ((sy + (flip & 2 ? SUB - 1 - v : v)) * src.width + sx + (flip & 1 ? SUB - 1 - u : u)) * 4;
      const d = ((dy * S + y) * dst.width + dx * S + x) * 4;
      src.data.copy(dst.data, d, s, s + 4);
    }
}

// Grass tufts and flowers: tiny hand-pixelled stamps (d = dark grass, l = light grass, f = flower, c = flower centre).
const TUFTS = [
  ['l.l', 'dld', '.d.'],
  ['.l.', 'ldl', '.d.'],
  ['l..l', 'dlld', '.dd.'],
  ['.f.', 'fcf', '.d.'],
];
const FLOWERS = [[0xf4, 0xeb, 0xe1], [0xf7, 0xb3, 0x8a], [0xf6, 0xd6, 0x7a]];
let tones: { dark: number[]; light: number[] } | null = null;
/** The plain grass tile's darkest and lightest common colours. */
function grassTones() {
  if (tones) return tones;
  const set = tilesets().sand_grass, src = set.byMask.get(15)!;
  const count = new Map<string, number>();
  for (let y = 0; y < SUB; y++) for (let x = 0; x < SUB; x++) {
    const i = ((src.y + y) * set.img.width + src.x + x) * 4;
    const key = [0, 1, 2].map((c) => set.img.data[i + c]).join(',');
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  const common = [...count].filter(([, n]) => n >= 6).map(([k]) => k.split(',').map(Number));
  const lum = (c: number[]) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
  common.sort((a, b) => lum(a) - lum(b));
  return (tones = { dark: common[0], light: common[common.length - 1] });
}
/** Maybe stamps a tuft (or, rarely, a flower) somewhere in a plain grass tile. */
function tuft(dst: Png, dx: number, dy: number, hx: number, hy: number, t: { dark: number[]; light: number[] }) {
  const r = cornerHash(hx, hy, 31);
  if (r > 0.35) return;
  const stamp = TUFTS[r < 0.04 ? 3 : Math.floor(cornerHash(hx, hy, 37) * 3)];
  const flower = FLOWERS[Math.floor(cornerHash(hx, hy, 41) * FLOWERS.length)];
  const ox = 2 + Math.floor(cornerHash(hx, hy, 43) * (SUB - 4 - stamp[0].length)), oy = 2 + Math.floor(cornerHash(hx, hy, 47) * (SUB - 5));
  const S = GROUND_SCALE;
  stamp.forEach((row, y) => [...row].forEach((ch, x) => {
    const c = ch === 'd' ? t.dark : ch === 'l' ? t.light : ch === 'f' ? flower : ch === 'c' ? [0xe8, 0xb0, 0x4a] : null;
    if (!c) return;
    for (let yy = 0; yy < S; yy++) for (let xx = 0; xx < S; xx++) {
      const d = (((dy + oy + y) * S + yy) * dst.width + (dx + ox + x) * S + xx) * 4;
      dst.data[d] = c[0]; dst.data[d + 1] = c[1]; dst.data[d + 2] = c[2];
    }
  }));
}

// ---------------------------------------------------------------------------------------------
// Whole-island snapshot: ground plus every placed object, for visits and shared links.

const objectsDir = process.env.OBJECTS_DIR ?? join(import.meta.dirname, '../../../../art/source/objects');
const objectCache = new Map<string, Png | null>();
function objectImage(name: string): Png | null {
  if (!objectCache.has(name)) {
    try {
      objectCache.set(name, PNG.sync.read(readFileSync(join(objectsDir, `${name}.png`))));
    } catch {
      objectCache.set(name, null);
    }
  }
  return objectCache.get(name)!;
}
export const objectArtName = (o: Pick<Placed, 'kind' | 'ref' | 'level'>) =>
  o.kind === 'landmark' ? `landmark_${o.ref}${o.level && o.level > 1 ? `_${Math.min(3, o.level)}` : ''}` : o.ref;

/**
 * Adds a contact shadow: a flat, hard-edged ellipse of dark ink under the object's feet, on the
 * transparent pixels only (same rule in tools/build-sprites.mjs and apps/api/src/island/ground.ts).
 */
function withShadow(src: Png): Png {
  const img = new PNG({ width: src.width, height: src.height });
  src.data.copy(img.data);
  const W = src.width, H = src.height, op = (x: number, y: number) => src.data[(y * W + x) * 4 + 3] > 16;
  let maxY = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (op(x, y)) maxY = y;
  if (maxY < 0) return img;
  let x0 = W, x1 = -1;
  for (let y = Math.max(0, maxY - 2); y <= maxY; y++) for (let x = 0; x < W; x++) if (op(x, y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  const cx = (x0 + x1) / 2, rx = (x1 - x0) / 2 + 1.5, ry = Math.min(3, Math.max(1.5, rx * 0.3));
  for (let y = Math.max(0, Math.floor(maxY - ry)); y <= Math.min(H - 1, Math.ceil(maxY + ry)); y++)
    for (let x = Math.max(0, Math.floor(cx - rx)); x <= Math.min(W - 1, Math.ceil(cx + rx)); x++) {
      if (op(x, y) || ((x - cx) / rx) ** 2 + ((y - maxY) / ry) ** 2 > 1) continue;
      const i = (y * W + x) * 4;
      img.data[i] = 0x1f; img.data[i + 1] = 0x17; img.data[i + 2] = 0x24; img.data[i + 3] = 72;
    }
  return img;
}

export function renderIsland(size: number, objects: Placed[]): Buffer {
  const ground = PNG.sync.read(renderGround(size, objects.filter((o) => o.kind === 'landmark')));
  const w = windowFor(size), S = GROUND_SCALE;
  // Back to front, so things lower on the screen overlap the ones behind them.
  for (const o of [...objects].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const raw = objectImage(objectArtName(o));
    if (!raw) continue;
    const img = withShadow(raw);
    const f = o.kind === 'landmark' || img.width > TILE_PX ? 2 : 1;
    const left = (o.x - w.x0 + MARGIN) * TILE_PX + (f * TILE_PX - img.width) / 2;
    const top = (o.y - w.y0 + MARGIN + f) * TILE_PX - img.height;
    for (let y = 0; y < img.height * S; y++)
      for (let x = 0; x < img.width * S; x++) {
        const s = (Math.floor(y / S) * img.width + Math.floor(x / S)) * 4;
        const a = img.data[s + 3];
        if (a < 16) continue;
        const dx = Math.round(left * S) + x, dy = Math.round(top * S) + y;
        if (dx < 0 || dy < 0 || dx >= ground.width || dy >= ground.height) continue;
        const d = (dy * ground.width + dx) * 4;
        for (let c = 0; c < 3; c++) ground.data[d + c] = Math.round((img.data[s + c] * a + ground.data[d + c] * (255 - a)) / 255);
      }
  }
  return PNG.sync.write(ground, { deflateLevel: 6 });
}
