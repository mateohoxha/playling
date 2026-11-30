// Animated rows for the island: walk, hop (happy) and sleep, for every stage and body.
//
// The creature is first drawn whole with all its parts (./sprite.ts), then moved like a puppet: its legs
// (found on the bare body, where the silhouette splits into separate feet) step on their own, the rest of
// the body sways and bobs over them, and the tail wags as its own layer. Working on the finished
// creature keeps every palette, pattern, eye, ear and tail lined up in every frame, which hand-drawn
// frames per body could not (there are thousands of gene combinations).
//
// Frames sit on a cell a quarter bigger than the idle cell (hatchling 80, juvenile 100, adult 160) with
// the creature bottom-centred, so a hop has room above the head.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pngjs from 'pngjs';
import { animLayers, finishRowPng, STAGES, type Mood, type Png, type SpriteGenes, type Stage } from './sprite.js';

const { PNG } = pngjs;
export type Anim = 'walk' | 'hop' | 'sleep';
export const ANIMS: Anim[] = ['walk', 'hop', 'sleep'];
export const ANIM_FRAMES = 8;
/** The animated cell for a stage, in art pixels. */
export const animCell = (stage: Stage) => Math.round(STAGES[stage].cell * 1.25);
/** The face each animation wears. */
const FACE: Record<Anim, Mood> = { walk: 'normal', hop: 'happy', sleep: 'asleep' };
/** One step of movement in art pixels: the Adult is drawn at x2, the others at x3, so it moves 2. */
const unit = (stage: Stage) => (stage === 'adult' ? 2 : 1);

const alpha = (img: Png, x: number, y: number) => x >= 0 && y >= 0 && x < img.width && y < img.height && img.data[(y * img.width + x) * 4 + 3] > 0;

function bounds(img: Png) {
  let x0 = img.width, y0 = img.height, x1 = -1, y1 = -1;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (alpha(img, x, y)) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1 };
}

const runs = (img: Png, y: number) => {
  let n = 0, inside = false;
  for (let x = 0; x < img.width; x++) {
    const a = alpha(img, x, y);
    if (a && !inside) n++;
    inside = a;
  }
  return n;
};

/**
 * The legs of a bare body: a label per pixel (-1 = not a leg) and how many leg groups there are.
 * Feet are the bottom rows where the silhouette is split into separate pieces; each piece is a leg.
 * Groups alternate left to right, so legs 0 and 2 step together, then 1 and 3.
 */
export function findLegs(body: Png) {
  const b = bounds(body), h = b.y1 - b.y0 + 1;
  let top = b.y1 + 1;
  while (top - 1 > b.y1 - h * 0.25 && runs(body, top - 1) >= 2) top--;
  if (b.y1 - top + 1 < 3) top = Math.round(b.y1 - h * 0.12); // feet that touch: a fixed band, split down the middle
  const W = body.width, label = new Int32Array(W * body.height).fill(-1);
  const pieces: { id: number; x: number; n: number }[] = [];
  for (let y = top; y <= b.y1; y++) for (let x = 0; x < W; x++) {
    if (!alpha(body, x, y) || label[y * W + x] >= 0) continue;
    const id = pieces.length, q = [[x, y]];
    let sx = 0, n = 0;
    label[y * W + x] = id;
    for (let k = 0; k < q.length; k++) {
      const [cx, cy] = q[k];
      sx += cx; n++;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (ny < top || ny > b.y1 || !alpha(body, nx, ny) || label[ny * W + nx] >= 0) continue;
        label[ny * W + nx] = id;
        q.push([nx, ny]);
      }
    }
    pieces.push({ id, x: sx / n, n });
  }
  const legs = pieces.filter((p) => p.n >= 4).sort((a, z) => a.x - z.x);
  const group = new Map<number, number>();
  const mid = (b.x0 + b.x1) / 2;
  if (legs.length >= 2) legs.forEach((p, i) => group.set(p.id, i % 2));
  for (let i = 0; i < label.length; i++) {
    if (label[i] < 0) continue;
    // One merged piece: left half is one leg, right half the other.
    label[i] = legs.length >= 2 ? (group.get(label[i]) ?? -1) : (i % W) < mid ? 0 : 1;
  }
  return { label, top, bottom: b.y1 };
}

