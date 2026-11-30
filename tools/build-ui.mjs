// Builds the Playling UI kit: 9-slice panels, buttons in 3 states, slots, bars, chips, tabs and toggles,
// drawn pixel by pixel to the style guide ("UI pixel style"): 1 px Ink 0 outline, wood frames with a
// top-left bevel, 2 px Ink 1 drop shadow, buttons with a 2 px darker bottom edge that goes away when pressed.
// Run: npm run ui (from tools/). Writes apps/mobile/assets/ui (pieces scaled x3 + index.ts) and
// art/previews/ui-kit.png. Icons are PixelLab art in art/source/icons-hd, scaled here too.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pngjs from 'pngjs';

const { PNG } = pngjs;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'apps/mobile/assets/ui');
const K = 2; // dp per kit pixel: the HD kit is drawn on a 2 dp grid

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

// --- HD kit -------------------------------------------------------------------------------------
// Drawn on a 2 dp grid (half the old 3 dp pixel), so frames match the HD art: 1 px ink outlines,
// wood rims with grain and a top-left bevel, brass corner rivets, gradient button faces, and tiled
// textures inside panels. Caps stay the same size on screen as the 16-bit kit.

/** Colour helpers. */
const mix = (a, b, t) => { const [r1, g1, b1] = rgb(a), [r2, g2, b2] = rgb(b); return '#' + [r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t].map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''); };
const hash = (x, y, k) => { let h = (x * 374761393 + y * 668265263 + k * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/**
 * A framed box on the HD grid.
 * outline: 1 px colour; rim: { w, base, light, dark, grain } (a frame band with a bevel: lighter top/left,
 * darker bottom/right, grain lines along its length); inner: 1 px line inside the rim; fill: colour or a
 * function (x, y) -> colour; rivets: colour of 2x2 studs in the rim corners; shadow: px of Ink 1 drop shadow;
 * edge: { size, color } darker bottom band (buttons). Corners are rounded by 2 steps.
 */
function hdBox(w, h, { outline = P.ink[0], rim = null, inner = null, fill, rivets = null, shadow = 0, edge = null }) {
  const c = new Canvas(w + shadow, h + shadow);
  const round = (x, y, W, H) => { const cx = Math.min(x, W - 1 - x), cy = Math.min(y, H - 1 - y); return cx + cy < 2; };
  if (shadow) for (let y = shadow; y < h + shadow; y++) for (let x = shadow; x < w + shadow; x++) if (!round(x - shadow, y - shadow, w, h)) c.px(x, y, P.ink[1]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (round(x, y, w, h)) { c.clear(x, y); continue; }
    const d = Math.min(x, y, w - 1 - x, h - 1 - y); // distance from the outside edge
    let col;
    if (d === 0) col = outline;
    else if (rim && d <= rim.w) {
      const topLeft = d === 1 ? x < w - 1 - x || y < h - 1 - y : false;
      const along = x === d || x === w - 1 - d ? y : x; // position along the band, for grain
      const across = d;
      const lit = (y === d && x >= d && x <= w - 1 - d) || (x === d && y >= d && y <= h - 1 - d);
      const shade = (y === h - 1 - d) || (x === w - 1 - d);
      col = rim.base;
      if (rim.grain && (across + Math.floor(along / 7)) % 3 === 0) col = mix(rim.base, rim.dark, 0.35);
      if (across === 1 && lit) col = rim.light;
      if (across === rim.w && shade) col = rim.dark;
      void topLeft;
    } else if (inner && d === (rim ? rim.w : 0) + 1) col = inner;
    else col = typeof fill === 'function' ? fill(x, y) : fill;
    c.px(x, y, col);
  }
  if (edge) for (let k = 0; k < edge.size; k++) for (let x = 1; x < w - 1; x++) if (!round(x, h - 2 - k, w, h)) c.px(x, h - 2 - k, edge.color);
  if (rivets && rim) {
    const o = Math.max(1, Math.floor(rim.w / 2));
    for (const [x, y] of [[o, o], [w - 2 - o, o], [o, h - 2 - o], [w - 2 - o, h - 2 - o]]) {
      c.px(x, y, rivets[2]); c.px(x + 1, y, rivets[1]); c.px(x, y + 1, rivets[1]); c.px(x + 1, y + 1, rivets[0]);
    }
  }
  return c;
}

/** A small seamless texture, for panel middles. */
function tile(w, h, f) { const c = new Canvas(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) c.px(x, y, f(x, y)); return c; }
const woodGrain = (x, y) => {
  const band = Math.floor((y + Math.round(Math.sin(x / 9) * 1.2)) / 3);
  const t = hash(0, band, 3) * 0.5 + (hash(x >> 3, band, 5) < 0.12 ? 0.35 : 0);
  return mix(P.wood[2], P.wood[1], Math.min(0.55, t * 0.6));
};
const parchment = (x, y) => (hash(x, y, 9) < 0.07 ? P.stone[4] : hash(x, y, 11) < 0.04 ? mix(P.stone[5], P.wood[4], 0.4) : P.stone[5]);

const KIT = {};
/** Registers a 9-slice: the source box, cap size (HD px) [left, right, bottom, top], fill and an optional middle tile. */
function nine(name, canvas, cap, extra = {}) { KIT[name] = { canvas, cap, ...extra }; }

const WOOD_RIM = { w: 4, base: P.wood[2], light: P.wood[4], dark: P.wood[0], grain: true };
const BRASS = [P.gold[1], P.gold[3], P.gold[5]];

// Panels (wood with a grain tile, parchment with a speckle tile, dark inset)
nine('panel_wood', hdBox(36, 36, { rim: WOOD_RIM, inner: P.wood[0], fill: P.wood[2], rivets: BRASS, shadow: 3 }), [12, 15, 15, 12], { fill: P.wood[2], pad: 7, tile: tile(48, 24, woodGrain) });
nine('panel_parchment', hdBox(36, 36, { rim: WOOD_RIM, inner: P.stone[3], fill: P.stone[5], rivets: BRASS, shadow: 3 }), [12, 15, 15, 12], { fill: P.stone[5], pad: 7, tile: tile(24, 24, parchment) });
nine('panel_inset', hdBox(24, 24, { rim: { w: 1, base: P.ink[0], light: P.ink[0], dark: P.ink[2] }, fill: P.ink[1] }), [6, 6, 6, 6], { fill: P.ink[1], pad: 4 });

// Buttons: a vertical gradient face, gloss line, darker bottom edge; pressed sinks 2 px; disabled is flat.
const BUTTONS = {
  gold: { top: P.gold[4], mid: P.gold[3], low: P.gold[2], gloss: P.gold[5], edge: P.gold[1] },
  wood: { top: P.wood[4], mid: P.wood[3], low: P.wood[2], gloss: P.wood[5], edge: P.wood[1] },
  ember: { top: P.ember[3], mid: P.ember[2], low: mix(P.ember[2], P.ember[1], 0.5), gloss: P.ember[4], edge: P.ember[1] },
};
for (const [kind, c] of Object.entries(BUTTONS)) {
  const face = (H) => (x, y) => (y <= 2 ? (y === 2 ? c.gloss : c.top) : y < H * 0.55 ? c.mid : c.low);
  nine(`button_${kind}`, hdBox(24, 24, { fill: face(24), edge: { size: 3, color: c.edge } }), [6, 6, 7, 6], { fill: c.mid, pad: 3 });
  const pressed = new Canvas(24, 24), sunk = hdBox(24, 22, { fill: (x, y) => (y < 11 ? c.mid : c.low) });
  sunk.img.data.copy(pressed.img.data, 24 * 2 * 4, 0, sunk.img.data.length);
  nine(`button_${kind}_pressed`, pressed, [6, 6, 7, 6], { fill: c.mid, pad: 3 });
}
nine('button_disabled', hdBox(24, 24, { outline: P.ink[2], fill: P.ink[4], edge: { size: 3, color: P.ink[3] } }), [6, 6, 7, 6], { fill: P.ink[4], pad: 3 });

// Item slots
const slotRim = (light, base, dark) => ({ w: 2, base, light, dark });
nine('slot', hdBox(30, 30, { rim: slotRim(P.wood[4], P.wood[2], P.wood[0]), inner: P.ink[0], fill: P.ink[1] }), [8, 8, 8, 8], { fill: P.ink[1], pad: 4 });
nine('slot_selected', hdBox(30, 30, { rim: slotRim(P.gold[5], P.gold[3], P.gold[1]), inner: P.ink[0], fill: P.ink[1] }), [8, 8, 8, 8], { fill: P.ink[1], pad: 4 });
nine('slot_gilded', hdBox(30, 30, { rim: slotRim(P.gold[5], P.gold[4], P.gold[2]), inner: P.gold[1], fill: P.gold[0] }), [8, 8, 8, 8], { fill: P.gold[0], pad: 4 });

// Progress bar track and fills: rounded, with a light top line and a darker bottom line.
nine('bar_track', hdBox(14, 12, { fill: (x, y) => (y === 1 ? P.ink[0] : P.ink[1]) }), [4, 4, 4, 4], { fill: P.ink[1], pad: 1 });
for (const [n, ramp] of [['gold', P.gold], ['mint', ['#2F6A5E', '#4A9A7E', '#7CC79A', '#83D8B7', '#B5E6B8', '#E8F8DC']], ['ember', P.ember]]) {
  const f = new Canvas(6, 6); f.rect(0, 0, 6, 6, ramp[3]); f.rect(0, 0, 6, 1, ramp[5]); f.rect(0, 1, 6, 1, ramp[4]); f.rect(0, 5, 6, 1, ramp[2]);
  nine(`bar_${n}`, f, [2, 2, 2, 2], { fill: ramp[3], pad: 0 });
}

// Chips and tabs
nine('chip', hdBox(18, 15, { rim: { w: 1, base: P.wood[1], light: P.wood[3], dark: P.wood[0] }, fill: P.wood[1] }), [5, 5, 5, 5], { fill: P.wood[1], pad: 3 });
nine('chip_on', hdBox(18, 15, { rim: { w: 1, base: P.gold[2], light: P.gold[5], dark: P.gold[1] }, fill: (x, y) => (y < 7 ? P.gold[3] : P.gold[2]) }), [5, 5, 5, 5], { fill: P.gold[2], pad: 3 });
nine('tab', hdBox(24, 21, { rim: { w: 2, base: P.wood[2], light: P.wood[3], dark: P.wood[0] }, fill: P.wood[2] }), [6, 6, 6, 6], { fill: P.wood[2], pad: 3 });
nine('tab_on', hdBox(24, 21, { rim: { w: 2, base: P.wood[3], light: P.wood[5], dark: P.wood[1] }, fill: P.stone[5] }), [6, 6, 6, 6], { fill: P.stone[5], pad: 3 });

// Toggle (whole images, not slices): a track with a knob.
function toggle(on) {
  const c = hdBox(34, 18, { fill: on ? P.grass[3] : P.ink[2] });
  const kx = on ? 17 : 1;
  const knob = hdBox(16, 16, { rim: { w: 1, base: P.stone[4], light: P.stone[5], dark: P.stone[2] }, fill: P.stone[4] });
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const s = (y * 16 + x) * 4; if (!knob.img.data[s + 3]) continue;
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

const lines = ['// Generated by tools/build-ui.mjs. Do not edit.', `export const UI_SCALE = ${K};`, 'export interface Slice { cap: [number, number, number, number]; fill: string; pad: number; tile?: number; pieces: Record<string, number> }', 'export const slices: Record<string, Slice> = {'];
for (const [name, { canvas, cap, fill, pad, tile: tex }] of Object.entries(KIT)) {
  const img = canvas.img, [l, r, b, t] = [cap[0], cap[1], cap[2], cap[3]];
  // cap order: [left, right, bottom, top] in art px. Edges are 1 px strips, stretched by the app.
  const W = img.width, H = img.height, mx = l, my = t;
  const pieces = {
    tl: crop(img, 0, 0, l, t), t: crop(img, mx, 0, 1, t), tr: crop(img, W - r, 0, r, t),
    l: crop(img, 0, my, l, 1), r: crop(img, W - r, my, r, 1),
    bl: crop(img, 0, H - b, l, b), b: crop(img, mx, H - b, 1, b), br: crop(img, W - r, H - b, r, b),
  };
  if (tex) write(`${name}/tile.png`, scale(tex.img, K));
  lines.push(`  ${name}: { cap: [${l}, ${r}, ${b}, ${t}], fill: '${fill}', pad: ${pad},${tex ? ` tile: require('./${name}/tile.png'),` : ''} pieces: {`);
  for (const [p, piece] of Object.entries(pieces)) {
    write(`${name}/${p}.png`, scale(piece, K));
    lines.push(`    ${p}: require('./${name}/${p}.png'),`);
  }
  lines.push('  } },');
}
lines.push('};');
lines.push('export const toggles = {');
for (const on of [true, false]) { write(`toggle_${on ? 'on' : 'off'}.png`, scale(toggle(on).img, K)); lines.push(`  ${on ? 'on' : 'off'}: require('./toggle_${on ? 'on' : 'off'}.png'),`); }
lines.push('};', 'export const TOGGLE_SIZE: [number, number] = [34, 18];');

// Icons: HD PixelLab art in art/source/icons-hd (24 x 24), scaled x2 (the same 48 px on screen as the
// 16-bit 16 x 16 icons at x3, which stay in art/source/icons).
const iconDir = join(root, 'art/source/icons-hd');
const icons = existsSync(iconDir) ? readdirSync(iconDir).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)).sort() : [];
lines.push('export const icons: Record<string, number> = {');
for (const n of icons) { write(`icons/${n}.png`, scale(PNG.sync.read(readFileSync(join(iconDir, `${n}.png`))), 2)); lines.push(`  ${n}: require('./icons/${n}.png'),`); }
lines.push('};');
writeFileSync(join(OUT, 'index.ts'), lines.join('\n') + '\n');

// Whole kit boxes for the web share page (apps/api serves them inline as CSS border-images).
{
  const WEB = join(root, 'art/source/ui-web');
  mkdirSync(WEB, { recursive: true });
  for (const name of ['panel_wood', 'panel_parchment', 'button_gold', 'slot']) writeFileSync(join(WEB, `${name}.png`), PNG.sync.write(scale(KIT[name].canvas.img, K)));
  writeFileSync(join(WEB, 'wood_tile.png'), PNG.sync.write(scale(KIT.panel_wood.tile.img, K)));
  writeFileSync(join(WEB, 'caps.json'), JSON.stringify(Object.fromEntries(['panel_wood', 'panel_parchment', 'button_gold', 'slot'].map((n) => [n, KIT[n].cap.map((v) => v * K)]))));
}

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
