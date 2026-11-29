// Builds the creature part layers the API composites into each creature's sprite.
// Run: npm run parts (from tools/), after adding or changing art in art/source/parts-raw.
//
// Input: PixelLab inpaint results in art/source/parts-raw, each a full cell drawn over idle frame 0
// of one stage and body: h_* (hatchling), j_* (juvenile), a_up_* / a_four_* (adult), a_eyes_* (adult).
// hf_* / jf_* are hatchling and juvenile ears and tails drawn on the four-legged body. Eye variants are drawn
// on the upright body and moved onto the four-legged one by eye position. A few eye variants are drawn in code.
//
// Output: art/parts/<stage>/<body>/<layer>_<option>.png (full cells, aligned to idle frame 0),
// and art/parts/index.json listing what exists.
import { readFileSync, readdirSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pngjs from 'pngjs';
import { handParts, EYE_COLOURS, EYE_ERASE, SKIN_FILL } from './hand-parts.mjs';
import { clean } from './clean-bodies.mjs';

const { PNG } = pngjs;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (f) => PNG.sync.read(readFileSync(join(root, 'art/source', f)));
const RAW = join(root, 'art/source/parts-raw');
const OUT = join(root, 'art/source/parts-16bit'); // legacy 16-bit layers; HD layers come from tools/hd-parts.mjs
const manifest = JSON.parse(readFileSync(join(root, 'art/playling-sprites-v1.json'), 'utf8'));
const CREATURE = manifest.creature_palette.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));

function crop(img, x, y, w, h) {
  const out = new PNG({ width: w, height: h });
  for (let yy = 0; yy < h; yy++) img.data.copy(out.data, yy * w * 4, ((y + yy) * img.width + x) * 4, ((y + yy) * img.width + x + w) * 4);
  return out;
}
const blank = (n) => new PNG({ width: n, height: n });

// Idle frame 0 of each stage and body (same crops as tools/build-sprites.mjs).
const FRAMES = {
  hatchling: { upright: crop(src('hatchling.png'), 0, 32, 32, 32), fourlegged: crop(src('hatchling.png'), 0, 64, 32, 32) },
  juvenile: { upright: crop(src('juvenile.png'), 0, 48, 48, 48), fourlegged: crop(src('juvenile.png'), 0, 144, 48, 48) },
  adult: { upright: crop(src('upright_adult.png'), 0, 64, 64, 64), fourlegged: crop(src('fourlegged_adult.png'), 0, 64, 64, 64) },
};
// Eye boxes [x0, y0, x1, y1] on idle frame 0, measured by hand (they match the inpaint masks).
const EYES = {
  hatchling: { upright: { L: [9, 9, 14, 13], R: [17, 9, 22, 13] }, fourlegged: { L: [9, 9, 15, 14], R: [17, 9, 23, 14] } },
  juvenile: { upright: { L: [15, 12, 23, 21], R: [26, 12, 34, 21] }, fourlegged: { L: [14, 12, 22, 20], R: [28, 12, 36, 20] } },
  adult: { upright: { L: [20, 13, 31, 25], R: [35, 13, 46, 25] }, fourlegged: { L: [18, 19, 29, 28], R: [35, 19, 47, 28] } },
};

const at = (img, x, y) => (x < 0 || y < 0 || x >= img.width || y >= img.height ? null : (y * img.width + x) * 4);
const opaque = (img, x, y) => { const i = at(img, x, y); return i !== null && img.data[i + 3] > 0; };

