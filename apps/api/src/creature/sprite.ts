// Draws one creature's idle sprite sheet from its genes: body, tail, pattern, ears or horns and eyes,
// recoloured to its palette and scaled up for phones. Parts come from art/parts (tools/build-parts.mjs),
// patterns are drawn here. Pure and deterministic, so results are cached by genes.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pngjs from 'pngjs';

const { PNG } = pngjs;
type Png = InstanceType<typeof PNG>;

const artDir = process.env.ART_DIR ?? join(import.meta.dirname, '../../../../art');
const dataDir = process.env.DATA_DIR ?? join(import.meta.dirname, '../../../../data');
const loadPng = (p: string) => PNG.sync.read(readFileSync(p));

export type Stage = 'hatchling' | 'juvenile' | 'adult';
export type Body = 'upright' | 'fourlegged';
export type Mood = 'normal' | 'happy' | 'asleep';

/** Cell size, idle frames per body, and output scale (matches the app's static sheets). */
export const STAGES: Record<Stage, { cell: number; scale: number; frames: Record<Body, number> }> = {
  hatchling: { cell: 64, scale: 3, frames: { upright: 4, fourlegged: 8 } },
  juvenile: { cell: 80, scale: 3, frames: { upright: 4, fourlegged: 8 } },
  adult: { cell: 128, scale: 2, frames: { upright: 4, fourlegged: 8 } },
};
// The HD idle rows (tools/hd-sheets.mjs): one row of frames per stage and body.
const IDLE: Record<Stage, Record<Body, [file: string, y: number]>> = {
  hatchling: { upright: ['hd/hatchling_upright_idle.png', 0], fourlegged: ['hd/hatchling_fourlegged_idle.png', 0] },
  juvenile: { upright: ['hd/juvenile_upright_idle.png', 0], fourlegged: ['hd/juvenile_fourlegged_idle.png', 0] },
  adult: { upright: ['hd/adult_upright_idle.png', 0], fourlegged: ['hd/adult_fourlegged_idle.png', 0] },
};

// ---------------------------------------------------------------------------------------------
// Colours

type RGB = [number, number, number];
const hex = (r: number, g: number, b: number) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
const rgb = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;

interface Palette { id: string; hue: number; sat?: number; light?: number; hue_dark?: number }
const palettes = JSON.parse(readFileSync(join(dataDir, 'palettes.json'), 'utf8')) as {
  master_palette: string; master_hue: number; master_skin_ramp: string[]; palettes: Palette[];
};
const SKIN = new Set(palettes.master_skin_ramp.map((h) => h.toUpperCase()));
/** Base and light skin tones: where patterns may show (the shading tones stay shading). */
const PATTERN_ON = new Set(['#7FD2BD', '#83D8B7', '#83ECC7', '#A7EECA', '#82F3C2', '#C2F5E3', '#68BD98', '#8AD5A8', '#B0E8BE', '#D6F6DA', '#F0FCEB']);
/** Pattern tones on the master ramp; the palette swap then moves them with the body. */
const DARKER: Record<string, string> = {
  '#7FD2BD': '#68AFAC', '#83D8B7': '#71C3B9', '#83ECC7': '#71C3B9', '#A7EECA': '#85BDCB', '#82F3C2': '#71C3B9', '#C2F5E3': '#97D6D2',
  // HD ramp (tools/hd-body.mjs): two steps darker.
  '#68BD98': '#37877D', '#8AD5A8': '#4BA28A', '#B0E8BE': '#68BD98', '#D6F6DA': '#8AD5A8', '#F0FCEB': '#B0E8BE',
};
const LIGHTER = '#C2F5E3';
const BLUSH = '#CDA99E';

function rgbToHsl(r: number, g: number, b: number): RGB {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToRgb(h: number, s: number, l: number): RGB {
  h = (((h % 360) + 360) % 360) / 360;
  if (s === 0) return [l, l, l].map((v) => Math.round(v * 255)) as RGB;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t: number) => {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255)) as RGB;
}
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Same swap as tools/build-sprites.mjs, so composited and static sheets match. */
export function swap([r, g, b]: RGB, pal: Palette): RGB {
  if (pal.id === palettes.master_palette) return [r, g, b];
  const [h, s, l] = rgbToHsl(r, g, b);
  const offset = h - palettes.master_hue;
  const bend = pal.hue_dark === undefined ? 0 : ((pal.hue - pal.hue_dark + 540) % 360) - 180;
  const hue = pal.hue_dark === undefined ? pal.hue : pal.hue_dark + bend * l;
  return hslToRgb(hue + offset * 0.6, clamp01(s * (pal.sat ?? 1)), clamp01(l + (pal.light ?? 0)));
}

