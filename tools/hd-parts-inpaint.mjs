// Real HD ears and tails: each part is painted by PixelLab inpaint directly on its HD body.
//
//   node hd-parts-inpaint.mjs masks    -> art/source/hd/parts-inp/<stage>_<body>_<part>_mask.png + jobs.json
//   (one inpaint per mask: image = the HD body, mask = the mask, description = DESCRIBE[part];
//    results saved as <stage>_<body>_<part>_inp.png in the same folder)
//   node hd-parts-inpaint.mjs extract  -> art/parts/<stage>/<body>/<part>.png
//
// Masks are the current part layer grown by a few pixels (so there's room to draw), never covering
// the eyes. Extraction keeps what the inpaint added: pixels off the body, and pixels on the body that
// clearly changed; then the usual clean-up (skin to the HD ramp, outline where it sticks out).
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pngjs from 'pngjs';
import { HD_RAMP, INK } from './hd-body.mjs';

const { PNG } = pngjs;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const HD = join(root, 'art/source/hd'), WORK = join(HD, 'parts-inp'), PARTS = join(root, 'art/parts');
const STAGES = ['hatchling', 'juvenile', 'adult'], BODIES = ['upright', 'fourlegged'];

export const DESCRIBE = {
  ears_antennae: 'two thin antennae with little round bobbles, on top of the head',
  ears_antlers: 'two small cream deer antlers on top of the head',
  ears_curl: 'two cream curled ram horns on the sides of the head',
  ears_fin: 'two fish-fin ears on the sides of the head, same mint skin colour',
  ears_floppy: 'two long soft floppy ears hanging down the sides of the head, same mint skin colour',
  ears_leaf: 'two small green leaf sprouts on top of the head',
  ears_nub: 'two tiny round horn nubs on top of the head',
  ears_pointy: 'two pointy cat ears on top of the head, mint skin with pink inside',
  ears_round: 'two round bear ears on top of the head, same mint skin colour',
  tail_curly: 'a thin tail curling into a spiral, same mint skin colour',
  tail_flame: 'a tail with a small bright orange flame at the tip',
  tail_fluffy: 'a big fluffy fox tail, mint with a pale tip',
  tail_leaf: 'a tail ending in a green leaf',
  tail_puff: 'a round fluffy pom-pom tail',
  tail_spade: 'a thin tail with a spade-shaped tip',
};

export const EYES = {
  eyes_almond: 'narrow almond-shaped eyes with dark blue irises and white catchlights, calm look',
  eyes_button: 'small round shiny black button eyes with one white dot of light each',
  eyes_cat: 'golden-yellow cat eyes with thin vertical black slit pupils',
  eyes_heart: 'big sparkly eyes with pink heart-shaped irises and white catchlights, lovestruck',
  eyes_lashes: 'big dark blue eyes with long thick black eyelashes, cute',
  eyes_sleepy: 'half-closed sleepy droopy eyes with heavy eyelids, dark blue irises',
  eyes_sparkle: 'big dark blue eyes full of white star-shaped sparkles, excited',
  eyes_wide: 'very wide round surprised eyes with big white areas and small dark blue pupils',
  eyes_happy: 'closed happy smiling eyes drawn as upward curved arcs (^ ^), no iris visible',
  eyes_asleep: 'peacefully closed sleeping eyes drawn as downward curved arcs, no iris visible',
};

const read = (p) => PNG.sync.read(readFileSync(p));
const op = (img, x, y) => x >= 0 && y >= 0 && x < img.width && y < img.height && img.data[(y * img.width + x) * 4 + 3] > 24;

function masks() {
  mkdirSync(WORK, { recursive: true });
  const eyes = JSON.parse(readFileSync(join(HD, 'index.json'), 'utf8')).eyes, jobs = [];
  for (const stage of STAGES) for (const body of BODIES) {
    const bodyFile = join(HD, `${stage}_${body}.png`), hdF = read(bodyFile), n = hdF.width;
    const grow = stage === 'adult' ? 5 : stage === 'juvenile' ? 4 : 3;
    const e = eyes[stage][body], inEye = (x, y) => [e.L, e.R].some(([x0, y0, x1, y1]) => x >= x0 - 2 && x <= x1 + 2 && y >= y0 - 2 && y <= y1 + 2);
    for (const part of Object.keys(DESCRIBE)) {
      const layer = read(join(PARTS, stage, body, `${part}.png`)), mask = new PNG({ width: n, height: n });
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        let near = false;
        for (let dy = -grow; dy <= grow && !near; dy++) for (let dx = -grow; dx <= grow; dx++) if (op(layer, x + dx, y + dy)) { near = true; break; }
        const v = near && !inEye(x, y) ? 255 : 0, i = (y * n + x) * 4;
        mask.data[i] = mask.data[i + 1] = mask.data[i + 2] = v; mask.data[i + 3] = 255;
      }
      const name = `${stage}_${body}_${part}`;
      writeFileSync(join(WORK, `${name}_mask.png`), PNG.sync.write(mask));
      jobs.push({ name, stage, body, part, body_file: `${stage}_${body}.png`, description: `cute mint-green creature, HD pixel art, add ${DESCRIBE[part]}, crisp dark outline, soft shading` });
    }
  }
  writeFileSync(join(WORK, 'jobs.json'), JSON.stringify(jobs, null, 1));
  console.log(`${jobs.length} masks`);
}

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const RAMP = HD_RAMP.map(rgb);
const lum = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;
function snap(px) {
  const [r, g, b] = px, L = lum(px);
  if (L < 40) return rgb(INK);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), sat = max ? (max - min) / max : 0;
  if (!(g >= r && g + 8 >= b && sat < 0.6)) return px; // not skin: horns, flames, leaves, pink insides
  return RAMP.reduce((best, c) => (Math.abs(lum(c) - L) < Math.abs(lum(best) - L) ? c : best), RAMP[0]);
}

