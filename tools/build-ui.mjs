// Builds the Playling UI kit: 9-slice panels, buttons in 3 states, slots, bars, chips, tabs and toggles,
// drawn pixel by pixel to the style guide ("UI pixel style"): 1 px Ink 0 outline, wood frames with a
// top-left bevel, 2 px Ink 1 drop shadow, buttons with a 2 px darker bottom edge that goes away when pressed.
// Run: npm run ui (from tools/). Writes apps/mobile/assets/ui (pieces scaled x3 + index.ts) and
// art/previews/ui-kit.png. Icons are PixelLab art in art/source/icons, scaled here too.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pngjs from 'pngjs';

const { PNG } = pngjs;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'apps/mobile/assets/ui');
const K = 3; // dp per art pixel, the same as items and island objects

// Master palette (style guide), by ramp and index.
const P = {
  ink: ['#1F1724', '#3A2B3D', '#5C4655', '#8A7380', '#BFAEB3', '#F4EBE1'],
  wood: ['#2E1D1A', '#5A3524', '#8A5532', '#B47F4A', '#D9AC72', '#F1D6A3'],
  stone: ['#4A3F3C', '#6E605A', '#948378', '#B8A798', '#D9CBB8', '#F2E8D5'],
  ember: ['#4A1A26', '#8C2F39', '#C8504A', '#EC8460', '#F7B38A', '#FDE0C8'],
  gold: ['#5C3B14', '#966322', '#D19A2F', '#F0C64A', '#FBE48A', '#FFF6CC'],
  grass: ['#1F3B2D', '#2F5E3A', '#4A8A45', '#78B356', '#A9D46B', '#DCEFA1'],
};
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

class Canvas {
  constructor(w, h) { this.img = new PNG({ width: w, height: h }); this.w = w; this.h = h; }
  px(x, y, c) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || !c) return;
    const i = (y * this.w + x) * 4, [r, g, b] = rgb(c);
    this.img.data[i] = r; this.img.data[i + 1] = g; this.img.data[i + 2] = b; this.img.data[i + 3] = 255;
  }
  rect(x, y, w, h, c) { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) this.px(xx, yy, c); }
  clear(x, y) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.img.data[(y * this.w + x) * 4 + 3] = 0; }
}

/**
 * A framed box. rings: colours from the outside in (the first is the outline), with optional bevel colours
 * for the top/left side of each ring. Corners are cut by one pixel so boxes look rounded.
 * shadow: 2 px Ink 1 to the bottom right.
 */
function box(w, h, { rings, fill, shadow = false, edge = null }) {
  const sw = shadow ? 2 : 0;
  const c = new Canvas(w + sw, h + sw);
  if (shadow) { c.rect(2, 2, w, h, P.ink[1]); c.clear(2, h + 1); c.clear(w + 1, 2); c.clear(w + 1, h + 1); }
  c.rect(0, 0, w, h, fill);
  rings.forEach((ring, i) => {
    const [col, bevel] = Array.isArray(ring) ? ring : [ring, ring];
    for (let x = i; x < w - i; x++) { c.px(x, i, bevel); c.px(x, h - 1 - i, col); }
    for (let y = i; y < h - i; y++) { c.px(i, y, bevel); c.px(w - 1 - i, y, col); }
  });
  // A darker bottom edge inside the outline (buttons).
  if (edge) for (let k = 0; k < edge.size; k++) for (let x = 1; x < w - 1; x++) c.px(x, h - 2 - k, edge.color);
  // Cut corners: the outline steps in by one pixel.
  for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) c.clear(x, y);
  const o = rings[0] && (Array.isArray(rings[0]) ? rings[0][0] : rings[0]);
  for (const [x, y] of [[1, 1], [w - 2, 1], [1, h - 2], [w - 2, h - 2]]) c.px(x, y, o);
  return c;
}

const KIT = {};
/** Registers a 9-slice: the source box and the cap size (art px) on each side. */
function nine(name, canvas, cap, extra = {}) { KIT[name] = { canvas, cap, ...extra }; }

// Panels
const woodRings = [P.ink[0], [P.wood[1], P.wood[1]], [P.wood[3], P.wood[4]], [P.wood[1], P.wood[1]]];
nine('panel_wood', box(24, 24, { rings: woodRings, fill: P.wood[2], shadow: true }), [8, 10, 10, 8], { fill: P.wood[2], pad: 5 });
nine('panel_parchment', box(24, 24, { rings: [P.ink[0], [P.wood[1], P.wood[1]], [P.wood[3], P.wood[4]], [P.stone[3], P.stone[3]]], fill: P.stone[5], shadow: true }), [8, 10, 10, 8], { fill: P.stone[5], pad: 5 });
nine('panel_inset', box(16, 16, { rings: [P.ink[0], [P.ink[2], P.ink[0]]], fill: P.ink[1] }), [4, 4, 4, 4], { fill: P.ink[1], pad: 3 });

