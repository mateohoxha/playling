// Builds the app's creature sprites from the PixelLab masters in art/source.
// Run: npm run sprites (from tools/), after changing art or palettes.
//
// - Palette swap: every pixel in the master's "skin" ramp is moved to the
//   palette's hue, saturation and lightness (data/palettes.json). Outline,
//   eyes, blush, mouth and highlights stay as drawn.
// - Scale: sheets are scaled up with nearest neighbour so the app never has
//   to smooth pixel art.
// - Egg: a small egg drawn here in the creature palette, until a PixelLab one
//   replaces it.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pngjs from 'pngjs';

const { PNG } = pngjs;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'apps/mobile/assets/sprites');
const SCALE = 6; // a 32 px hatchling cell becomes 192 px, shown at 192 dp

const palettes = JSON.parse(readFileSync(join(root, 'data/palettes.json'), 'utf8'));
const SKIN = new Set(palettes.master_skin_ramp.map((h) => h.toUpperCase()));

const hex = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360;
  if (s === 0) return [l, l, l].map((v) => Math.round(v * 255));
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255));
}
const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** Maps one master skin colour to a palette. */
function swap([r, g, b], pal) {
  if (pal.id === palettes.master_palette) return [r, g, b];
  const [h, s, l] = rgbToHsl(r, g, b);
  const offset = h - palettes.master_hue; // keeps the ramp's own hue shifts (bluer shades)
  // A palette can bend hue with lightness: darks go to hue_dark, lights to hue.
  const bend = pal.hue_dark === undefined ? 0 : ((pal.hue - pal.hue_dark + 540) % 360) - 180; // shortest way round
  const hue = pal.hue_dark === undefined ? pal.hue : pal.hue_dark + bend * l;
  return hslToRgb(hue + offset * 0.6, clamp01(s * (pal.sat ?? 1)), clamp01(l + (pal.light ?? 0)));
}

function recolor(src, pal) {
  const img = new PNG({ width: src.width, height: src.height });
  for (let i = 0; i < src.data.length; i += 4) {
    let px = [src.data[i], src.data[i + 1], src.data[i + 2]];
    if (src.data[i + 3] && SKIN.has(hex(...px))) px = swap(px, pal);
    img.data[i] = px[0]; img.data[i + 1] = px[1]; img.data[i + 2] = px[2]; img.data[i + 3] = src.data[i + 3];
  }
  return img;
}

function scale(src, k) {
  const img = new PNG({ width: src.width * k, height: src.height * k });
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++) {
      const s = (Math.floor(y / k) * src.width + Math.floor(x / k)) * 4, d = (y * img.width + x) * 4;
      src.data.copy(img.data, d, s, s + 4);
    }
  return img;
}

function drawEgg() {
  // 20 x 24 egg: outline, cream shell, mint spots, soft shade on the right.
  const W = 20, H = 24, img = new PNG({ width: W, height: H });
  const put = (x, y, c) => {
    const n = parseInt(c.slice(1), 16), i = (y * W + x) * 4;
    img.data[i] = n >> 16; img.data[i + 1] = (n >> 8) & 255; img.data[i + 2] = n & 255; img.data[i + 3] = 255;
  };
  const inside = (x, y) => {
    const cx = 9.5, cy = 13.5, rx = 8.6, ry = y < cy ? 11.2 : 9.3; // pointier on top
    const w = rx * (y < cy ? 0.82 + 0.18 * ((y - (cy - ry)) / ry) : 1);
    return ((x - cx) / w) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  };
  const spots = [[6, 8], [7, 8], [6, 9], [12, 12], [13, 12], [12, 13], [13, 13], [5, 16], [6, 16], [10, 19], [11, 19], [14, 17]];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!inside(x, y)) continue;
      const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
      if (edge) { put(x, y, '#1F1724'); continue; }
      let c = '#F4FCFC';
      if (x >= 13 || y >= 19) c = '#C2F5E3';
      if ((x >= 15 && y >= 8) || (y >= 20 && x >= 10)) c = '#97D6D2';
      if (spots.some(([sx, sy]) => sx === x && sy === y)) c = x >= 12 ? '#71C3B9' : '#83D8B7';
      if ((x === 5 && y >= 5 && y <= 6) || (x === 4 && y >= 7 && y <= 9)) c = '#FFFFFF';
      put(x, y, c);
    }
  return img;
}