/** Silhouette numbers: top row, bottom row, head span and the body's right edge. */
function geom(img) {
  const rows = [];
  for (let y = 0; y < img.height; y++) {
    let l = -1, r = -1;
    for (let x = 0; x < img.width; x++) if (opaque(img, x, y)) { if (l < 0) l = x; r = x; }
    rows.push([l, r]);
  }
  const top = rows.findIndex((r) => r[0] >= 0);
  let bottom = rows.length - 1;
  while (rows[bottom][0] < 0) bottom--;
  const upper = rows.slice(top + 2, top + Math.round((bottom - top) * 0.55)).filter((r) => r[0] >= 0);
  const head = [Math.min(...upper.map((r) => r[0])), Math.max(...upper.map((r) => r[1]))];
  const lower = rows.slice(top + Math.round((bottom - top) * 0.6), bottom + 1).filter((r) => r[0] >= 0);
  return { top, bottom, head, right: Math.max(...lower.map((r) => r[1])) };
}

/** Snaps near-palette colours to the 25-colour creature palette, so palette swaps catch them. */
function snap(img) {
  for (let i = 0; i < img.data.length; i += 4) {
    if (!img.data[i + 3]) continue;
    img.data[i + 3] = 255;
    let best = null, bd = Infinity;
    for (const c of CREATURE) {
      const d = (c[0] - img.data[i]) ** 2 + (c[1] - img.data[i + 1]) ** 2 + (c[2] - img.data[i + 2]) ** 2;
      if (d < bd) { bd = d; best = c; }
    }
    if (bd < 30 ** 2) [img.data[i], img.data[i + 1], img.data[i + 2]] = best;
  }
  return img;
}

/** Drops pixels that are just the body underneath (the inpaint copies them back inside its mask). */
function stripBody(part, body) {
  for (let i = 0; i < part.data.length; i += 4) {
    if (part.data[i + 3] && body.data[i + 3] && part.data[i] === body.data[i] && part.data[i + 1] === body.data[i + 1] && part.data[i + 2] === body.data[i + 2]) part.data[i + 3] = 0;
  }
  return part;
}

function shift(img, dx, dy) {
  const out = blank(img.width);
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++) {
      const s = at(img, x, y), d = at(out, x + dx, y + dy);
      if (d !== null && img.data[s + 3]) img.data.copy(out.data, d, s, s + 4);
    }
  return out;
}

const center = ([x0, y0, x1, y1]) => [(x0 + x1) / 2, (y0 + y1) / 2];
function moveEyes(img, stage) {
  const a = EYES[stage].upright, b = EYES[stage].fourlegged, out = blank(img.width);
  for (const side of ['L', 'R']) {
    const [x0, y0, x1, y1] = a[side];
    const [cx, cy] = center(a[side]), [tx, ty] = center(b[side]);
    const dx = Math.round(tx - cx), dy = Math.round(ty - cy);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const s = at(img, x, y), d = at(out, x + dx, y + dy);
      if (d !== null && img.data[s + 3]) img.data.copy(out.data, d, s, s + 4);
    }
  }
  return out;
}