// Buttons: primary gold, secondary wood, destructive ember; normal / pressed / disabled.
const BUTTONS = {
  gold: { face: P.gold[3], light: P.gold[4], edge: P.gold[1] },
  wood: { face: P.wood[3], light: P.wood[4], edge: P.wood[1] },
  ember: { face: P.ember[2], light: P.ember[3], edge: P.ember[1] },
};
for (const [kind, c] of Object.entries(BUTTONS)) {
  nine(`button_${kind}`, box(16, 16, { rings: [P.ink[0], [c.face, c.light]], fill: c.face, edge: { size: 2, color: c.edge } }), [4, 4, 5, 4], { fill: c.face, pad: 2 });
  // Pressed: the face moves down 1 px and the bottom edge goes away.
  const pressed = new Canvas(16, 16);
  const face = box(16, 15, { rings: [P.ink[0], [c.face, c.edge]], fill: c.face });
  face.img.data.copy(pressed.img.data, 16 * 4, 0, face.img.data.length);
  nine(`button_${kind}_pressed`, pressed, [4, 4, 5, 4], { fill: c.face, pad: 2 });
}
nine('button_disabled', box(16, 16, { rings: [P.ink[2], [P.ink[4], P.ink[4]]], fill: P.ink[4], edge: { size: 2, color: P.ink[3] } }), [4, 4, 5, 4], { fill: P.ink[4], pad: 2 });

// Item slots
nine('slot', box(20, 20, { rings: [P.ink[0], [P.wood[3], P.wood[1]], [P.ink[0], P.ink[0]]], fill: P.ink[1] }), [5, 5, 5, 5], { fill: P.ink[1], pad: 3 });
nine('slot_selected', box(20, 20, { rings: [P.ink[0], [P.gold[3], P.gold[4]], [P.gold[1], P.gold[1]]], fill: P.ink[1] }), [5, 5, 5, 5], { fill: P.ink[1], pad: 3 });
nine('slot_gilded', box(20, 20, { rings: [P.ink[0], [P.gold[3], P.gold[5]], [P.gold[1], P.gold[1]]], fill: P.gold[0] }), [5, 5, 5, 5], { fill: P.gold[0], pad: 3 });

// Progress bar track and fills (fills are flat with a 1 px light top line)
nine('bar_track', box(10, 8, { rings: [P.ink[0]], fill: P.ink[1] }), [3, 3, 3, 3], { fill: P.ink[1], pad: 1 });
for (const [n, ramp] of [['gold', P.gold], ['mint', ['#2F6A5E', '#4A9A7E', '#7CC79A', '#83D8B7', '#B5E6B8', '#E8F8DC']], ['ember', P.ember]]) {
  const f = new Canvas(4, 4); f.rect(0, 0, 4, 4, ramp[3]); f.rect(0, 0, 4, 1, ramp[4]); f.rect(0, 3, 4, 1, ramp[2]);
  nine(`bar_${n}`, f, [1, 1, 1, 1], { fill: ramp[3], pad: 0 });
}

// Chips and tabs
nine('chip', box(12, 10, { rings: [P.ink[0], [P.wood[1], P.wood[3]]], fill: P.wood[1] }), [3, 3, 3, 3], { fill: P.wood[1], pad: 2 });
nine('chip_on', box(12, 10, { rings: [P.ink[0], [P.gold[1], P.gold[4]]], fill: P.gold[2] }), [3, 3, 3, 3], { fill: P.gold[2], pad: 2 });
nine('tab', box(16, 14, { rings: [P.ink[0], [P.wood[1], P.wood[3]]], fill: P.wood[2] }), [4, 4, 4, 4], { fill: P.wood[2], pad: 2 });
nine('tab_on', box(16, 14, { rings: [P.ink[0], [P.wood[3], P.wood[4]]], fill: P.stone[5] }), [4, 4, 4, 4], { fill: P.stone[5], pad: 2 });

// Toggle (whole images, not slices): a track with a knob.
function toggle(on) {
  const c = box(22, 12, { rings: [P.ink[0]], fill: on ? P.grass[3] : P.ink[2] });
  const kx = on ? 11 : 1;
  const knob = box(10, 10, { rings: [P.ink[0], [P.stone[3], P.stone[5]]], fill: P.stone[4] });
  for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) {
    const s = (y * 10 + x) * 4; if (!knob.img.data[s + 3]) continue;
    knob.img.data.copy(c.img.data, ((y + 1) * c.w + kx + x) * 4, s, s + 4);
  }
  return c;
}

