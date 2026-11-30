// App icon, Android adaptive icon, favicon and splash image from the HD pixel-art master
// (art/source/app-icon.png, 128 x 128, PixelLab) and the HD Adult (art/source/hd/adult_upright.png).
// Run: node build-icons.mjs (from tools/). Writes apps/mobile/assets/images.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pngjs from 'pngjs';

const { PNG } = pngjs;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'apps/mobile/assets/images');
const read = (p) => PNG.sync.read(readFileSync(join(root, p)));
const write = (f, img) => writeFileSync(join(OUT, f), PNG.sync.write(img));

/** Nearest-neighbour resize (whole-number factors keep pixels square; the favicon is the one exception). */
function resize(src, w, h) {
  const out = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = Math.min(src.width - 1, Math.floor(((x + 0.5) * src.width) / w)), sy = Math.min(src.height - 1, Math.floor(((y + 0.5) * src.height) / h));
    src.data.copy(out.data, (y * w + x) * 4, (sy * src.width + sx) * 4, (sy * src.width + sx) * 4 + 4);
  }
  return out;
}

const icon = read('art/source/app-icon.png');
// The master has a dark frame; app icons are full-bleed (the system rounds the corners), so the frame
// takes the colour of the sky just inside it.
{
  const W = icon.width, dark = (x, y) => { const i = (y * W + x) * 4; return 0.3 * icon.data[i] + 0.59 * icon.data[i + 1] + 0.11 * icon.data[i + 2] < 45; };
  const B = 8;
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const d = Math.min(x, y, W - 1 - x, W - 1 - y);
    if (d >= B || !dark(x, y)) continue;
    // step inwards until a non-dark pixel
    let sx = x, sy = y;
    for (let k = 0; k < B + 2 && dark(sx, sy); k++) { sx += x < W / 2 && x === Math.min(x, W - 1 - x) && d === x ? 1 : d === W - 1 - x ? -1 : 0; sy += d === y ? 1 : d === W - 1 - y ? -1 : 0; }
    icon.data.copy(icon.data, (y * W + x) * 4, (sy * W + sx) * 4, (sy * W + sx) * 4 + 4);
  }
}
write('icon.png', resize(icon, 1024, 1024));
write('favicon.png', resize(icon, 48, 48));
// Android: the whole icon is the background layer (the launcher masks it); the foreground is empty.
write('android-icon-background.png', resize(icon, 512, 512));
write('android-icon-foreground.png', new PNG({ width: 512, height: 512 }));
// Monochrome (themed icons): the creature's silhouette in white, from its green and pale pixels.
{
  const m = new PNG({ width: icon.width, height: icon.height });
  for (let i = 0; i < icon.data.length; i += 4) {
    const [r, g, b] = [icon.data[i], icon.data[i + 1], icon.data[i + 2]];
    if (g > r + 20 && g > 90) { m.data[i] = m.data[i + 1] = m.data[i + 2] = 255; m.data[i + 3] = 255; }
  }
  const small = resize(m, 288, 288), out = new PNG({ width: 432, height: 432 });
  for (let y = 0; y < 288; y++) small.data.copy(out.data, ((y + 72) * 432 + 72) * 4, y * 288 * 4, (y + 1) * 288 * 4);
  write('android-icon-monochrome.png', out);
}
// Splash: the HD Adult at x2.
const adult = read('art/source/hd/adult_upright.png');
write('splash-icon.png', resize(adult, adult.width * 2, adult.height * 2));
console.log(`icons written to ${OUT}`);