// --- Eye variants drawn in code (odd eyes for every stage, closed hatchling eyes) ---
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hexAt = (img, i) => '#' + [0, 1, 2].map((k) => img.data[i + k].toString(16).padStart(2, '0')).join('').toUpperCase();
/** A hand-drawn layer (tools/hand-parts.mjs): eye spots erased to skin first, then its pixels. */
function drawHand(frame, { pixels, erase }) {
  const out = blank(frame.width);
  const put = (x, y, h) => { const i = at(out, x, y); if (i === null) return; const [r, g, b] = rgb(h); out.data[i] = r; out.data[i + 1] = g; out.data[i + 2] = b; out.data[i + 3] = 255; };
  for (const [x0, y0, x1, y1] of erase) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = at(frame, x, y);
    if (i !== null && frame.data[i + 3] && EYE_COLOURS.has(hexAt(frame, i))) put(x, y, SKIN_FILL);
  }
  for (const [x, y, h] of pixels) put(x, y, h);
  return out;
}
/** Adds a dark outline round a part where it sticks out past the body (soft AI parts that blend in). */
function outline(part, frame) {
  const out = blank(part.width);
  part.data.copy(out.data);
  const [r, g, b] = rgb('#1F1724');
  for (let y = 0; y < part.height; y++) for (let x = 0; x < part.width; x++) {
    if (opaque(part, x, y) || opaque(frame, x, y)) continue;
    if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => opaque(part, x + dx, y + dy))) continue;
    const i = at(out, x, y);
    out.data[i] = r; out.data[i + 1] = g; out.data[i + 2] = b; out.data[i + 3] = 255;
  }
  return out;
}
const AMBER = { '#27457D': '#8C2F39', '#3C667B': '#8C2F39', '#5784A3': '#D9AC72', '#6195C1': '#D9AC72', '#9FBFE7': '#F1D6A3' };
/** The body's own eyes, recoloured inside the eye boxes. */
function recolorEyes(frame, boxes, map, sides = ['L', 'R']) {
  const out = blank(frame.width);
  for (const side of sides) {
    const [x0, y0, x1, y1] = boxes[side];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = at(frame, x, y);
      if (!frame.data[i + 3]) continue;
      const h = hexAt(frame, i);
      frame.data.copy(out.data, i, i, i + 4);
      if (map[h]) { const [r, g, b] = rgb(map[h]); out.data[i] = r; out.data[i + 1] = g; out.data[i + 2] = b; }
    }
  }
  return out;
}
/** Covers the eye boxes with skin and draws a closed-eye line: happy (^) or asleep (u). */
function closedEyes(frame, boxes, kind) {
  const out = blank(frame.width);
  const put = (x, y, h) => { const i = at(out, x, y); const [r, g, b] = rgb(h); out.data[i] = r; out.data[i + 1] = g; out.data[i + 2] = b; out.data[i + 3] = 255; };
  for (const side of ['L', 'R']) {
    const [x0, y0, x1, y1] = boxes[side];
    for (let y = y0 + 1; y <= y1 - 1; y++) for (let x = x0 + 1; x <= x1 - 1; x++) if (opaque(frame, x, y)) put(x, y, '#83D8B7');
    const ym = Math.round((y0 + y1) / 2), l = x0 + 1, r = x1 - 1;
    for (let x = l; x <= r; x++) {
      const edge = x === l || x === r;
      put(x, kind === 'happy' ? (edge ? ym + 1 : ym) : (edge ? ym : ym + 1), '#1F1724');
    }
  }
  return out;
}