// --- Write ---
const scale = (img, k) => {
  const out = new PNG({ width: img.width * k, height: img.height * k });
  for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++) {
    const s = ((Math.floor(y / k)) * img.width + Math.floor(x / k)) * 4;
    img.data.copy(out.data, (y * out.width + x) * 4, s, s + 4);
  }
  return out;
};
const crop = (img, x, y, w, h) => {
  const out = new PNG({ width: w, height: h });
  for (let yy = 0; yy < h; yy++) img.data.copy(out.data, yy * w * 4, ((y + yy) * img.width + x) * 4, ((y + yy) * img.width + x + w) * 4);
  return out;
};
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const write = (rel, img) => { mkdirSync(dirname(join(OUT, rel)), { recursive: true }); writeFileSync(join(OUT, rel), PNG.sync.write(img)); };

const lines = ['// Generated by tools/build-ui.mjs. Do not edit.', `export const UI_SCALE = ${K};`, 'export interface Slice { cap: [number, number, number, number]; fill: string; pad: number; pieces: Record<string, number> }', 'export const slices: Record<string, Slice> = {'];
for (const [name, { canvas, cap, fill, pad }] of Object.entries(KIT)) {
  const img = canvas.img, [l, r, b, t] = [cap[0], cap[1], cap[2], cap[3]];
  // cap order: [left, right, bottom, top] in art px. Edges are 1 px strips, stretched by the app.
  const W = img.width, H = img.height, mx = l, my = t;
  const pieces = {
    tl: crop(img, 0, 0, l, t), t: crop(img, mx, 0, 1, t), tr: crop(img, W - r, 0, r, t),
    l: crop(img, 0, my, l, 1), r: crop(img, W - r, my, r, 1),
    bl: crop(img, 0, H - b, l, b), b: crop(img, mx, H - b, 1, b), br: crop(img, W - r, H - b, r, b),
  };
  lines.push(`  ${name}: { cap: [${l}, ${r}, ${b}, ${t}], fill: '${fill}', pad: ${pad}, pieces: {`);
  for (const [p, piece] of Object.entries(pieces)) {
    write(`${name}/${p}.png`, scale(piece, K));
    lines.push(`    ${p}: require('./${name}/${p}.png'),`);
  }
  lines.push('  } },');
}
lines.push('};');
lines.push('export const toggles = {');
for (const on of [true, false]) { write(`toggle_${on ? 'on' : 'off'}.png`, scale(toggle(on).img, K)); lines.push(`  ${on ? 'on' : 'off'}: require('./toggle_${on ? 'on' : 'off'}.png'),`); }
lines.push('};', 'export const TOGGLE_SIZE: [number, number] = [22, 12];');

// Icons: HD PixelLab art in art/source/icons-hd (24 x 24), scaled x2 (the same 48 px on screen as the
// 16-bit 16 x 16 icons at x3, which stay in art/source/icons).
const iconDir = join(root, 'art/source/icons-hd');
const icons = existsSync(iconDir) ? readdirSync(iconDir).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)).sort() : [];
lines.push('export const icons: Record<string, number> = {');
for (const n of icons) { write(`icons/${n}.png`, scale(PNG.sync.read(readFileSync(join(iconDir, `${n}.png`))), 2)); lines.push(`  ${n}: require('./icons/${n}.png'),`); }
lines.push('};');
writeFileSync(join(OUT, 'index.ts'), lines.join('\n') + '\n');

// Preview: every slice drawn at a few sizes, toggles and icons, at 3x.
{
  const blocks = Object.entries(KIT).map(([name, { canvas }]) => canvas.img);
  const pv = new Canvas(16 + 10 * 34, 20 + Math.ceil(blocks.length / 10) * 36 + 30 + Math.ceil(icons.length / 16) * 20);
  pv.rect(0, 0, pv.w, pv.h, P.ink[1]);
  const blit = (img, ox, oy) => { for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) { const s = (y * img.width + x) * 4; if (img.data[s + 3]) img.data.copy(pv.img.data, ((oy + y) * pv.w + ox + x) * 4, s, s + 4); } };
  blocks.forEach((img, i) => blit(img, 8 + (i % 10) * 34, 10 + Math.floor(i / 10) * 36));
  const ty = 10 + Math.ceil(blocks.length / 10) * 36;
  blit(toggle(true).img, 8, ty); blit(toggle(false).img, 40, ty);
  icons.forEach((n, i) => blit(PNG.sync.read(readFileSync(join(iconDir, `${n}.png`))), 8 + (i % 16) * 20, ty + 24 + Math.floor(i / 16) * 20));
  writeFileSync(join(root, 'art/previews/ui-kit.png'), PNG.sync.write(scale(pv.img, 3)));
}
console.log(`Wrote ${Object.keys(KIT).length} 9-slices, 2 toggles and ${icons.length} icons to ${OUT}`);
