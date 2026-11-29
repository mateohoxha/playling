// HD creature parts.
//
//   node hd-parts.mjs prep     -> art/source/hd/parts-work/<sheet>.png (+ manifest.json)
//   (each sheet is refined once with PixelLab create_image_pixflux, init image = the sheet,
//    saved as art/source/hd/parts-work/<sheet>_hd.png)
//   node hd-parts.mjs extract  -> art/parts/<stage>/<body>/<ears|tail>_*.png
//   node hd-parts.mjs eyes     -> art/parts/<stage>/<body>/eyes_*.png (drawn in code from the HD eyes)
//
// Ears and tails start from the 16-bit layers (art/source/parts-16bit), scaled and moved onto the HD
// body (head-relative for ears, body-relative for tails), tiled on flat-background sheets, refined
// by PixelLab in HD style, then cut back out and put on the HD palette (tools/hd-body.mjs rules).
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pngjs from 'pngjs';
import { HD_RAMP, INK, EYE_BLUE } from './hd-body.mjs';
import { closeEyes, HD_STAGES } from './hd-sheets.mjs';

const { PNG } = pngjs;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OLD = join(root, 'art/source/parts-16bit');
const HD = join(root, 'art/source/hd');
const WORK = join(HD, 'parts-work');
const OUT = join(root, 'art/parts');
const BG = [0xc8, 0xc8, 0xc8];
const OLD_CELLS = { hatchling: 32, juvenile: 48, adult: 64 };
const OLD_FRAMES = {
  hatchling: { upright: ['hatchling.png', 32], fourlegged: ['hatchling.png', 64] },
  juvenile: { upright: ['juvenile.png', 48], fourlegged: ['juvenile.png', 144] },
  adult: { upright: ['upright_adult.png', 64], fourlegged: ['fourlegged_adult.png', 64] },
};
const SHEET = { hatchling: 6, juvenile: 5, adult: 3 }; // tiles per side

