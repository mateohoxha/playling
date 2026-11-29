// Cleanup and shading pass for the creature body sheets in art/source (PixelLab masters).
// Run once per master: node clean-bodies.mjs [--write] (from tools/). Without --write it only
// writes the cleaned sheets to art/previews/clean/ for checking.
//
// Every pixel stays where it is (no silhouette or size change), so parts, eye boxes and anchors
// keep lining up. What it does:
// 1. Rim: PixelLab drew the edges with fixed blues (#27457D, #5784A3, #6195C1) that the palette
//    swap never moves, so warm palettes got blue, muddy edges. The outer line becomes Ink 0
//    (#1F1724) and the blues just inside it become the skin ramp's dark and shade, which recolour.
// 2. Ramp: the 13 near-duplicate skin tones collapse to 6 clear steps (all existing creature
//    palette colours), dark to highlight.
// 3. Speckle: a skin pixel that differs from all four neighbours, which agree, takes their tone.
// 4. Edges: a skin pixel touching the outside gets the outline; stray lone pixels go.
// Eyes, mouth, blush, horn creams and highlights (#F4FCFC) are left as drawn.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pngjs from 'pngjs';

const { PNG } = pngjs;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const WRITE = process.argv.includes('--write');

const INK = '#1F1724';
const OUTLINE = new Set([INK, '#3A2B3D']);
const RIM_BLUE = { '#27457D': '#3C667B', '#5784A3': '#5C98A7', '#6195C1': '#5C98A7', '#9FBFE7': '#A7EECA' };
// Old skin tone -> ramp step. Steps, dark to light: D, S, M, B, L, H.
export const RAMP = ['#3C667B', '#5C98A7', '#68AFAC', '#83D8B7', '#A7EECA', '#C2F5E3'];
const STEP = {
  '#3C667B': 0,
  '#5C98A7': 1,
  '#68AFAC': 2, '#69ADBE': 2, '#71C3B9': 2,
  '#85BDCB': 3, '#7FD2BD': 3, '#83D8B7': 3, '#97D6D2': 3,
  '#83ECC7': 4, '#82F3C2': 4, '#A7EECA': 4,
  '#C2F5E3': 5,
};
const SKIN = new Set(Object.keys(STEP));

// Eye boxes [x0, y0, x1, y1] of idle frame 0 (tools/build-parts.mjs), grown by 2 px and kept as drawn
// on every cell of the rows that use them.
const EYES = {
  hatchling: { upright: [[9, 9, 14, 13], [17, 9, 22, 13]], fourlegged: [[9, 9, 15, 14], [17, 9, 23, 14]] },
  juvenile: { upright: [[15, 12, 23, 21], [26, 12, 34, 21]], fourlegged: [[14, 12, 22, 20], [28, 12, 36, 20]] },
  adult: { upright: [[20, 13, 31, 25], [35, 13, 46, 25]], fourlegged: [[18, 19, 29, 28], [35, 19, 47, 28]] },
};
// Sheets: cell size and, per row, which eye boxes protect it (rows not listed: only rim/ramp logic).
const SHEETS = {
  'hatchling.png': { cell: 32, rows: { 1: EYES.hatchling.upright, 2: EYES.hatchling.fourlegged } },
  'juvenile.png': { cell: 48, rows: { 1: EYES.juvenile.upright, 3: EYES.juvenile.fourlegged } },
  'upright_adult.png': { cell: 64, rows: { 1: EYES.adult.upright } },
  'fourlegged_adult.png': { cell: 64, rows: { 1: EYES.adult.fourlegged } },
  // Emotes: 80 px cells with the 64 px body offset by (8, 16).
  'adult_emotes.png': { cell: 80, off: [8, 16], rows: { 0: EYES.adult.upright, 1: EYES.adult.upright, 2: EYES.adult.fourlegged, 3: EYES.adult.fourlegged } },
};