const write = (p, img) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, PNG.sync.write(img)); };

/** Copies a rectangle out of a sheet (rows of equal cells). */
function crop(src, x, y, w, h) {
  const img = new PNG({ width: w, height: h });
  for (let yy = 0; yy < h; yy++) src.data.copy(img.data, yy * w * 4, ((y + yy) * src.width + x) * 4, ((y + yy) * src.width + x + w) * 4);
  return img;
}
/** Stacks images vertically (all the same width). */
function stack(imgs) {
  const w = Math.max(...imgs.map((i) => i.width)), h = imgs.reduce((s, i) => s + i.height, 0);
  const img = new PNG({ width: w, height: h });
  let y = 0;
  for (const i of imgs) { for (let yy = 0; yy < i.height; yy++) i.data.copy(img.data, ((y + yy) * w) * 4, yy * i.width * 4, (yy + 1) * i.width * 4); y += i.height; }
  return img;
}
const idx = (dir, entries) =>
  writeFileSync(join(dir, 'index.ts'), '// Generated by tools/build-sprites.mjs. Do not edit.\n' + entries + '\n');

const hatchling = PNG.sync.read(readFileSync(join(root, 'art/source/hatchling.png')));
const preview = new PNG({ width: 32 * 6 * 2, height: 32 * 4 * 2 }); // 6 x 4 grid of south-facing upright + four-legged
for (const [n, pal] of palettes.palettes.entries()) {
  const sheet = recolor(hatchling, pal);
  write(join(out, 'hatchling', `${pal.id}.png`), scale(sheet, SCALE));
  for (const [k, col] of [[0, 0], [1, 8]]) {
    const ox = (n % 6) * 64 + k * 32, oy = Math.floor(n / 6) * 32 * 2;
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const s = (y * sheet.width + col * 32 + x) * 4, d = ((oy + y) * preview.width + ox + x) * 4;
      sheet.data.copy(preview.data, d, s, s + 4);
    }
  }
}
write(join(out, 'egg.png'), scale(drawEgg(), SCALE));

// Juvenile and Adult: idle rows per body, plus the Adult's happy and sleepy emotes, in every palette.
// Scales: Hatchling 32 px x 6, Juvenile 48 px x 5, Adult 64 px x 4, so the creature looks bigger as it grows.
const read = (f) => PNG.sync.read(readFileSync(join(root, 'art/source', f)));
const juvenile = read('juvenile.png'), uprightAdult = read('upright_adult.png'), fourAdult = read('fourlegged_adult.png'), emotes = read('adult_emotes.png');
const STAGES = {
  juvenile: { scale: 5, cell: 48, sheets: { upright: crop(juvenile, 0, 48, 4 * 48, 48), fourlegged: crop(juvenile, 0, 144, 8 * 48, 48) } },
  adult: { scale: 4, cell: 64, sheets: { upright: crop(uprightAdult, 0, 64, 4 * 64, 64), fourlegged: crop(fourAdult, 0, 64, 8 * 64, 64) } },
  emotes: { scale: 4, cell: 80, sheets: { upright: stack([crop(emotes, 0, 0, 720, 80), crop(emotes, 0, 80, 720, 80)]), fourlegged: stack([crop(emotes, 0, 160, 720, 80), crop(emotes, 0, 240, 720, 80)]) } },
};
for (const [stage, def] of Object.entries(STAGES)) {
  const lines = [`export const SCALE = ${def.scale};`, `export const CELL = ${def.cell};`, 'export const sheets: Record<string, Record<string, number>> = {'];
  for (const [body, sheet] of Object.entries(def.sheets)) {
    lines.push(`  ${body}: {`);
    for (const pal of palettes.palettes) {
      write(join(out, stage, body, `${pal.id}.png`), scale(recolor(sheet, pal), def.scale));
      lines.push(`    ${pal.id}: require('./${body}/${pal.id}.png'),`);
    }
    lines.push('  },');
  }
  lines.push('};', `export const SIZES: Record<string, [number, number]> = { ${Object.entries(def.sheets).map(([b, sh]) => `${b}: [${sh.width * def.scale}, ${sh.height * def.scale}]`).join(', ')} };`);
  idx(join(out, stage), lines.join('\n'));
}