/** Copies the pixels of `src` that `keep` allows onto `dst`, moved by (dx, dy). Later draws cover earlier. */
function blit(dst: Png, src: Png, dx: number, dy: number, keep: (i: number) => boolean = () => true) {
  for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) {
    const s = (y * src.width + x) * 4;
    if (!src.data[s + 3] || !keep(y * src.width + x)) continue;
    const tx = x + dx, ty = y + dy;
    if (tx < 0 || ty < 0 || tx >= dst.width || ty >= dst.height) continue;
    src.data.copy(dst.data, (ty * dst.width + tx) * 4, s, s + 4);
  }
}

/** `src` scaled by (sx, sy) about its bottom centre (nearest neighbour), drawn at (dx, dy). */
function blitScaled(dst: Png, src: Png, sx: number, sy: number, dx: number, dy: number) {
  const b = bounds(src), cx = (b.x0 + b.x1 + 1) / 2, by = b.y1 + 1;
  for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) {
    const ux = Math.floor(cx + (x + 0.5 - cx) / sx), uy = Math.floor(by + (y + 0.5 - by) / sy);
    if (!alpha(src, ux, uy)) continue;
    const tx = x + dx, ty = y + dy;
    if (tx < 0 || ty < 0 || tx >= dst.width || ty >= dst.height) continue;
    src.data.copy(dst.data, (ty * dst.width + tx) * 4, (uy * src.width + ux) * 4, (uy * src.width + ux) * 4 + 4);
  }
}

/** Where the upper body went in a frame: moved by (dx, dy) and scaled by (sx, sy) about its bottom centre. */
interface Move { dx: number; dy: number; sx: number; sy: number }

/** Every frame of one animation, in the master colours at art size (before the palette and scaling). */
export function animFrames(genes: SpriteGenes, stage: Stage, anim: Anim): Png[] {
  return animRig(genes, stage, anim).frames;
}