const read = (p) => PNG.sync.read(readFileSync(p));
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hexAt = (d, i) => '#' + [d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
const op = (img, x, y) => x >= 0 && y >= 0 && x < img.width && y < img.height && img.data[(y * img.width + x) * 4 + 3] > 0;
function crop(img, x, y, w, h) {
  const out = new PNG({ width: w, height: h });
  for (let yy = 0; yy < h; yy++) img.data.copy(out.data, yy * w * 4, ((y + yy) * img.width + x) * 4, ((y + yy) * img.width + x + w) * 4);
  return out;
}
/** Silhouette numbers: top, bottom, the head's span (upper 55%) and the whole body's span. */
function geom(img) {
  const rows = [];
  for (let y = 0; y < img.height; y++) { let l = -1, r = -1; for (let x = 0; x < img.width; x++) if (op(img, x, y)) { if (l < 0) l = x; r = x; } rows.push([l, r]); }
  const top = rows.findIndex((r) => r[0] >= 0);
  let bottom = rows.length - 1; while (rows[bottom][0] < 0) bottom--;
  const upper = rows.slice(top + 2, top + Math.round((bottom - top) * 0.55)).filter((r) => r[0] >= 0);
  const all = rows.filter((r) => r[0] >= 0);
  return { top, bottom, head: [Math.min(...upper.map((r) => r[0])), Math.max(...upper.map((r) => r[1]))], body: [Math.min(...all.map((r) => r[0])), Math.max(...all.map((r) => r[1]))] };
}
/** Maps an old-cell point to the HD cell for a part kind. */
function mapper(oldF, hdF, kind) {
  const a = geom(oldF), b = geom(hdF);
  if (kind === 'ears') {
    const s = (b.head[1] - b.head[0]) / (a.head[1] - a.head[0]);
    const ocx = (a.head[0] + a.head[1]) / 2, ncx = (b.head[0] + b.head[1]) / 2;
    return { sx: s, sy: s, fx: (x) => ncx + (x - ocx) * s, fy: (y) => b.top + (y - a.top) * s };
  }
  const sx = (b.body[1] - b.body[0]) / (a.body[1] - a.body[0]), sy = (b.bottom - b.top) / (a.bottom - a.top);
  const ocx = (a.body[0] + a.body[1]) / 2, ncx = (b.body[0] + b.body[1]) / 2;
  return { sx, sy, fx: (x) => ncx + (x - ocx) * sx, fy: (y) => b.bottom + (y - a.bottom) * sy };
}
/** The old part drawn on the HD cell by inverse mapping (nearest neighbour). */
function placePart(part, m, n) {
  const out = new PNG({ width: n, height: n });
  let x0 = n, y0 = n, x1 = -1, y1 = -1;
  for (let y = 0; y < part.height; y++) for (let x = 0; x < part.width; x++) if (op(part, x, y)) {
    x0 = Math.min(x0, m.fx(x)); x1 = Math.max(x1, m.fx(x + 1)); y0 = Math.min(y0, m.fy(y)); y1 = Math.max(y1, m.fy(y + 1));
  }
  for (let Y = Math.max(0, Math.floor(y0)); Y < Math.min(n, Math.ceil(y1)); Y++) for (let X = Math.max(0, Math.floor(x0)); X < Math.min(n, Math.ceil(x1)); X++) {
    // invert: find old pixel whose mapped square holds (X+0.5, Y+0.5)
    const ox = Math.floor((X + 0.5 - m.fx(0)) / m.sx), oy = Math.floor((Y + 0.5 - m.fy(0)) / m.sy);
    if (!op(part, ox, oy)) continue;
    part.data.copy(out.data, (Y * n + X) * 4, (oy * part.width + ox) * 4, (oy * part.width + ox) * 4 + 4);
  }
  return out;
}

function prep() {
  mkdirSync(WORK, { recursive: true });
  const manifest = [];
  for (const [stage, n] of Object.entries(HD_STAGES)) {
    const per = SHEET[stage], tiles = [];
    for (const body of ['upright', 'fourlegged']) {
      const [file, y] = OLD_FRAMES[stage][body];
      const oldF = crop(read(join(root, 'art/source', file)), 0, y, OLD_CELLS[stage], OLD_CELLS[stage]);
      const hdF = read(join(HD, `${stage}_${body}.png`));
      for (const f of readdirSync(join(OLD, stage, body)).filter((f) => /^(ears|tail)_/.test(f)).sort()) {
        const name = f.slice(0, -4), kind = name.startsWith('ears') ? 'ears' : 'tail';
        const placed = placePart(read(join(OLD, stage, body, f)), mapper(oldF, hdF, kind), n);
        tiles.push({ stage, body, name, placed, hdF });
      }
    }
    for (let s = 0; s * per * per < tiles.length; s++) {
      const sheetName = `${stage}_${s}`, W = per * n, img = new PNG({ width: W, height: W });
      for (let i = 0; i < img.data.length; i += 4) { img.data[i] = BG[0]; img.data[i + 1] = BG[1]; img.data[i + 2] = BG[2]; img.data[i + 3] = 255; }
      tiles.slice(s * per * per, (s + 1) * per * per).forEach((t, k) => {
        const ox = (k % per) * n, oy = Math.floor(k / per) * n;
        for (const layer of [t.placed.name?.startsWith?.('tail') ? null : null, t.name.startsWith('tail') ? t.placed : null, t.hdF, t.name.startsWith('ears') ? t.placed : null]) {
          if (!layer) continue;
          for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (op(layer, x, y)) layer.data.copy(img.data, ((oy + y) * W + ox + x) * 4, (y * n + x) * 4, (y * n + x) * 4 + 4);
        }
        writeFileSync(join(WORK, `${t.stage}_${t.body}_${t.name}_placed.png`), PNG.sync.write(t.placed));
        manifest.push({ sheet: sheetName, stage: t.stage, body: t.body, name: t.name, x: ox, y: oy, n });
      });
      writeFileSync(join(WORK, `${sheetName}.png`), PNG.sync.write(img));
    }
  }
  writeFileSync(join(WORK, 'manifest.json'), JSON.stringify(manifest, null, 1));
  console.log(`${manifest.length} tiles on ${new Set(manifest.map((m) => m.sheet)).size} sheets`);
}

const RAMP = HD_RAMP.map(rgb);
const lum = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;
/** Puts a refined part pixel on the HD palette: ink, skin ramp by lightness, or kept (horns, flames, leaves). */
function snapPart(px) {
  const [r, g, b] = px, L = lum(px);
  if (L < 40) return rgb(INK);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), sat = max ? (max - min) / max : 0;
  // Skin-ish: greenish-cyan with moderate saturation.
  const greenish = g >= r && g + 8 >= b && sat < 0.6;
  if (!greenish) return px;
  return RAMP.reduce((best, c) => (Math.abs(lum(c) - L) < Math.abs(lum(best) - L) ? c : best), RAMP[0]);
}

