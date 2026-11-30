// Island layout rules: the grid, footprints and placement. See docs/growth-rules.md section 11.
// Coordinates are in a fixed 24 x 24 space; the current island is the centred N x N window,
// so a new ring never moves anything already placed.
import { decorations, growthRules } from './data.js';

export const MAX = growthRules.island.max_size_v1;

export interface Placed {
  id?: string;
  kind: 'landmark' | 'decoration' | 'prop';
  ref: string;
  x: number;
  y: number;
  /** Landmarks only: the level to draw (levels 2 and 3 have their own art). */
  level?: number;
}

export const windowFor = (size: number) => {
  const offset = (MAX - size) / 2;
  return { x0: offset, y0: offset, x1: offset + size, y1: offset + size };
};

export const decoration = (id: string) => decorations.decorations.find((d) => d.id === id);
export const isProp = (id: string) => Object.values(decorations.theme_props).some((ps) => ps.some((p) => p.id === id));

/** Landmarks take 3 x 3, large decorations 2 x 2, everything else 1 tile. */
export const LANDMARK_FOOTPRINT = 3;
export function footprint(o: Pick<Placed, 'kind' | 'ref'>): number {
  if (o.kind === 'landmark') return LANDMARK_FOOTPRINT;
  if (o.kind === 'decoration') return decoration(o.ref)?.size === 'large' ? 2 : 1;
  return 1;
}

const cells = (o: Placed) => {
  const f = footprint(o), out: string[] = [];
  for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) out.push(`${o.x + dx},${o.y + dy}`);
  return out;
};

/** Why `o` can't go where it is, or null when it fits. `others` should not include `o` itself. */
export function placementProblem(o: Placed, others: Placed[], size: number): 'outside' | 'occupied' | null {
  const w = windowFor(size), f = footprint(o);
  if (o.x < w.x0 || o.y < w.y0 || o.x + f > w.x1 || o.y + f > w.y1) return 'outside';
  const taken = new Set(others.flatMap(cells));
  return cells(o).some((c) => taken.has(c)) ? 'occupied' : null;
}

/** A free spot for `o`, searched in rings outward from a preferred point (or the centre). */
export function findSpot(o: Omit<Placed, 'x' | 'y'>, others: Placed[], size: number, prefer?: { x: number; y: number }): { x: number; y: number } | null {
  const w = windowFor(size);
  const cx = prefer?.x ?? Math.floor(MAX / 2) - 1, cy = prefer?.y ?? Math.floor(MAX / 2) - 1;
  for (let r = 0; r < MAX; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const p = { ...o, x: cx + dx, y: cy + dy };
      if (p.x < w.x0 || p.y < w.y0) continue;
      if (!placementProblem(p, others, size)) return { x: p.x, y: p.y };
    }
  }
  return null;
}

/**
 * Where each theme's corner goes on a 12 x 12 island, spread around the edge so landmarks don't crowd.
 * Offsets from the window's top left; findSpot moves along if the spot is taken.
 */
const THEME_SPOTS: Record<string, [number, number]> = {
  western: [1, 1], fantasy: [9, 1], scifi: [5, 1], military: [1, 5], horror: [9, 9],
  japan: [9, 5], cozy: [5, 9], postapoc: [1, 9], sports: [5, 5], space: [3, 3],
};
export function themeSpot(theme: string): { x: number; y: number } {
  const w = windowFor(growthRules.island.start_size);
  const [dx, dy] = THEME_SPOTS[theme] ?? [5, 5];
  return { x: w.x0 + dx, y: w.y0 + dy };
}

/** Cost of a decoration, split across its materials: small 5, medium 15, large 40 over two. */
export function costOf(id: string): Record<string, number> {
  const d = decoration(id);
  if (!d || d.shop) return {};
  const amount = growthRules.island.decoration_costs[d.size].amount;
  const each = Math.ceil(amount / d.materials.length);
  return Object.fromEntries(d.materials.map((m) => [m, each]));
}

/** Materials still free: earned minus what placed decorations hold (removing refunds in full). */
export function balance(earned: Record<string, number>, placed: Placed[]): Record<string, number> {
  const out = { ...earned };
  for (const o of placed) if (o.kind === 'decoration') for (const [m, n] of Object.entries(costOf(o.ref))) out[m] = (out[m] ?? 0) - n;
  return out;
}