// ---------------------------------------------------------------------------------------------
// Patterns, drawn in the body's own space (relative to its frame-0 silhouette).

type Tone = 'dark' | 'light' | 'blush' | null;
interface Box { x0: number; y0: number; x1: number; y1: number }
const hash = (x: number, y: number, k: number) => {
  let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Which tone a pattern puts at (x, y), given the body's box and its head/belly split. */
export function patternTone(name: string, x: number, y: number, b: Box, cell: number): Tone {
  const w = b.x1 - b.x0 + 1, h = b.y1 - b.y0 + 1;
  const u = (x - b.x0) / w, v = (y - b.y0) / h; // 0..1 inside the body box
  const px = Math.max(1, Math.round(cell / 32)); // pattern pixel size grows with the stage
  const gx = Math.floor((x - b.x0) / px), gy = Math.floor((y - b.y0) / px);
  switch (name) {
    case 'spots': {
      // round spots on a loose grid, offset every other row
      const s = 6, cx = (gx + (Math.floor(gy / s) % 2) * 3) % s, cy = gy % s;
      return (cx - 2.5) ** 2 + (cy - 2.5) ** 2 <= 2.2 && hash(Math.floor((gx + 3) / s), Math.floor(gy / s), 1) > 0.25 ? 'dark' : null;
    }
    case 'stripes':
      return v > 0.08 && gy % 4 === 0 ? 'dark' : null;
    case 'belly':
      return ((u - 0.5) / 0.28) ** 2 + ((v - 0.72) / 0.22) ** 2 <= 1 ? 'light' : null;
    case 'socks':
      return v > 0.86 ? 'dark' : null;
    case 'gradient':
      return v > 0.55 && (v > 0.72 || (gx + gy) % 2 === 0) ? 'dark' : null;
    case 'patches': {
      const blobs = [[0.25, 0.25, 0.16], [0.72, 0.5, 0.18], [0.35, 0.78, 0.14]];
      return blobs.some(([bx, by, r]) => ((u - bx) / r) ** 2 + ((v - by) / (r * 0.9)) ** 2 <= 1) ? 'dark' : null;
    }
    case 'freckles':
      return v > 0.3 && v < 0.5 && (u < 0.32 || u > 0.68) && hash(gx, gy, 7) > 0.8 ? 'blush' : null;
    case 'mask':
      return v > 0.22 && v < 0.42 ? 'dark' : null;
    case 'tiger': {
      // thick wavy bands from the sides
      const band = (gy + Math.round(Math.sin(gx * 0.9) * 1.2)) % 5;
      return (u < 0.38 || u > 0.62) && v > 0.08 && band < 2 ? 'dark' : null;
    }
    case 'stars': {
      const s = 7, cx = gx % s, cy = (gy + (Math.floor(gx / s) % 2) * 3) % s;
      const plus = (cx === 3 && cy >= 2 && cy <= 4) || (cy === 3 && cx >= 2 && cx <= 4);
      return plus && hash(Math.floor(gx / s), Math.floor(gy / s), 3) > 0.35 ? 'light' : null;
    }
    case 'pixelgrid':
      return (Math.floor(gx / 2) + Math.floor(gy / 2)) % 2 === 0 && hash(Math.floor(gx / 2), Math.floor(gy / 2), 5) > 0.55 ? 'dark' : null;
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Assets

const parts = JSON.parse(readFileSync(join(artDir, 'parts/index.json'), 'utf8')) as {
  eyes: Record<Stage, Record<Body, { L: number[]; R: number[] }>>;
  parts: Record<Stage, Record<Body, string[]>>;
  /** Spots where the body's own eyes sit, wiped to skin in every frame before an eye layer is drawn. */
  eyeErase?: { colours: string[]; skin: string; boxes: Partial<Record<Stage, Record<Body, number[][]>>> };
};
const ERASE_COLOURS = new Set(parts.eyeErase?.colours ?? []);
const sheetCache = new Map<string, Png>();
const sheet = (file: string) => {
  let s = sheetCache.get(file);
  if (!s) sheetCache.set(file, (s = loadPng(join(artDir, 'source', file))));
  return s;
};
const partCache = new Map<string, Png | null>();
function part(stage: Stage, body: Body, name: string): Png | null {
  const key = `${stage}/${body}/${name}`;
  if (!partCache.has(key)) {
    const p = join(artDir, 'parts', stage, body, `${name}.png`);
    partCache.set(key, parts.parts[stage]?.[body]?.includes(name) && existsSync(p) ? loadPng(p) : null);
  }
  return partCache.get(key)!;
}
export const hasPart = (stage: Stage, body: Body, name: string) => !!part(stage, body, name);

function frame(stage: Stage, body: Body, i: number): Png {
  const { cell } = STAGES[stage];
  const [file, y] = IDLE[stage][body];
  const s = sheet(file), out = new PNG({ width: cell, height: cell });
  for (let yy = 0; yy < cell; yy++) s.data.copy(out.data, yy * cell * 4, ((y + yy) * s.width + i * cell) * 4, ((y + yy) * s.width + (i + 1) * cell) * 4);
  return out;
}
function silhouette(img: Png): Box & { top: number } {
  let x0 = img.width, y0 = img.height, x1 = -1, y1 = -1;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (img.data[(y * img.width + x) * 4 + 3]) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1, top: y0 };
}

// ---------------------------------------------------------------------------------------------
// Compositing

export interface SpriteGenes { body: string; palette: string; pattern?: string; eyes?: string; ears_horns?: string; tail?: string }

const over = (dst: Png, src: Png, dx: number, dy: number) => {
  for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) {
    const s = (y * src.width + x) * 4;
    if (!src.data[s + 3]) continue;
    const tx = x + dx, ty = y + dy;
    if (tx < 0 || ty < 0 || tx >= dst.width || ty >= dst.height) continue;
    src.data.copy(dst.data, (ty * dst.width + tx) * 4, s, s + 4);
  }
};
const under = (dst: Png, src: Png, dx: number, dy: number) => {
  for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) {
    const s = (y * src.width + x) * 4, tx = x + dx, ty = y + dy;
    if (!src.data[s + 3] || tx < 0 || ty < 0 || tx >= dst.width || ty >= dst.height) continue;
    const d = (ty * dst.width + tx) * 4;
    if (!dst.data[d + 3]) src.data.copy(dst.data, d, s, s + 4);
  }
};

