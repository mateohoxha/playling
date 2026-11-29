// Cleanup pass for island objects and items (PixelLab art in art/source/objects and objects/items).
// Run: node clean-objects.mjs [--write] (from tools/). Without --write it writes to CLEAN_OUT
// (default art/previews/clean-objects) for checking.
//
// Every asset came out of PixelLab with its own colours (900+ across the set), so the island looked
// like a collage. This pass puts them into one art system without moving any pixel:
// 1. Palette lock: every colour goes to the nearest colour (OKLab) of the world palette below, the
//    style guide's six ramps plus five more for sea, metal, magic, pink and teal.
// 2. Speckle: a pixel whose four neighbours all share one colour of the same ramp takes it.
// 3. Outline: big pieces (landmarks, 64 px decorations) get a selective outline: their outermost
//    pixels drop three steps down their own ramp, so edges read clearly without a hard black line.
// Small objects already have a dark outline from PixelLab and keep it.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pngjs from 'pngjs';

const { PNG } = pngjs;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// World palette, dark to light per ramp. The first six are the style guide (tools/build-ui.mjs).
export const RAMPS = {
  ink: ['#1F1724', '#3A2B3D', '#5C4655', '#8A7380', '#BFAEB3', '#F4EBE1'],
  wood: ['#2E1D1A', '#5A3524', '#8A5532', '#B47F4A', '#D9AC72', '#F1D6A3'],
  stone: ['#4A3F3C', '#6E605A', '#948378', '#B8A798', '#D9CBB8', '#F2E8D5'],
  ember: ['#4A1A26', '#8C2F39', '#C8504A', '#EC8460', '#F7B38A', '#FDE0C8'],
  gold: ['#5C3B14', '#966322', '#D19A2F', '#F0C64A', '#FBE48A', '#FFF6CC'],
  grass: ['#1F3B2D', '#2F5E3A', '#4A8A45', '#78B356', '#A9D46B', '#DCEFA1'],
  sea: ['#1B2A4A', '#2B4C7E', '#3F78B5', '#5FA8D9', '#9AD3EE', '#DDF3FB'],
  steel: ['#232A33', '#3C4754', '#5E6B7A', '#8695A5', '#B4C1CD', '#E6EDF2'],
  magic: ['#2A1A3E', '#4B2C6B', '#7445A0', '#A06CCF', '#C9A2EA', '#EEDCFB'],
  pink: ['#4A1C3A', '#7E2F5E', '#B44C86', '#E07AAE', '#F4AECF', '#FCE1EE'],
  teal: ['#173A3A', '#24605A', '#3A8E80', '#5FBFA6', '#9BE3C8', '#DDF8EC'],
};

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
function oklab([r, g, b]) {
  [r, g, b] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const PAL = Object.entries(RAMPS).flatMap(([ramp, cols]) => cols.map((hex, step) => ({ ramp, step, hex, rgb: rgb(hex), lab: oklab(rgb(hex)) })));
const cache = new Map();
function nearest(r, g, b) {
  const key = (r << 16) | (g << 8) | b;
  if (!cache.has(key)) {
    const [L, A, B] = oklab([r, g, b]);
    let best = PAL[0], bd = Infinity;
    for (const p of PAL) { const d = (p.lab[0] - L) ** 2 + 3 * ((p.lab[1] - A) ** 2 + (p.lab[2] - B) ** 2); if (d < bd) { bd = d; best = p; } }
    cache.set(key, best);
  }
  return cache.get(key);
}

/**
 * Builds the shared world palette from every asset at once: k-means in OKLab over all opaque pixels,
 * seeded with the most common colours that differ enough from each other.
 */
export function buildPalette(imgs, k = 96) {
  const counts = new Map();
  for (const img of imgs) for (let i = 0; i < img.data.length; i += 4) if (img.data[i + 3] >= 128) {
    const key = (img.data[i] << 16) | (img.data[i + 1] << 8) | img.data[i + 2];
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const pts = [...counts].map(([key, n]) => ({ lab: oklab([key >> 16, (key >> 8) & 255, key & 255]), n }));
  const seeds = [];
  // Fill the rest with the most common colours far from any seed.
  pts.sort((a, b) => b.n - a.n);
  // Hue counts more than lightness here, so a purple roof never drifts to blue.
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + 3 * ((a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
  for (const p of pts) { if (seeds.length >= k) break; if (seeds.every((c) => d2(c, p.lab) > 0.0012)) seeds.push(p.lab.slice()); }
  let cent = seeds;
  for (let it = 0; it < 12; it++) {
    const acc = cent.map(() => [0, 0, 0, 0]);
    for (const p of pts) {
      let bi = 0, bd = Infinity;
      cent.forEach((c, i) => { const d = d2(c, p.lab); if (d < bd) { bd = d; bi = i; } });
      p.c = bi; const a = acc[bi]; a[0] += p.lab[0] * p.n; a[1] += p.lab[1] * p.n; a[2] += p.lab[2] * p.n; a[3] += p.n;
    }
    cent = cent.map((c, i) => (acc[i][3] ? [acc[i][0] / acc[i][3], acc[i][1] / acc[i][3], acc[i][2] / acc[i][3]] : c));
  }
  return cent.filter((_, i) => pts.some((p) => p.c === i)).map(fromOklab);
}
function fromOklab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const g = (c) => { c = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; return Math.round(Math.min(1, Math.max(0, c)) * 255); };
  return [g(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), g(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), g(-0.0041960771 * l - 0.7034186147 * m + 1.707614701 * s)];
}
/** Uses a palette from buildPalette instead of the fixed ramps. Ramps become lightness order. */
export function usePalette(cols) {
  const entries = cols.map((c) => ({ rgb: c, lab: oklab(c) })).sort((a, b) => a.lab[0] - b.lab[0]);
  PAL.length = 0;
  entries.forEach((e, i) => PAL.push({ ramp: 'world', step: i, hex: '#' + e.rgb.map((v) => v.toString(16).padStart(2, '0')).join(''), rgb: e.rgb, lab: e.lab }));
  cache.clear();
}

export function cleanObject(img, { outline = img.width >= 64 } = {}) {
  const { width: W, height: H, data } = img;
  const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const op = (x, y) => x >= 0 && y >= 0 && x < W && y < H && data[(y * W + x) * 4 + 3] > 0;
  // 1. Palette lock (alpha is already 0 or 255 in this art; snap anything else).
  const cell = new Array(W * H).fill(null);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    if (data[i + 3] < 128) { data[i + 3] = 0; continue; }
    cell[y * W + x] = nearest(data[i], data[i + 1], data[i + 2]);
  }
  // 2. Speckle: four agreeing neighbours that are a near tone (not a deliberate highlight or detail).
  const close = (p, q) => Math.abs(p.lab[0] - q.lab[0]) < 0.08 && (p.lab[1] - q.lab[1]) ** 2 + (p.lab[2] - q.lab[2]) ** 2 < 0.0016;
  const fixed = cell.slice();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = cell[y * W + x];
    if (!c) continue;
    const n = N4.map(([dx, dy]) => (op(x + dx, y + dy) ? cell[(y + dy) * W + x + dx] : null));
    if (n.every((v) => v && v === n[0]) && n[0] !== c && close(n[0], c)) fixed[y * W + x] = n[0];
  }
  // 3. Selective outline on big pieces: the outermost pixels become a darker colour of the same hue.
  if (outline)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = fixed[y * W + x];
      if (!c || !N4.some(([dx, dy]) => !op(x + dx, y + dy))) continue;
      const target = [Math.min(c.lab[0] * 0.55, 0.32), c.lab[1] * 0.8, c.lab[2] * 0.8];
      let best = c, bd = Infinity;
      for (const p of PAL) { const d = 4 * (p.lab[0] - target[0]) ** 2 + (p.lab[1] - target[1]) ** 2 + (p.lab[2] - target[2]) ** 2; if (d < bd) { bd = d; best = p; } }
      fixed[y * W + x] = best;
    }
  for (let k = 0; k < W * H; k++) if (fixed[k]) [data[k * 4], data[k * 4 + 1], data[k * 4 + 2]] = fixed[k].rgb;
  return img;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const write = process.argv.includes('--write');
  const dirs = ['', 'items'].map((sub) => join(root, 'art/source/objects', sub));
  const all = dirs.flatMap((d) => readdirSync(d).filter((f) => f.endsWith('.png')).map((f) => PNG.sync.read(readFileSync(join(d, f)))));
  const pal = buildPalette(all, +(process.env.WORLD_COLOURS ?? 128));
  usePalette(pal);
  writeFileSync(join(root, 'data/world-palette.json'), JSON.stringify({ note: 'Generated by tools/clean-objects.mjs: the shared colours of every island object and item, dark to light.', colours: PAL.map((p) => p.hex.toUpperCase()) }, null, 1) + '\n');
  console.log(`world palette: ${pal.length} colours`);
  for (const sub of ['', 'items']) {
    const src = join(root, 'art/source/objects', sub);
    const dest = write ? src : join(process.env.CLEAN_OUT ?? join(root, 'art/previews/clean-objects'), sub);
    mkdirSync(dest, { recursive: true });
    const files = readdirSync(src).filter((f) => f.endsWith('.png'));
    for (const f of files) writeFileSync(join(dest, f), PNG.sync.write(cleanObject(PNG.sync.read(readFileSync(join(src, f))))));
    console.log(`${files.length} files -> ${dest}`);
  }
}