function extract() {
  const manifest = JSON.parse(readFileSync(join(WORK, 'manifest.json'), 'utf8'));
  const eyeBoxes = JSON.parse(readFileSync(join(HD, 'index.json'), 'utf8')).eyes;
  const sheets = {};
  for (const m of manifest) {
    const file = join(WORK, `${m.sheet}_hd.png`);
    if (!existsSync(file)) { console.log(`no refined sheet ${m.sheet}`); continue; }
    const sh = (sheets[m.sheet] ??= read(file));
    const placed = read(join(WORK, `${m.stage}_${m.body}_${m.name}_placed.png`));
    const hdF = read(join(HD, `${m.stage}_${m.body}.png`));
    const n = m.n, out = new PNG({ width: n, height: n });
    // Keep pixels near the placed part (2 px grown) that aren't background; on the body, only where the old part covered it.
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) if (op(placed, x + dx, y + dy)) { near = true; break; }
      if (!near) continue;
      if (op(hdF, x, y) && !op(placed, x, y)) continue;
      const e = eyeBoxes[m.stage][m.body];
      if ([e.L, e.R].some(([x0, y0, x1, y1]) => x >= x0 - 1 && x <= x1 + 1 && y >= y0 - 1 && y <= y1 + 1)) continue; // parts never cover the eyes
      const i = ((m.y + y) * sh.width + m.x + x) * 4;
      const px = [sh.data[i], sh.data[i + 1], sh.data[i + 2]];
      if (Math.abs(px[0] - BG[0]) + Math.abs(px[1] - BG[1]) + Math.abs(px[2] - BG[2]) < 30) continue;
      const c = snapPart(px), o = (y * n + x) * 4;
      out.data[o] = c[0]; out.data[o + 1] = c[1]; out.data[o + 2] = c[2]; out.data[o + 3] = 255;
    }
    // Over the body, keep only what joins the part's outside bits (ear roots, tail base): anything else
    // is old-layer face or belly the refine smudged, which would speckle the HD body.
    {
      const outside = new Uint8Array(n * n);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (op(out, x, y) && !op(hdF, x, y)) outside[y * n + x] = 1;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        if (!op(out, x, y) || !op(hdF, x, y)) continue;
        let near = false;
        for (let dy = -3; dy <= 3 && !near; dy++) for (let dx = -3; dx <= 3; dx++) { const a = x + dx, b = y + dy; if (a >= 0 && b >= 0 && a < n && b < n && outside[b * n + a]) { near = true; break; } }
        if (!near) out.data[(y * n + x) * 4 + 3] = 0;
      }
    }
    // Thin doubled outlines (2x-scaled 1 px lines): an ink pixel with no outside neighbour takes a neighbour's colour.
    {
      const inkC = rgb(INK), isInk = (x, y) => { const o = (y * n + x) * 4; return out.data[o + 3] && out.data[o] === inkC[0] && out.data[o + 1] === inkC[1] && out.data[o + 2] === inkC[2]; };
      const fix = [];
      for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
        if (!isInk(x, y)) continue;
        const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        if (nb.some(([dx, dy]) => !op(out, x + dx, y + dy) && !op(hdF, x + dx, y + dy))) continue; // real outer edge
        const src = nb.map(([dx, dy]) => [x + dx, y + dy]).find(([a, b]) => op(out, a, b) && !isInk(a, b));
        if (src) fix.push([x, y, src]);
      }
      for (const [x, y, [a, b]] of fix) out.data.copy(out.data, (y * n + x) * 4, (b * n + a) * 4, (b * n + a) * 4 + 4);
    }
    // Drop specks: keep connected pieces at least a fifth the size of the biggest.
    {
      const lab = new Int32Array(n * n).fill(-1), sizes = [];
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        if (!op(out, x, y) || lab[y * n + x] >= 0) continue;
        const id = sizes.length, q = [[x, y]]; lab[y * n + x] = id;
        for (let k = 0; k < q.length; k++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const a = q[k][0] + dx, b = q[k][1] + dy;
          if (op(out, a, b) && lab[b * n + a] < 0) { lab[b * n + a] = id; q.push([a, b]); }
        }
        sizes.push(q.length);
      }
      const big = Math.max(0, ...sizes);
      for (let k = 0; k < n * n; k++) if (lab[k] >= 0 && sizes[lab[k]] < big / 5) out.data[k * 4 + 3] = 0;
    }
    // A part that ended up floating (its mapping missed the body) slides over until it touches it.
    {
      let best = null;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        if (!op(out, x, y)) continue;
        for (let r = 0; r <= 24 && (!best || r < best.d); r++) {
          let hit = null;
          for (let dy = -r; dy <= r && !hit; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r && op(hdF, x + dx, y + dy)) { hit = [dx, dy]; break; }
          if (hit) { if (!best || r < best.d) best = { d: r, dx: hit[0], dy: hit[1] }; break; }
        }
      }
      if (best && best.d > 1) {
        const k = (best.d - 1) / best.d, mx = Math.round(best.dx * k), my = Math.round(best.dy * k), moved = new PNG({ width: n, height: n });
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (op(out, x, y)) { const tx = x + mx, ty = y + my; if (tx >= 0 && ty >= 0 && tx < n && ty < n) out.data.copy(moved.data, (ty * n + tx) * 4, (y * n + x) * 4, (y * n + x) * 4 + 4); }
        moved.data.copy(out.data);
      }
    }
    // Outline where the part sticks out past the body and has no dark edge yet.
    const ink = rgb(INK), edge = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (!op(out, x, y) || op(hdF, x, y)) continue;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !op(out, x + dx, y + dy) && !op(hdF, x + dx, y + dy))) {
        const o = (y * n + x) * 4;
        if (lum([out.data[o], out.data[o + 1], out.data[o + 2]]) > 70) edge.push(o);
      }
    }
    for (const o of edge) { out.data[o] = ink[0]; out.data[o + 1] = ink[1]; out.data[o + 2] = ink[2]; }
    const dir = join(OUT, m.stage, m.body);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${m.name}.png`), PNG.sync.write(out));
  }
  console.log('extracted');
}

// --- Eyes, drawn in code over the HD body's own eyes -------------------------------------------
const AMBER = ['#3A1C0E', '#6B3A12', '#A8621E', '#D9922E', '#F2C35A', '#FBE6A6'];
const PINK = ['#4A1830', '#8C2F5E', '#C8507F', '#EC86A8', '#F7B8CC', '#FDE3EC'];
function eyeLayer(hdF, eyes, kind) {
  const n = hdF.width, out = new PNG({ width: n, height: n });
  const get = (x, y) => hexAt(hdF.data, (y * n + x) * 4);
  const put = (x, y, h) => { if (x < 0 || y < 0 || x >= n || y >= n) return; const o = (y * n + x) * 4; [out.data[o], out.data[o + 1], out.data[o + 2]] = rgb(h); out.data[o + 3] = 255; };
  const blueIdx = (h) => EYE_BLUE.indexOf(h);
  for (const [side, box] of [['L', eyes.L], ['R', eyes.R]]) {
    const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    // Copy the eye as is, then change it.
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (op(hdF, x, y)) put(x, y, get(x, y));
    const skin = (() => { const c = {}; for (let y = y0 - 2; y <= y1 + 2; y++) for (let x = x0 - 2; x <= x1 + 2; x++) { if (x >= x0 && x <= x1 && y >= y0 && y <= y1) continue; const k = get(x, y); if (HD_RAMP.includes(k)) c[k] = (c[k] ?? 0) + 1; } return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] ?? HD_RAMP[5]; })();
    const recolor = (ramp) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = blueIdx(get(x, y)); if (i >= 0) put(x, y, ramp[i]); } };
    if (kind === 'odd' && side === 'L') recolor(AMBER);
    if (kind === 'cat') {
      recolor(AMBER.map((c, i) => (i < 2 ? '#2E3A12' : ['#5E7A1E', '#8DAA2E', '#C2D95A', '#E8F2A6'][i - 2] ?? c)));
      const pw = Math.max(1, Math.round(w / 8));
      for (let y = Math.round(y0 + h * 0.2); y <= Math.round(y1 - h * 0.2); y++) for (let x = Math.round(cx - pw / 2); x < Math.round(cx - pw / 2) + pw; x++) put(x, y, INK);
    }
    if (kind === 'heart') {
      recolor(PINK);
      // A white heart catchlight in the upper half.
      const s = Math.max(2, Math.round(w / 6)), hx = Math.round(cx - s), hy = Math.round(y0 + h * 0.3);
      const shape = ['.##.##.', '#######', '.#####.', '..###..', '...#...'];
      const k = Math.max(1, Math.round(s / 3));
      shape.forEach((row, yy) => [...row].forEach((ch, xx) => { if (ch === '#') for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) put(hx + xx * k + b, hy + yy * k + a, '#FDE3EC'); }));
    }
    if (kind === 'button') {
      // Small solid dark eyes with one dot of light.
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (op(hdF, x, y)) put(x, y, skin);
      const r = Math.max(2, Math.round(Math.min(w, h) * 0.28));
      for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.4) put(Math.round(cx + x), Math.round(cy + y), INK);
      put(Math.round(cx - r / 2), Math.round(cy - r / 2), '#F4FCFC');
    }
    if (kind === 'sleepy' || kind === 'almond') {
      // Lids: skin over the top (and for almond, the bottom) with an ink lid line.
      const top = Math.round(y0 + h * (kind === 'sleepy' ? 0.45 : 0.25)), bot = kind === 'almond' ? Math.round(y1 - h * 0.22) : y1 + 1;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (op(hdF, x, y) && (y < top || y > bot)) put(x, y, skin);
      for (let x = x0 + 1; x <= x1 - 1; x++) { put(x, top, INK); if (kind === 'almond') put(x, bot, INK); }
    }
    if (kind === 'lashes') {
      const t = Math.max(1, Math.round(w / 10)), outer = side === 'L' ? x0 : x1, dir = side === 'L' ? -1 : 1;
      for (let k = 0; k < 3; k++) for (let a = 0; a <= t * 2; a++) put(outer + dir * (a + k), y0 + Math.round(h * 0.15) + k * t * 2 - a, INK);
    }
    if (kind === 'sparkle') {
      const s = Math.max(1, Math.round(w / 9)), sx = Math.round(cx + w * 0.12), sy = Math.round(cy + h * 0.1);
      for (let k = -2 * s; k <= 2 * s; k++) { put(sx + k, sy, '#FFFFFF'); put(sx, sy + k, '#FFFFFF'); }
      put(Math.round(cx - w * 0.2), Math.round(cy - h * 0.25), '#FFFFFF');
    }
    if (kind === 'wide') {
      // Bigger whites: a white ring just inside the dark rim and a larger catchlight.
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const i = blueIdx(get(x, y));
        if (i >= 0 && i <= 1 && ((x - cx) / (w / 2)) ** 2 + ((y - cy) / (h / 2)) ** 2 > 0.45) put(x, y, '#F4FCFC');
      }
    }
  }
  return out;
}

function eyes() {
  const index = JSON.parse(readFileSync(join(HD, 'index.json'), 'utf8'));
  for (const stage of Object.keys(HD_STAGES)) for (const body of ['upright', 'fourlegged']) {
    const hdF = read(join(HD, `${stage}_${body}.png`)), e = index.eyes[stage][body], dir = join(OUT, stage, body);
    mkdirSync(dir, { recursive: true });
    for (const kind of ['almond', 'button', 'cat', 'heart', 'lashes', 'odd', 'sleepy', 'sparkle', 'wide']) writeFileSync(join(dir, `eyes_${kind}.png`), PNG.sync.write(eyeLayer(hdF, e, kind)));
    for (const [kind, name] of [['happy', 'eyes_happy'], ['asleep', 'eyes_asleep']]) {
      const closed = closeEyes(hdF, [e.L, e.R], kind), out = new PNG({ width: hdF.width, height: hdF.height });
      for (const [x0, y0, x1, y1] of [e.L, e.R]) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = (y * hdF.width + x) * 4; if (closed.data[i + 3]) closed.data.copy(out.data, i, i, i + 4); }
      writeFileSync(join(dir, `${name}.png`), PNG.sync.write(out));
    }
  }
  console.log('eyes drawn');
}

/** art/parts/index.json: what exists and the HD eye boxes (the API reads it). */
function writeIndex() {
  const hdIndex = JSON.parse(readFileSync(join(HD, 'index.json'), 'utf8')), parts = {};
  for (const stage of Object.keys(HD_STAGES)) for (const body of ['upright', 'fourlegged']) {
    const dir = join(OUT, stage, body);
    (parts[stage] ??= {})[body] = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)).sort() : [];
  }
  writeFileSync(join(OUT, 'index.json'), JSON.stringify({ note: 'Generated by tools/hd-parts.mjs. HD layers are full cells aligned to idle frame 0.', eyes: hdIndex.eyes, parts }, null, 1) + '\n');
}

const cmd = process.argv[2];
if (cmd === 'prep') prep();
else if (cmd === 'extract') { extract(); writeIndex(); }
else if (cmd === 'eyes') { eyes(); writeIndex(); }
else console.log('usage: node hd-parts.mjs prep|extract|eyes');