function animRig(genes: SpriteGenes, stage: Stage, anim: Anim) {
  const { body, main, tail, cell } = animLayers(genes, stage, FACE[anim]);
  const C = animCell(stage), ox = Math.floor((C - cell) / 2), oy = C - cell, u = unit(stage);
  const frames: Png[] = [], moves: Move[] = [];
  const whole = new PNG({ width: cell, height: cell });
  if (tail) blit(whole, tail, 0, 0);
  blit(whole, main, 0, 0);

  if (anim === 'walk') {
    const { label } = findLegs(body);
    const isLeg = (i: number) => label[i] >= 0 && body.data[i * 4 + 3] > 0;
    for (let f = 0; f < ANIM_FRAMES; f++) {
      const p = (f / ANIM_FRAMES) * Math.PI * 2, s = Math.sin(p);
      const out = new PNG({ width: C, height: C });
      // The body dips on each footfall and sways towards the planted foot; it never rises off its legs.
      const bob = Math.abs(Math.cos(p)) > 0.7 ? u : 0;
      const sway = Math.round(-s * u);
      const step = stage === 'adult' ? 4 : 3;
      const lift = [Math.round(Math.max(0, s) * step), Math.round(Math.max(0, -s) * step)];
      if (tail) blit(out, tail, ox + sway + Math.round(Math.sin(p * 2) * u), oy + bob);
      for (const g of [0, 1]) blit(out, main, ox, oy - lift[g], (i) => isLeg(i) && label[i] === g);
      blit(out, main, ox + sway, oy + bob, (i) => !isLeg(i));
      frames.push(out);
      moves.push({ dx: sway, dy: bob, sx: 1, sy: 1 });
    }
  } else if (anim === 'hop') {
    // Crouch, spring up, hang, come down, squash on landing, settle. Heights are shares of the headroom.
    const room = Math.max(0, bounds(whole).y0 + oy - 1);
    const keys: Array<[sx: number, sy: number, up: number]> = [
      [1.08, 0.9, 0], [0.94, 1.08, 0.35], [1, 1, 0.85], [1, 1, 1], [1, 1, 0.8], [0.96, 1.05, 0.3], [1.1, 0.88, 0], [1.02, 0.97, 0],
    ];
    for (const [sx, sy, up] of keys) {
      const out = new PNG({ width: C, height: C });
      blitScaled(out, whole, sx, sy, ox, oy - Math.round(up * room));
      frames.push(out);
      moves.push({ dx: 0, dy: -Math.round(up * room), sx, sy });
    }
  } else {
    // Asleep: slow deep breaths, the head and shoulders sinking over planted feet.
    const b = bounds(body), waist = Math.round(b.y0 + (b.y1 - b.y0) * 0.72);
    for (const d of [0, 0, 1, 1, 2, 2, 1, 1].map((v) => v * u)) {
      const out = new PNG({ width: C, height: C });
      if (tail) blit(out, tail, ox, oy);
      blit(out, main, ox, oy, (i) => Math.floor(i / cell) > waist);
      blit(out, main, ox, oy + d, (i) => Math.floor(i / cell) <= waist);
      frames.push(out);
      moves.push({ dx: 0, dy: d, sx: 1, sy: 1 });
    }
  }
  const wb = bounds(whole);
  return { frames, moves, ox, oy, cx: (wb.x0 + wb.x1 + 1) / 2, by: wb.y1 + 1, bodyKind: genes.body === 'fourlegged' ? 'fourlegged' as const : 'upright' as const };
}

// ---------------------------------------------------------------------------------------------
// Worn items ride on the upper body, drawn at screen resolution like the app does (apps/mobile
// src/ui/Creature.tsx): 64 px HD art shown at ITEM_PX creature pixels, placed at the stage's anchors.

const artDir = process.env.ART_DIR ?? join(import.meta.dirname, '../../../../art');
const ANCHORS = (JSON.parse(readFileSync(join(artDir, 'source/hd/index.json'), 'utf8')) as {
  anchors: Record<Stage, Record<'upright' | 'fourlegged', Record<Slot, [number, number]>>>;
}).anchors;
type Slot = 'hat' | 'held' | 'back';
export type Equipped = Partial<Record<Slot, string>>;
const ITEM_PX: Record<Stage, number> = { hatchling: 30, juvenile: 33, adult: 48 };
const GOLD = ['#4A2C0E', '#7A4F17', '#9C6A1E', '#C98F2E', '#E8B04A', '#F6D67A', '#FFF3C4'].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));

/** Same gold ramp as tools/build-sprites.mjs: by lightness, outline kept. */
function gild(src: Png): Png {
  const img = new PNG({ width: src.width, height: src.height });
  src.data.copy(img.data);
  const lum = (i: number) => (0.299 * src.data[i] + 0.587 * src.data[i + 1] + 0.114 * src.data[i + 2]) / 255;
  let lo = 1, hi = 0;
  for (let i = 0; i < src.data.length; i += 4) if (src.data[i + 3] && lum(i) > 0.16) { lo = Math.min(lo, lum(i)); hi = Math.max(hi, lum(i)); }
  for (let i = 0; i < src.data.length; i += 4) {
    if (!src.data[i + 3] || lum(i) <= 0.16) continue;
    const t = hi > lo ? (lum(i) - lo) / (hi - lo) : 0.5;
    const c = GOLD[Math.min(GOLD.length - 1, 1 + Math.floor(t * (GOLD.length - 1)))];
    img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2];
  }
  return img;
}
const itemCache = new Map<string, Png | null>();
function itemArt(id: string): Png | null {
  if (!itemCache.has(id)) {
    const base = id.replace(/_gilded$/, '');
    const file = [join(artDir, 'source/items-hd', `${base}.png`), join(artDir, 'source/objects/items', `${base}.png`)].find(existsSync);
    const img = file ? PNG.sync.read(readFileSync(file)) : null;
    itemCache.set(id, img && id.endsWith('_gilded') ? gild(img) : img);
  }
  return itemCache.get(id)!;
}

