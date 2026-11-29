// Turns a PixelLab HD (2x) creature body into a palette-ready master:
// - outline: very dark pixels become Ink 0 (#1F1724)
// - eyes: found as the two dark rings inside the face; teal irises are turned to the approved blue
// - skin: every other green/cream/yellow pixel goes to the HD skin ramp by lightness, so the
//   palette swap (data/palettes.json master_skin_ramp) recolours it
// - blush (warm pinks) and mouth stay as drawn
// Usage: node hd-body.mjs <in.png> <out.png>   (prints the eye boxes it found)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pngjs from 'pngjs';

const { PNG } = pngjs;

/** HD skin ramp, dark to light: darks lean blue, lights lean yellow (like the 16-bit ramp). */
export const HD_RAMP = ['#1E4E5A', '#2A6B6E', '#37877D', '#4BA28A', '#68BD98', '#8AD5A8', '#B0E8BE', '#D6F6DA', '#F0FCEB'];
export const INK = '#1F1724';
export const EYE_BLUE = ['#14204A', '#22386F', '#2F5598', '#4A7DC0', '#7FB0E4', '#BFDCF7'];

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
function oklab([r, g, b]) {
  [r, g, b] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const RAMP_L = HD_RAMP.map((h) => oklab(rgb(h))[0]);
const BLUE_L = EYE_BLUE.map((h) => oklab(rgb(h))[0]);
const nearestBy = (L, list) => list.reduce((bi, v, i) => (Math.abs(v - L) < Math.abs(list[bi] - L) ? i : bi), 0);

/** Eye boxes [x0, y0, x1, y1]: the two biggest dark groups that don't touch the outside. */
export function findEyes(img) {
  const { width: W, height: H, data } = img;
  const dark = (x, y) => { const i = (y * W + x) * 4; return data[i + 3] && oklab([data[i], data[i + 1], data[i + 2]])[0] < 0.42; };
  const seen = new Uint8Array(W * H), groups = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (seen[y * W + x] || !dark(x, y)) continue;
    const g = [[x, y]]; seen[y * W + x] = 1; let outside = false;
    for (let k = 0; k < g.length; k++) {
      const [gx, gy] = g[k];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = gx + dx, ny = gy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || !data[(ny * W + nx) * 4 + 3]) { outside = true; continue; }
        if (!seen[ny * W + nx] && dark(nx, ny)) { seen[ny * W + nx] = 1; g.push([nx, ny]); }
      }
    }
    if (!outside) groups.push(g);
  }
  groups.sort((a, b) => b.length - a.length);
  return groups.slice(0, 2).map((g) => {
    const xs = g.map((p) => p[0]), ys = g.map((p) => p[1]);
    return [Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) + 1, Math.max(...ys) + 1];
  }).sort((a, b) => a[0] - b[0]).map((b, _, all) => {
    // Both eyes share the same rows (a ring left open on one side would cut a box short).
    if (all.length < 2) return b;
    return [b[0], Math.min(all[0][1], all[1][1]), b[2], Math.max(all[0][3], all[1][3])];
  });
}

export function hdBody(img) {
  const { width: W, height: H, data } = img;
  const eyes = findEyes(img);
  // Eye pixels: inside each box, whatever the outside skin can't reach without crossing the dark ring.
  const eyeMask = new Uint8Array(W * H);
  const darkAt = (x, y) => { const i = (y * W + x) * 4; return data[i + 3] && oklab([data[i], data[i + 1], data[i + 2]])[0] < 0.42; };
  for (const [x0, y0, x1, y1] of eyes) {
    const outside = new Uint8Array(W * H), q = [];
    for (let x = x0; x <= x1; x++) q.push([x, y0], [x, y1]);
    for (let y = y0; y <= y1; y++) q.push([x0, y], [x1, y]);
    for (const [x, y] of q) if (!darkAt(x, y)) outside[y * W + x] = 1;
    for (let k = 0; k < q.length; k++) {
      const [x, y] = q[k];
      if (!outside[y * W + x]) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < x0 || ny < y0 || nx > x1 || ny > y1 || outside[ny * W + nx] || darkAt(nx, ny)) continue;
        outside[ny * W + nx] = 1; q.push([nx, ny]);
      }
    }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (!outside[y * W + x]) eyeMask[y * W + x] = 1;
  }
  // The two eyes are mirror images: each also takes the other's shape, which closes a ring left open.
  if (eyes.length === 2) {
    const [L, R] = eyes, cx = (L[0] + L[2] + R[0] + R[2]) / 2, cy = Math.round((L[1] + R[1]) / 2) - L[1];
    const copy = eyeMask.slice();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (copy[y * W + x]) {
      const mx = Math.round(cx - x), my = y + (y >= R[1] - 2 && x < cx / 2 ? 0 : 0);
      if (mx >= 0 && mx < W) eyeMask[my * W + mx] = 1;
    }
    void cy;
  }
  const inEye = (x, y) => eyeMask[y * W + x] === 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    if (data[i + 3] < 128) { data[i + 3] = 0; continue; }
    data[i + 3] = 255;
    const c = [data[i], data[i + 1], data[i + 2]], [L, a, b] = oklab(c), C = Math.hypot(a, b);
    const hue = (Math.atan2(b, a) * 180) / Math.PI;
    let out = null;
    if (L < 0.24) out = INK;
    else if (inEye(x, y)) {
      // Iris and pupil go blue; near-white catchlights stay.
      if (L < 0.93) out = EYE_BLUE[nearestBy(L, BLUE_L)];
    } else if (C > 0.06 && (hue > 0 && hue < 60)) out = null; // blush, mouth reds: keep
    else out = HD_RAMP[nearestBy(L, RAMP_L)];
    if (out) [data[i], data[i + 1], data[i + 2]] = rgb(out);
  }
  // Speckle: a skin pixel whose four neighbours agree on a ramp step next to its own takes theirs.
  const step = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return -1; const i = (y * W + x) * 4; return data[i + 3] ? HD_RAMP.indexOf(hex(data[i], data[i + 1], data[i + 2])) : -1; };
  for (let pass = 0; pass < 2; pass++) {
    const fix = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const s0 = step(x, y);
      if (s0 < 0) continue;
      const n = [step(x + 1, y), step(x - 1, y), step(x, y + 1), step(x, y - 1)];
      const counts = {};
      for (const v of n) if (v >= 0 && v !== s0) counts[v] = (counts[v] ?? 0) + 1;
      const [best, c] = Object.entries(counts).sort((p, q) => q[1] - p[1])[0] ?? [];
      if (c >= 3 && Math.abs(best - s0) === 1) fix.push([x, y, +best]);
    }
    for (const [x, y, v] of fix) { const i = (y * W + x) * 4; [data[i], data[i + 1], data[i + 2]] = rgb(HD_RAMP[v]); }
  }
  return { img, eyes };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , inp, outp] = process.argv;
  const { img, eyes } = hdBody(PNG.sync.read(readFileSync(inp)));
  writeFileSync(outp, PNG.sync.write(img));
  console.log(JSON.stringify({ eyes }));
}