// Gilded items: a gold ramp by lightness, outline kept, brightest pixels lifted to a shine.
// Only genre items can be gilded (docs/growth-rules.md section 10), stored as <id>_gilded.
const GOLD = ['#4A2C0E', '#7A4F17', '#9C6A1E', '#C98F2E', '#E8B04A', '#F6D67A', '#FFF3C4'].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
function gild(src) {
  const img = new PNG({ width: src.width, height: src.height });
  src.data.copy(img.data);
  const lum = (i) => (0.299 * src.data[i] + 0.587 * src.data[i + 1] + 0.114 * src.data[i + 2]) / 255;
  let lo = 1, hi = 0;
  for (let i = 0; i < src.data.length; i += 4) if (src.data[i + 3] && lum(i) > 0.16) { lo = Math.min(lo, lum(i)); hi = Math.max(hi, lum(i)); }
  for (let i = 0; i < src.data.length; i += 4) {
    if (!src.data[i + 3]) continue;
    const l = lum(i);
    if (l <= 0.16) continue; // outline
    const t = hi > lo ? (l - lo) / (hi - lo) : 0.5;
    const c = GOLD[Math.min(GOLD.length - 1, 1 + Math.floor(t * (GOLD.length - 1)))];
    img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2];
  }
  return img;
}
const genreItemIds = new Set(Object.values(JSON.parse(readFileSync(join(root, 'data/items.json'), 'utf8')).genre_items).flat().map((i) => i.id));

// Items and island objects (PixelLab, art/source/objects), scaled x3 so phones never smooth them.
const OBJ_SCALE = 3;
const objDir = join(root, 'art/source/objects');
const listPng = (dir) => readdirSync(dir).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)).sort();
for (const [name, dir] of [['items', join(objDir, 'items')], ['world', objDir]]) {
  const names = listPng(dir);
  const lines = [`export const SCALE = ${OBJ_SCALE};`, 'export const art: Record<string, { src: number; w: number; h: number }> = {'];
  for (const n of names) {
    const img = PNG.sync.read(readFileSync(join(dir, `${n}.png`)));
    write(join(out, name, `${n}.png`), scale(img, OBJ_SCALE));
    lines.push(`  ${n}: { src: require('./${n}.png'), w: ${img.width}, h: ${img.height} },`);
    if (name === 'items' && genreItemIds.has(n)) {
      write(join(out, name, `${n}_gilded.png`), scale(gild(img), OBJ_SCALE));
      lines.push(`  ${n}_gilded: { src: require('./${n}_gilded.png'), w: ${img.width}, h: ${img.height} },`);
    }
  }
  lines.push('};');
  idx(join(out, name), lines.join('\n'));
}
// Static requires so Metro bundles every palette.
writeFileSync(
  join(out, 'hatchling', 'index.ts'),
  '// Generated by tools/build-sprites.mjs. Do not edit.\n' +
    `export const HATCHLING_SCALE = ${SCALE};\n` +
    'export const hatchlingSheets: Record<string, number> = {\n' +
    palettes.palettes.map((p) => `  ${p.id}: require('./${p.id}.png'),`).join('\n') +
    '\n};\n',
);
write(join(root, 'art/previews/hatchling-palettes.png'), scale(preview, 2));
console.log(`Wrote creature sheets for ${palettes.palettes.length} palettes, items, island objects, egg and preview to ${out}`);