/** Draws `src` resized to size x size (nearest) at (x, y). `under`: only where nothing is drawn yet. */
function stamp(dst: Png, src: Png, x: number, y: number, size: number, under: boolean) {
  for (let ty = 0; ty < size; ty++) for (let tx = 0; tx < size; tx++) {
    const sx = Math.floor((tx * src.width) / size), sy = Math.floor((ty * src.height) / size);
    const s = (sy * src.width + sx) * 4;
    if (!src.data[s + 3]) continue;
    const X = x + tx, Y = y + ty;
    if (X < 0 || Y < 0 || X >= dst.width || Y >= dst.height) continue;
    const d = (Y * dst.width + X) * 4;
    if (under && dst.data[d + 3]) continue;
    src.data.copy(dst.data, d, s, s + 4);
  }
}

/** One animation as a row of frames, in the creature's palette and scaled like the idle row, worn items on. */
export function renderAnim(genes: SpriteGenes, stage: Stage, anim: Anim, equipped: Equipped = {}): Buffer {
  const rig = animRig(genes, stage, anim);
  const { scale } = STAGES[stage];
  const out = finishRowPng(rig.frames, genes.palette, scale);
  const C = animCell(stage) * scale, size = ITEM_PX[stage] * scale;
  for (const slot of ['back', 'held', 'hat'] as const) {
    const id = equipped[slot], art = id ? itemArt(id) : null;
    if (!art) continue;
    const [ax, ay] = ANCHORS[stage][rig.bodyKind][slot];
    const s = ITEM_PX[stage];
    const left = ax - s / 2, top = slot === 'hat' ? ay - s * 0.62 : ay - s / 2;
    rig.moves.forEach((m, f) => {
      // The item's centre follows the upper body's move and squash, in creature pixels.
      const cxI = rig.cx + (left + s / 2 - rig.cx) * m.sx + m.dx, cyI = rig.by + (top + s / 2 - rig.by) * m.sy + m.dy;
      const x = Math.round((rig.ox + cxI) * scale - size / 2), y = Math.round((rig.oy + cyI) * scale - size / 2);
      // Each frame is its own column: clip the stamp to it.
      const frame = new PNG({ width: C, height: C });
      for (let yy = 0; yy < C; yy++) out.data.copy(frame.data, yy * C * 4, (yy * out.width + f * C) * 4, (yy * out.width + (f + 1) * C) * 4);
      stamp(frame, art, x, y, size, slot === 'back');
      for (let yy = 0; yy < C; yy++) frame.data.copy(out.data, (yy * out.width + f * C) * 4, yy * C * 4, (yy + 1) * C * 4);
    });
  }
  return PNG.sync.write(out, { deflateLevel: 6 });
}

const cache = new Map<string, Buffer>();
export function animPng(genes: SpriteGenes, stage: Stage, anim: Anim, equipped: Equipped = {}): Buffer {
  const key = JSON.stringify([genes.body, genes.palette, genes.pattern, genes.eyes, genes.ears_horns, genes.tail, stage, anim, equipped.hat, equipped.held, equipped.back]);
  let png = cache.get(key);
  if (!png) {
    png = renderAnim(genes, stage, anim, equipped);
    if (cache.size > 300) cache.delete(cache.keys().next().value!);
    cache.set(key, png);
  }
  return png;
}
