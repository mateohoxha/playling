// Normal maps for the HD island objects, for real-time lighting in the app (src/ui/lighting.tsx).
// Run: node normal-maps.mjs (from tools/). Writes art/source/objects-hd-normals/<name>.png.
//
// No extra art is needed: each sprite gets a height field from its own shape (distance from the
// transparent edge, rounded like a pillow) plus a little of its brightness (so roofs, windows and
// trims catch light), and the normals come from that height's slope. RGB = normal * 0.5 + 0.5.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pngjs from 'pngjs';

const { PNG } = pngjs;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(root, 'art/source/objects-hd'), OUT = join(root, 'art/source/objects-hd-normals');

export function normalMap(img) {
  const { width: W, height: H, data } = img;
  const solid = (x, y) => x >= 0 && y >= 0 && x < W && y < H && data[(y * W + x) * 4 + 3] > 24;
  // Distance to the nearest transparent pixel (two-pass chamfer), capped.
  const INF = 1e9, d = new Float32Array(W * H).fill(INF);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!solid(x, y)) d[y * W + x] = 0;
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : d[y * W + x]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!d[i]) continue;
    d[i] = Math.min(d[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.4, at(x + 1, y - 1) + 1.4);
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x;
    if (!d[i]) continue;
    d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.4, at(x - 1, y + 1) + 1.4);
  }
  const R = Math.max(4, Math.min(W, H) / 8);
  const h = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!solid(x, y)) continue;
    const t = Math.min(1, d[i] / R), pillow = Math.sqrt(1 - (1 - t) * (1 - t));
    const lum = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255;
    h[i] = pillow * R * 0.6 + lum * 2.5;
  }
  const hh = (x, y) => (solid(x, y) ? h[y * W + x] : 0);
  const out = new PNG({ width: W, height: H });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4;
    if (!solid(x, y)) continue;
    const dx = (hh(x + 1, y) - hh(x - 1, y)) / 2, dy = (hh(x, y + 1) - hh(x, y - 1)) / 2;
    let nx = -dx, ny = -dy, nz = 2.2;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    out.data[o] = Math.round((nx * 0.5 + 0.5) * 255);
    out.data[o + 1] = Math.round((-ny * 0.5 + 0.5) * 255); // green up
    out.data[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    out.data[o + 3] = 255;
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(OUT, { recursive: true });
  const files = readdirSync(SRC).filter((f) => f.endsWith('.png'));
  for (const f of files) writeFileSync(join(OUT, f), PNG.sync.write(normalMap(PNG.sync.read(readFileSync(join(SRC, f))))));
  console.log(`${files.length} normal maps -> ${OUT}`);
}
