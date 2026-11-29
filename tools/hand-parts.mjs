// Hatchling parts drawn by hand, pixel by pixel. At 32 px the AI versions of these came out muddy
// (eyes) or as one-pixel lines that vanish against the body (thin ears and tails), so they are drawn here
// with a full dark outline and a filled middle. build-parts.mjs uses these in place of the AI layers.
//
// Each sprite is a list of rows placed with its top-left corner at [x, y] on the 32 x 32 cell.
// Letters A to Y are the 25-colour creature palette in order (art/playling-sprites-v1.json):
//   A outline  C D E F H skin (light to lighter, swapped with the palette)  J L shade  P navy  T blush
//   U white  V W dark and mid red  X Y cream and amber
// Lower case are colours outside the creature palette (flame only). A space or '.' is left empty.
// `mirror` also draws the sprite flipped around the body's middle column (ears); `copy: n` draws it again
// n pixels to the right, unflipped, so both eyes keep their highlight on the same side.

export const EXTRA = { o: '#E8631A', r: '#F5A030', y: '#FDDA54', w: '#FEFBCB' };

// The middle of each hatchling body: a pixel at x mirrors to (axis - x).
const AXIS = { upright: 33, fourlegged: 32 };

const S = {
  upright: {
    // Left eye over x11..14, rows 9..12 (the body's own eye spot); the right one is the same eye 8 px over.
    eyes_cat: { erase: [[10, 8, 14, 12]], at: [10, 9], copy: 8, rows: [
      '.AAA.',
      'AXAYA',
      'AYAYA',
      '.AAA.'] },
    eyes_heart: { erase: [[10, 8, 14, 12]], at: [10, 9], copy: 8, rows: [
      'WW.WW',
      'WUWWV',
      '.WWV.',
      '..V..'] },
    eyes_wide: { erase: [[10, 8, 14, 12]], at: [10, 8], copy: 8, rows: [
      '.AAA.',
      'AUUUA',
      'AUPPA',
      'AUPPA',
      '.AAA.'] },
    ears_antennae: { at: [5, 0], mirror: true, rows: [
      '.AA.....',
      'AUHA....',
      'AHCAAA..',
      '.AA..AA.'] },
    ears_nub: { at: [11, 1], mirror: true, rows: [
      '.AA.',
      'AXXA',
      'AXYA'] },
    tail_curly: { at: [25, 11], rows: [
      '..AAA..',
      '.AFFDA.',
      'AFAAADA',
      'ADA.ADA',
      'ADAAALA',
      '.ADDLA.',
      'ADAAA..',
      'DA.....'] },
    tail_spade: { at: [25, 9], rows: [
      '...A...',
      '..AFA..',
      '.AFDDA.',
      'AFDDDLA',
      'ADDDLLA',
      '.AAJAA.',
      '..AJA..',
      '.ADA...',
      'ADA....',
      'DA.....'] },
    tail_flame: { at: [25, 9], rows: [
      '..A....',
      '.AyA.A.',
      '.AywArA',
      'AryyroA',
      'AoryroA',
      '.AoooA.',
      '..ALA..',
      '.ADA...',
      'ADA....',
      'DA.....'] },
  },
  fourlegged: {
    eyes_cat: { erase: [[10, 9, 14, 13]], at: [10, 10], copy: 8, rows: [
      '.AAA.',
      'AXAYA',
      'AYAYA',
      '.AAA.'] },
    eyes_heart: { erase: [[10, 9, 14, 13]], at: [10, 10], copy: 8, rows: [
      'WW.WW',
      'WUWWV',
      '.WWV.',
      '..V..'] },
    eyes_wide: { erase: [[10, 9, 14, 13]], at: [10, 9], copy: 8, rows: [
      '.AAA.',
      'AUUUA',
      'AUPPA',
      'AUPPA',
      '.AAA.'] },
    ears_antennae: { at: [6, 0], mirror: true, rows: [
      '.AA....',
      'AUHA...',
      'AHCAA..',
      '.AA.AA.'] },
    ears_nub: { at: [11, 2], mirror: true, rows: [
      '.AA.',
      'AXXA',
      'AXYA'] },
    tail_curly: { at: [25, 14], rows: [
      '..AAA..',
      '.AFFDA.',
      'AFAAADA',
      'ADA.ADA',
      'ADAAALA',
      '.ADDLA.',
      'ADAAA..',
      'DA.....'] },
    tail_spade: { at: [25, 12], rows: [
      '...A...',
      '..AFA..',
      '.AFDDA.',
      'AFDDDLA',
      'ADDDLLA',
      '.AAJAA.',
      '..AJA..',
      '.ADA...',
      'ADA....',
      'DA.....'] },
    tail_flame: { at: [25, 12], rows: [
      '..A....',
      '.AyA.A.',
      '.AywArA',
      'AryyroA',
      'AoryroA',
      '.AoooA.',
      '..ALA..',
      '.ADA...',
      'ADA....',
      'DA.....'] },
  },
};

/** Where the body's own eyes sit, in every idle frame give or take the bob: the API wipes these to skin
 * in each frame before drawing a hatchling eye layer, so the round eyes never peek out beside hand ones. */
export const EYE_ERASE = {
  upright: [[10, 8, 14, 12], [18, 8, 23, 12]],
  fourlegged: [[10, 9, 14, 13], [18, 9, 23, 13]],
};

/** Colours a body pixel may have inside an eye spot; erased to skin before a hand eye is drawn. */
export const EYE_COLOURS = new Set(['#1F1724', '#3A2B3D', '#27457D', '#3C667B', '#5784A3', '#5C98A7', '#F4FCFC']);
export const SKIN_FILL = '#83D8B7';

/**
 * The hand-drawn hatchling parts for one body, as { name: { pixels: [[x, y, hex]], erase: [[x0, y0, x1, y1]] } }.
 * `palette` is the 25 creature colours in order.
 */
export function handParts(body, palette) {
  const colour = (ch) => (ch >= 'A' && ch <= 'Y' ? palette[ch.charCodeAt(0) - 65] : EXTRA[ch]);
  const out = {};
  for (const [name, s] of Object.entries(S[body])) {
    const pixels = [];
    s.rows.forEach((row, dy) => [...row].forEach((ch, dx) => {
      if (ch === ' ' || ch === '.') return;
      const hex = colour(ch);
      if (!hex) throw new Error(`hand-parts: unknown colour '${ch}' in ${body}/${name}`);
      const x = s.at[0] + dx, y = s.at[1] + dy;
      pixels.push([x, y, hex]);
      if (s.mirror) pixels.push([AXIS[body] - x, y, hex]);
      if (s.copy) pixels.push([x + s.copy, y, hex]);
    }));
    const erase = (s.erase ?? []).flatMap(([x0, y0, x1, y1]) => [[x0, y0, x1, y1], ...(s.copy ? [[x0 + s.copy, y0, x1 + s.copy, y1]] : [])]);
    out[name] = { pixels, erase };
  }
  return out;
}