// --- Build ---
rmSync(OUT, { recursive: true, force: true });
const index = {};
const save = (stage, body, name, img) => {
  // Ears and tails get the body's cleanup pass (ink outline where they stick out, palette-following
  // rims, the 6-step skin ramp, no speckle), so they match the cleaned bodies.
  if (/^(ears|tail)_/.test(name)) clean(img, { body: FRAMES[stage][body], rows: { 0: [EYES[stage][body].L, EYES[stage][body].R] } });
  const dir = join(OUT, stage, body);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name}.png`), PNG.sync.write(img));
  ((index[stage] ??= {})[body] ??= []).push(name);
};
const STAGE = { h: 'hatchling', j: 'juvenile', a: 'adult' };

for (const file of readdirSync(RAW).filter((f) => f.endsWith('.png')).sort()) {
  const name = file.slice(0, -4);
  // The 32 px inpaints for these came out muddy; tools/hand-parts.mjs draws them instead.
  if (['h_eyes_cat', 'h_eyes_heart', 'h_eyes_wide'].includes(name)) continue;
  const raw = PNG.sync.read(readFileSync(join(RAW, file)));
  let m;
  if ((m = name.match(/^([hj])_(ears|tail|eyes)_(\w+)$/))) {
    const stage = STAGE[m[1]], layer = m[2], part = `${layer}_${m[3]}`;
    const up = snap(layer === 'eyes' ? raw : stripBody(raw, FRAMES[stage].upright));
    save(stage, 'upright', part, up);
    // Eyes move across; ears and tails are drawn on the four-legged body itself (hf_* / jf_*).
    if (layer === 'eyes') save(stage, 'fourlegged', part, moveEyes(up, stage));
  } else if ((m = name.match(/^([hj])f_(ears|tail)_(\w+)$/))) {
    const stage = STAGE[m[1]];
    save(stage, 'fourlegged', `${m[2]}_${m[3]}`, snap(stripBody(raw, FRAMES[stage].fourlegged)));
  } else if ((m = name.match(/^a_(up|four)_(ears|tail)_(\w+)$/))) {
    const body = m[1] === 'up' ? 'upright' : 'fourlegged';
    save('adult', body, `${m[2]}_${m[3]}`, snap(stripBody(raw, FRAMES.adult[body])));
  } else if ((m = name.match(/^a_eyes_(\w+)$/))) {
    const up = snap(raw);
    save('adult', 'upright', `eyes_${m[1]}`, up);
    save('adult', 'fourlegged', `eyes_${m[1]}`, moveEyes(up, 'adult'));
  }
}

// The first adult parts (art/source/parts_adult_upright_south.png) were drawn on the south rotation frame.
{
  const sheet = src('parts_adult_upright_south.png');
  const rot = crop(src('upright_adult.png'), 0, 0, 64, 64), idle = FRAMES.adult.upright;
  const a = geom(rot), b = geom(idle);
  const dx = Math.round((b.head[0] + b.head[1] - a.head[0] - a.head[1]) / 2), dy = b.top - a.top;
  for (const [col, name] of [[0, 'eyes_happy'], [2, 'eyes_asleep'], [3, 'ears_round'], [4, 'ears_nub'], [5, 'tail_puff'], [6, 'tail_leaf']]) {
    const part = shift(crop(sheet, col * 64, 0, 64, 64), dx, dy);
    save('adult', 'upright', name, part);
    if (name.startsWith('eyes')) save('adult', 'fourlegged', name, moveEyes(part, 'adult'));
  }
}

// Eye variants made in code.
for (const stage of Object.keys(FRAMES)) {
  for (const body of ['upright', 'fourlegged']) {
    const f = FRAMES[stage][body], boxes = EYES[stage][body];
    // Odd eyes: the left one amber, the right one kept as is (the API wipes both spots before drawing eyes).
    const odd = recolorEyes(f, boxes, AMBER, ['L']), right = recolorEyes(f, boxes, {}, ['R']);
    for (let i = 0; i < odd.data.length; i += 4) if (right.data[i + 3]) right.data.copy(odd.data, i, i, i + 4);
    save(stage, body, 'eyes_odd', odd);
    if (stage === 'hatchling') {
      for (const [name, part] of Object.entries(handParts(body, manifest.creature_palette))) save(stage, body, name, drawHand(f, part));
      // These two are soft-edged and melt into the body at 32 px; an outline makes them read.
      for (const name of ['ears_floppy', 'tail_fluffy']) {
        const file = join(OUT, stage, body, `${name}.png`);
        save(stage, body, name, outline(PNG.sync.read(readFileSync(file)), f));
      }
      save(stage, body, 'eyes_happy', closedEyes(f, boxes, 'happy'));
      save(stage, body, 'eyes_asleep', closedEyes(f, boxes, 'asleep'));
    }
  }
}
for (const stage of Object.keys(index)) for (const body of Object.keys(index[stage])) index[stage][body] = [...new Set(index[stage][body])].sort();
// Every layer box an eye part may cover, so the API keeps patterns out of the eyes.
writeFileSync(join(OUT, 'index.json'), JSON.stringify({ note: 'Generated by tools/build-parts.mjs. Layers are full cells aligned to idle frame 0.', eyes: EYES, eyeErase: { colours: [...EYE_COLOURS], skin: SKIN_FILL, boxes: { hatchling: EYE_ERASE } }, parts: index }, null, 1) + '\n');
console.log(`Wrote ${Object.values(index).flatMap((b) => Object.values(b)).flat().length} part layers to ${OUT}`);