const hex = (d, i) => '#' + [d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * body: for a part layer, the body frame it sits on; body pixels count as inside, so the part only
 * gets an outline where it sticks out past the body.
 */
export function clean(img, { cell = img.width, off = [0, 0], rows = {}, body = null } = {}) {
  const { width: W, height: H, data } = img;
  const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const col = (x, y) => (inside(x, y) && data[(y * W + x) * 4 + 3] ? hex(data, (y * W + x) * 4) : null);
  const set = (x, y, h) => { const i = (y * W + x) * 4; if (h === null) { data[i + 3] = 0; return; } const [r, g, b] = rgb(h); data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255; };

  // Protected eye pixels.
  const keep = new Uint8Array(W * H);
  for (const [row, boxes] of Object.entries(rows))
    for (let cx = 0; cx < W; cx += cell)
      for (const [x0, y0, x1, y1] of boxes)
        for (let y = y0 - 2; y <= y1 + 2; y++) for (let x = x0 - 2; x <= x1 + 2; x++) {
          const X = cx + off[0] + x, Y = +row * cell + off[1] + y;
          if (inside(X, Y)) keep[Y * W + X] = 1;
        }
  const free = (x, y) => !keep[y * W + x];
  const solid = (x, y) => !!col(x, y) || (body && inside(x, y) && body.data[(y * W + x) * 4 + 3] > 0);
  const out = (x, y) => !solid(x, y);

  // 1. Rim: 4-connected groups of outline/blue/highlight pixels that touch the outside.
  const DARKISH = (h) => h && (OUTLINE.has(h) || h in RIM_BLUE || h === '#F4FCFC');
  const seen = new Uint8Array(W * H), rim = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (seen[y * W + x] || !DARKISH(col(x, y))) continue;
    const group = [[x, y]]; seen[y * W + x] = 1;
    let touches = false;
    for (let k = 0; k < group.length; k++) {
      const [gx, gy] = group[k];
      for (const [dx, dy] of N4) {
        const nx = gx + dx, ny = gy + dy;
        if (out(nx, ny)) { touches = true; continue; }
        if (!col(nx, ny)) continue;
        if (!seen[ny * W + nx] && DARKISH(col(nx, ny))) { seen[ny * W + nx] = 1; group.push([nx, ny]); }
      }
    }
    if (touches) for (const [gx, gy] of group) rim[gy * W + gx] = 1;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!rim[y * W + x] || !free(x, y)) continue;
    const h = col(x, y);
    if (!(h in RIM_BLUE)) continue;
    set(x, y, N4.some(([dx, dy]) => out(x + dx, y + dy)) ? INK : RIM_BLUE[h]);
  }

  // 1b. Inner blues (neck bands, limb seams): blue groups with no eye white (#F4FCFC, #9FBFE7) next
  // to them are body shading, not an iris, so they move to the skin ramp too.
  const BLUE = (h) => h in RIM_BLUE && h !== '#9FBFE7';
  const seen2 = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (seen2[y * W + x] || !BLUE(col(x, y))) continue;
    const group = [[x, y]]; seen2[y * W + x] = 1;
    let eye = false;
    for (let k = 0; k < group.length; k++) {
      const [gx, gy] = group[k];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = gx + dx, ny = gy + dy, h = col(nx, ny);
        // For a part layer, the eye white may be on the body underneath.
        const under = !h && body && inside(nx, ny) && body.data[(ny * W + nx) * 4 + 3] ? hex(body.data, (ny * W + nx) * 4) : null;
        if (h === '#F4FCFC' || h === '#9FBFE7' || under === '#F4FCFC' || under === '#9FBFE7') eye = true;
        if (Math.abs(dx) + Math.abs(dy) === 1 && BLUE(h) && !seen2[ny * W + nx]) { seen2[ny * W + nx] = 1; group.push([nx, ny]); }
      }
    }
    if (!eye) for (const [gx, gy] of group) set(gx, gy, RIM_BLUE[col(gx, gy)]);
  }

  // 2. Ramp.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const h = col(x, y);
    if (SKIN.has(h) && free(x, y)) set(x, y, RAMP[STEP[h]]);
  }

  // 3. Speckle: a lone tone with all four skin neighbours agreeing.
  const step = (x, y) => { const h = col(x, y); return SKIN.has(h) ? STEP[h] : -1; };
  const fixes = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = step(x, y);
    if (s < 0 || !free(x, y)) continue;
    const n = N4.map(([dx, dy]) => step(x + dx, y + dy));
    if (n.every((v) => v === n[0]) && n[0] >= 0 && n[0] !== s) fixes.push([x, y, RAMP[n[0]]]);
  }
  for (const [x, y, h] of fixes) set(x, y, h);

  // 4. Edges: skin on the outside gets the outline; lone pixels go.
  const edge = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    if (SKIN.has(col(x, y)) && free(x, y) && N4.some(([dx, dy]) => out(x + dx, y + dy))) edge.push([x, y]);
  for (const [x, y] of edge) set(x, y, INK);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!col(x, y)) continue;
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && solid(x + dx, y + dy)) n++;
    if (!n) set(x, y, null);
  }
  return { edge: edge.length, speckle: fixes.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dest = WRITE ? join(root, 'art/source') : (process.env.CLEAN_OUT ?? join(root, 'art/previews/clean'));
  mkdirSync(dest, { recursive: true });
  for (const [f, def] of Object.entries(SHEETS)) {
    const img = PNG.sync.read(readFileSync(join(root, 'art/source', f)));
    const stats = clean(img, def);
    writeFileSync(join(dest, f), PNG.sync.write(img));
    console.log(f, stats);
  }
}
