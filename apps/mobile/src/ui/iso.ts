// Isometric island geometry, mirroring apps/api/src/island/ground.ts (keep the two in step).
// Art pixels: N = size + 2 * MARGIN cells per side; a point (u, v) in cell units (0, 0 = the window's
// top corner, margin included) lands at x = (u - v) * ISO_W / 2 + N * ISO_W / 2, y = (u + v) * ISO_H / 2 + TOP_PAD.
export const MARGIN = 2;
export const ISO_W = 64;
export const ISO_H = 32;
export const TOP_PAD = 96;
export const BOTTOM_PAD = 24;

export const isoArtSize = (size: number) => {
  const N = size + MARGIN * 2;
  return { N, width: N * ISO_W, height: N * ISO_H + TOP_PAD + BOTTOM_PAD };
};

/** Projects cell coordinates (u, v) to art pixels. */
export const isoPoint = (N: number, u: number, v: number) => ({ x: ((u - v) * ISO_W) / 2 + (N * ISO_W) / 2, y: ((u + v) * ISO_H) / 2 + TOP_PAD });

/** Art pixels back to cell coordinates (fractional). */
export function isoCell(N: number, x: number, y: number) {
  const a = (x - (N * ISO_W) / 2) / (ISO_W / 2), b = (y - TOP_PAD) / (ISO_H / 2);
  return { u: (a + b) / 2, v: (b - a) / 2 };
}

/** The four corners of a footprint's diamond, in art pixels (top, right, bottom, left). */
export function isoDiamond(N: number, u: number, v: number, f = 1) {
  return [isoPoint(N, u, v), isoPoint(N, u + f, v), isoPoint(N, u + f, v + f), isoPoint(N, u, v + f)];
}
