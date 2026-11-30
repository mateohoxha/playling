// Emissive maps for the HD island objects: the pixels that are lights themselves (lit windows,
// lamp glass, flames, screens, crystals), so they can glow after dark (apps/mobile/src/ui/lighting.tsx).
// Run: node emissive-maps.mjs [--preview] (from tools/). Writes art/source/objects-hd-emissive/<name>.png
// for every sprite that has any; the rest of each map is transparent.
//
// No extra art is needed: a light pixel is bright, saturated, warm (or cyan for screens and crystals)
// and stands out from what is round it, which keeps sunlit sand, straw and gold trim dark.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pngjs from 'pngjs';

const { PNG } = pngjs;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(root, 'art/source/objects-hd'), OUT = join(root, 'art/source/objects-hd-emissive');
/** Only things that would be lit at night: buildings and light sources. */
const CANDIDATES = /landmark|lamp|lantern|campfire|firefly|torch|jack_o|crystal|glow_mushroom|terminal|toro|obelisk|candelabra|string_lights|neon|jukebox|lighthouse|cauldron|rune_stone/;

function hsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: mx ? d / mx : 0, v: mx / 255 };
}

/** Lights in their own right, where a big glowing area is right (a whole flame, a carved face, a crystal). */
const WHOLE = /campfire|jack_o|obelisk|crystal|terminal|firefly/;
/** Small light sources whose glass or paper is pale rather than saturated. */
const LAMP = /lamp|lantern|toro|torch|candelabra|string_lights|lighthouse/;

export function emissiveMap(img, name = '') {
  const { width: W, height: H, data } = img;
  const lum = (x, y) => { const i = (y * W + x) * 4; return (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255; };
  const solid = (x, y) => x >= 0 && y >= 0 && x < W && y < H && data[(y * W + x) * 4 + 3] > 200;
  const out = new PNG({ width: W, height: H }), cand = new Uint8Array(W * H), lamp = LAMP.test(name);
  let n = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!solid(x, y)) continue;
    const i = (y * W + x) * 4, c = hsv(data[i], data[i + 1], data[i + 2]);
    // Lamps and lanterns light their pale glass too; on buildings only strongly lit colours count.
    const warm = c.h >= 18 && c.h <= 62 && c.s > (lamp ? 0.12 : 0.58) && c.v > 0.8;
    const flame = c.h < 18 && c.s > 0.55 && c.v > 0.9;
    const cool = c.h >= 165 && c.h <= 205 && c.s > 0.4 && c.v > 0.72;
    if (!warm && !flame && !cool) continue;
    // Stands out: a clearly darker pixel close by (a window frame, a lamp cage, the night round a flame).
    const L = lum(x, y);
    let dark = false;
    for (let dy = -2; dy <= 2 && !dark; dy++) for (let dx = -2; dx <= 2; dx++) {
      const xx = x + dx, yy = y + dy;
      if (!(xx >= 0 && yy >= 0 && xx < W && yy < H)) continue;
      if (!solid(xx, yy) ? flame : lum(xx, yy) < L - 0.35) { dark = true; break; }
    }
    if (!dark) continue;
    cand[y * W + x] = 1;
  }
  // Windows and lamp glass are small bright patches; a big lit patch is sunlit sand or a painted wall.
  // 24 pixels on a 128 px sprite, scaled up with the area for bigger art (the 192 px landmarks).
  const seen = new Uint8Array(W * H), limit = WHOLE.test(name) ? Infinity : 24 * Math.max(1, (W * H) / (128 * 128));
  for (let s = 0; s < W * H; s++) {
    if (!cand[s] || seen[s]) continue;
    const comp = [s], stack = [s];
    seen[s] = 1;
    while (stack.length) {
      const p = stack.pop(), px = p % W, py = (p / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const xx = px + dx, yy = py + dy, q = yy * W + xx;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H || !cand[q] || seen[q]) continue;
        seen[q] = 1;
        comp.push(q);
        stack.push(q);
      }
    }
    if (comp.length > limit) continue;
    for (const q of comp) { out.data.set([data[q * 4], data[q * 4 + 1], data[q * 4 + 2], 255], q * 4); n++; }
  }
  return { png: out, count: n };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (existsSync(OUT)) rmSync(OUT, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  const files = readdirSync(SRC).filter((f) => f.endsWith('.png') && CANDIDATES.test(f));
  const made = [];
  for (const f of files) {
    const { png, count } = emissiveMap(PNG.sync.read(readFileSync(join(SRC, f))), f);
    if (count < 2) continue;
    writeFileSync(join(OUT, f), PNG.sync.write(png));
    made.push(`${f.replace('.png', '')} (${count})`);
  }
  console.log(`${made.length} emissive maps -> ${OUT}\n${made.join(', ')}`);
}