/** Name of the eyes layer for a gene and mood, or null to keep the body's own (round) eyes. */
function eyesLayer(stage: Stage, body: Body, eyes: string | undefined, mood: Mood): string | null {
  if (mood !== 'normal' && hasPart(stage, body, `eyes_${mood}`)) return `eyes_${mood}`;
  if (eyes && eyes !== 'round' && hasPart(stage, body, `eyes_${eyes}`)) return `eyes_${eyes}`;
  return null;
}

interface Ctx {
  stage: Stage; body: Body; cell: number; baseBox: Box & { top: number };
  tail: Png | null; ears: Png | null; eyes: Png | null; pattern: string | null;
  inEyes(x: number, y: number): boolean;
}
function context(genes: SpriteGenes, stage: Stage, mood: Mood): Ctx {
  const body: Body = genes.body === 'fourlegged' ? 'fourlegged' : 'upright';
  const { cell } = STAGES[stage];
  const baseBox = silhouette(frame(stage, body, 0));
  const tail = genes.tail && genes.tail !== 'none' && genes.tail !== 'nub' ? part(stage, body, `tail_${genes.tail}`) : null;
  const ears = genes.ears_horns && genes.ears_horns !== 'none' ? part(stage, body, `ears_${genes.ears_horns}`) : null;
  const eyeName = eyesLayer(stage, body, genes.eyes, mood);
  const eyes = eyeName ? part(stage, body, eyeName) : null;
  const eyeBoxes = parts.eyes[stage][body];
  const inEyes = (x: number, y: number) => [eyeBoxes.L, eyeBoxes.R].some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
  const pattern = genes.pattern && genes.pattern !== 'none' ? genes.pattern : null;
  return { stage, body, cell, baseBox, tail, ears, eyes, pattern, inEyes };
}

/**
 * One idle frame with every part, in the master's colours and at art size. `tail: false` leaves the
 * tail out (the animator draws it as its own layer, see ./anim.ts).
 */