function extract() {
  const jobs = JSON.parse(readFileSync(join(WORK, 'jobs.json'), 'utf8'));
  let done = 0;
  for (const j of jobs) {
    const res = join(WORK, `${j.name}_inp.png`);
    if (!existsSync(res)) continue;
    const r = read(res), hdF = read(join(HD, j.body_file)), mask = read(join(WORK, `${j.name}_mask.png`)), n = hdF.width;
    const out = new PNG({ width: n, height: n });
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      if (!mask.data[i] || r.data[i + 3] < 128) continue;
      const px = [r.data[i], r.data[i + 1], r.data[i + 2]];
      if (op(hdF, x, y)) {
        const diff = Math.abs(px[0] - hdF.data[i]) + Math.abs(px[1] - hdF.data[i + 1]) + Math.abs(px[2] - hdF.data[i + 2]);
        if (diff < 60) continue; // the body, unchanged
      }
      const c = snap(px);
      out.data[i] = c[0]; out.data[i + 1] = c[1]; out.data[i + 2] = c[2]; out.data[i + 3] = 255;
    }
    // Keep the biggest pieces only (drop specks), then outline where it sticks out past the body.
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
    for (let k = 0; k < n * n; k++) if (lab[k] >= 0 && sizes[lab[k]] < Math.max(4, big / 6)) out.data[k * 4 + 3] = 0;
    const ink = rgb(INK), edge = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (!op(out, x, y) || op(hdF, x, y)) continue;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !op(out, x + dx, y + dy) && !op(hdF, x + dx, y + dy))) {
        const o = (y * n + x) * 4;
        if (lum([out.data[o], out.data[o + 1], out.data[o + 2]]) > 70) edge.push(o);
      }
    }
    for (const o of edge) { out.data[o] = ink[0]; out.data[o + 1] = ink[1]; out.data[o + 2] = ink[2]; }
    writeFileSync(join(PARTS, j.stage, j.body, `${j.part}.png`), PNG.sync.write(out));
    done++;
  }
  console.log(`extracted ${done} of ${jobs.length}`);
}

function eyeMasks() {
  mkdirSync(WORK, { recursive: true });
  const eyes = JSON.parse(readFileSync(join(HD, 'index.json'), 'utf8')).eyes, jobs = [];
  for (const stage of STAGES) for (const body of BODIES) {
    const hdF = read(join(HD, `${stage}_${body}.png`)), n = hdF.width, e = eyes[stage][body], g = stage === 'hatchling' ? 1 : 2;
    const mask = new PNG({ width: n, height: n });
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const v = [e.L, e.R].some(([x0, y0, x1, y1]) => x >= x0 - g && x <= x1 + g && y >= y0 - g - 1 && y <= y1 + g) && op(hdF, x, y) ? 255 : 0, i = (y * n + x) * 4;
      mask.data[i] = mask.data[i + 1] = mask.data[i + 2] = v; mask.data[i + 3] = 255;
    }
    writeFileSync(join(WORK, `${stage}_${body}_eyesmask.png`), PNG.sync.write(mask));
    for (const part of Object.keys(EYES)) jobs.push({ name: `${stage}_${body}_${part}`, stage, body, part, mask: `${stage}_${body}_eyesmask.png`, description: `cute mint-green creature face, HD pixel art, ${EYES[part]}, crisp dark outline` });
  }
  writeFileSync(join(WORK, 'eye-jobs.json'), JSON.stringify(jobs, null, 1));
  console.log(`${jobs.length} eye jobs, 6 masks`);
}

/** Eye layers replace the whole eye area: every pixel inside the mask, skin put on the HD ramp. */
function eyeExtract() {
  const jobs = JSON.parse(readFileSync(join(WORK, 'eye-jobs.json'), 'utf8'));
  let done = 0;
  for (const j of jobs) {
    const res = join(WORK, `${j.name}_inp.png`);
    if (!existsSync(res)) continue;
    const r = read(res), mask = read(join(WORK, j.mask)), n = r.width, out = new PNG({ width: n, height: n });
    const hdF = read(join(HD, `${j.stage}_${j.body}.png`)), body = new Map(), skin = new Set(HD_RAMP.map((h) => rgb(h).join(',')));
    for (let i = 0; i < n * n * 4; i += 4) {
      if (!mask.data[i] || r.data[i + 3] < 128) continue;
      let c = snap([r.data[i], r.data[i + 1], r.data[i + 2]]);
      // Skin round the eyes keeps the body's own shading (the inpaint sometimes flattens it into a pale patch).
      const own = [hdF.data[i], hdF.data[i + 1], hdF.data[i + 2]];
      const pale = [HD_RAMP[7], HD_RAMP[8]].map((h) => rgb(h).join(','));
      if (pale.includes(c.join(',')) && skin.has(own.join(',')) && !pale.includes(own.join(','))) c = own;
      void body;
      out.data[i] = c[0]; out.data[i + 1] = c[1]; out.data[i + 2] = c[2]; out.data[i + 3] = 255;
    }
    writeFileSync(join(PARTS, j.stage, j.body, `${j.part}.png`), PNG.sync.write(out));
    done++;
  }
  console.log(`extracted ${done} of ${jobs.length} eye layers`);
}

const cmd = process.argv[2];
if (cmd === 'masks') masks();
else if (cmd === 'extract') extract();
else if (cmd === 'eye-masks') eyeMasks();
else if (cmd === 'eye-extract') eyeExtract();
else console.log('usage: node hd-parts-inpaint.mjs masks|extract');
