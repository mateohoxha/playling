// Cuts a PixelLab sprite sheet (several separate objects on transparency) into one PNG per object.
// Usage: node split-sheet.mjs <sheet.png> <out dir> <cell size> <name1> <name2> ...
// Objects are found as connected groups of pixels (small gaps bridged), the biggest N are kept, put in
// reading order (rows by centre, then left to right) and each is placed bottom-centred on a
// <cell size> square canvas (shrunk only if it doesn't fit, which shouldn't happen).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pngjs from 'pngjs';

const { PNG } = pngjs;

export function splitSheet(sheet, count, { gap = 3 } = {}) {
  const { width: W, height: H, data } = sheet;
  const solid = (x, y) => x >= 0 && y >= 0 && x < W && y < H && data[(y * W + x) * 4 + 3] > 24;
  const lab = new Int32Array(W * H).fill(-1), groups = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!solid(x, y) || lab[y * W + x] >= 0) continue;
    const id = groups.length, q = [[x, y]], g = { x0: x, y0: y, x1: x, y1: y, n: 0, id };
    lab[y * W + x] = id;
    for (let k = 0; k < q.length; k++) {
      const [cx, cy] = q[k]; g.n++;
      g.x0 = Math.min(g.x0, cx); g.x1 = Math.max(g.x1, cx); g.y0 = Math.min(g.y0, cy); g.y1 = Math.max(g.y1, cy);
      for (let dy = -gap; dy <= gap; dy++) for (let dx = -gap; dx <= gap; dx++) {
        const nx = cx + dx, ny = cy + dy;
        if (solid(nx, ny) && lab[ny * W + nx] < 0) { lab[ny * W + nx] = id; q.push([nx, ny]); }
      }
    }
    groups.push(g);
  }
  const kept = groups.sort((a, b) => b.n - a.n).slice(0, count);
  // Reading order: rows are clusters of vertical centres (a new row starts after a jump of more than
  // half the typical object height), then left to right.
  const cy = (g) => (g.y0 + g.y1) / 2;
  const heights = kept.map((g) => g.y1 - g.y0 + 1).sort((a, b) => a - b);
  const jump = (heights[heights.length >> 1] ?? 1) / 2;
  const byY = [...kept].sort((a, b) => cy(a) - cy(b));
  let row = 0;
  byY.forEach((g, i) => { if (i && cy(g) - cy(byY[i - 1]) > jump) row++; g.row = row; });
  kept.sort((a, b) => a.row - b.row || a.x0 - b.x0);
  return kept.map((g) => {
    const w = g.x1 - g.x0 + 1, h = g.y1 - g.y0 + 1, out = new PNG({ width: w, height: h });
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const s = ((g.y0 + y) * W + g.x0 + x) * 4;
      if (lab[(g.y0 + y) * W + g.x0 + x] === g.id) data.copy(out.data, (y * w + x) * 4, s, s + 4);
    }
    return out;
  });
}

/** Puts an object bottom-centred on a square canvas. */
export function onCanvas(img, size) {
  const out = new PNG({ width: size, height: size });
  const ox = Math.floor((size - img.width) / 2), oy = size - img.height;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    const tx = ox + x, ty = oy + y, s = (y * img.width + x) * 4;
    if (tx < 0 || ty < 0 || tx >= size || ty >= size || !img.data[s + 3]) continue;
    img.data.copy(out.data, (ty * size + tx) * 4, s, s + 4);
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , file, dir, size, ...names] = process.argv;
  const parts = splitSheet(PNG.sync.read(readFileSync(file)), names.length);
  mkdirSync(dir, { recursive: true });
  parts.forEach((p, i) => {
    if (!names[i] || names[i] === '-') return;
    writeFileSync(join(dir, `${names[i]}.png`), PNG.sync.write(onCanvas(p, +size)));
    console.log(names[i], `${p.width}x${p.height}`);
  });
  if (parts.length < names.length) console.log(`only found ${parts.length} of ${names.length}`);
}