function composeFrame(ctx: Ctx, f: number, { tail = true } = {}): Png {
  const { stage, body, cell, baseBox, pattern, eyes, ears, inEyes } = ctx;
  const fr = frame(stage, body, f);
  const dy = silhouette(fr).top - baseBox.top; // parts follow the body's bob
  const c = new PNG({ width: cell, height: cell });
  over(c, fr, 0, 0);
  if (tail && ctx.tail) under(c, ctx.tail, 0, dy); // tails sit behind the body
  if (pattern) {
    for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) {
      const i = (y * cell + x) * 4;
      if (!c.data[i + 3] || inEyes(x, y - dy)) continue;
      const h = hex(c.data[i], c.data[i + 1], c.data[i + 2]);
      if (!PATTERN_ON.has(h)) continue;
      const tone = patternTone(pattern, x, y - dy, baseBox, cell);
      const to = tone === 'dark' ? DARKER[h] : tone === 'light' ? (['#68BD98', '#8AD5A8', '#B0E8BE', '#D6F6DA', '#F0FCEB'].includes(h) ? '#F0FCEB' : LIGHTER) : tone === 'blush' ? BLUSH : null;
      if (to) [c.data[i], c.data[i + 1], c.data[i + 2]] = rgb(to);
    }
  }
  if (eyes) {
    // The body's eyes move a pixel between frames; wipe them so none of the round eyes peek out.
    for (const [x0, y0, x1, y1] of parts.eyeErase?.boxes[stage]?.[body] ?? []) {
      for (let y = y0 + dy; y <= y1 + dy; y++) for (let x = x0; x <= x1; x++) {
        if (x < 0 || y < 0 || x >= cell || y >= cell) continue;
        const i = (y * cell + x) * 4;
        if (c.data[i + 3] && ERASE_COLOURS.has(hex(c.data[i], c.data[i + 1], c.data[i + 2]))) [c.data[i], c.data[i + 1], c.data[i + 2]] = rgb(parts.eyeErase!.skin);
      }
    }
    over(c, eyes, 0, dy);
  }
  if (ears) over(c, ears, 0, dy);
  return c;
}

/** Frames side by side, the skin ramp recoloured to the palette, scaled up with nearest neighbour. */
function finishRow(frames: Png[], palette: string, scale: number): Buffer {
  return PNG.sync.write(finishRowPng(frames, palette, scale), { deflateLevel: 6 });
}
function finishRowPng(frames: Png[], palette: string, scale: number): Png {
  const pal = palettes.palettes.find((p) => p.id === palette) ?? palettes.palettes[0];
  const cw = frames[0].width, ch = frames[0].height;
  const out = new PNG({ width: frames.length * cw * scale, height: ch * scale });
  frames.forEach((c, f) => {
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const i = (y * cw + x) * 4;
      if (!c.data[i + 3]) continue;
      let px: RGB = [c.data[i], c.data[i + 1], c.data[i + 2]];
      if (SKIN.has(hex(...px))) px = swap(px, pal);
      for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) {
        const o = ((y * scale + sy) * out.width + (f * cw + x) * scale + sx) * 4;
        out.data[o] = px[0]; out.data[o + 1] = px[1]; out.data[o + 2] = px[2]; out.data[o + 3] = 255;
      }
    }
  });
  return out;
}

/** The creature's idle row: one frame per column, cell x scale pixels each. */
export function renderSprite(genes: SpriteGenes, stage: Stage, mood: Mood = 'normal'): Buffer {
  const ctx = context(genes, stage, mood);
  const n = STAGES[stage].frames[ctx.body];
  return finishRow(Array.from({ length: n }, (_, f) => composeFrame(ctx, f)), genes.palette, STAGES[stage].scale);
}

/** What the animator needs: the bare body, the creature without its tail, and the tail alone. */
export function animLayers(genes: SpriteGenes, stage: Stage, mood: Mood) {
  const ctx = context(genes, stage, mood);
  const body = frame(stage, ctx.body, 0);
  const tail = ctx.tail ? (() => { const t = new PNG({ width: ctx.cell, height: ctx.cell }); over(t, ctx.tail!, 0, 0); return t; })() : null;
  return { body, main: composeFrame(ctx, 0, { tail: false }), tail, bodyKind: ctx.body, cell: ctx.cell };
}
export { finishRow, finishRowPng, type Png };

const cache = new Map<string, Buffer>();
/** renderSprite with a small in-memory cache (genes never change, so entries never go stale). */
export function spritePng(genes: SpriteGenes, stage: Stage, mood: Mood = 'normal'): Buffer {
  const key = JSON.stringify([genes.body, genes.palette, genes.pattern, genes.eyes, genes.ears_horns, genes.tail, stage, mood]);
  let png = cache.get(key);
  if (!png) {
    png = renderSprite(genes, stage, mood);
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
    cache.set(key, png);
  }
  return png;
}
