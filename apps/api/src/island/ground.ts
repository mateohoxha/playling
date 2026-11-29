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
      blit(set.img, src.x, src.y, out, tx * SUB, ty * SUB);
    }
  return PNG.sync.write(out, { deflateLevel: 6 });
}

function blit(src: Png, sx: number, sy: number, dst: Png, dx: number, dy: number) {
  const S = GROUND_SCALE;
  for (let y = 0; y < SUB * S; y++)
    for (let x = 0; x < SUB * S; x++) {
      const s = ((sy + Math.floor(y / S)) * src.width + sx + Math.floor(x / S)) * 4;
      const d = ((dy * S + y) * dst.width + dx * S + x) * 4;
      src.data.copy(dst.data, d, s, s + 4);
    }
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

export function renderIsland(size: number, objects: Placed[]): Buffer {
  const ground = PNG.sync.read(renderGround(size, objects.filter((o) => o.kind === 'landmark')));
  const w = windowFor(size), S = GROUND_SCALE;
  // Back to front, so things lower on the screen overlap the ones behind them.
  for (const o of [...objects].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const img = objectImage(objectArtName(o));
    if (!img) continue;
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
