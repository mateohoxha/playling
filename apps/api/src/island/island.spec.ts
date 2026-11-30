import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import pngjs from 'pngjs';
import { decorations } from '../rules/data.js';
import { balance, costOf, findSpot, footprint, placementProblem, themeSpot, windowFor, type Placed } from '../rules/island.js';
import { GROUND_SCALE, MARGIN, renderGround, TILE_PX } from './ground.js';

describe('island grid', () => {
  it('12 x 12 is the centred window of the 24 x 24 space', () => {
    expect(windowFor(12)).toEqual({ x0: 6, y0: 6, x1: 18, y1: 18 });
    expect(windowFor(24)).toEqual({ x0: 0, y0: 0, x1: 24, y1: 24 });
  });

  it('landmarks and large decorations take 2 x 2', () => {
    expect(footprint({ kind: 'landmark', ref: 'western' })).toBe(3);
    expect(footprint({ kind: 'decoration', ref: 'fountain' })).toBe(2);
    expect(footprint({ kind: 'decoration', ref: 'bench' })).toBe(1);
  });

  it('rejects overlaps and spots outside the island', () => {
    const saloon: Placed = { kind: 'landmark', ref: 'western', x: 7, y: 7 };
    expect(placementProblem({ kind: 'decoration', ref: 'bench', x: 8, y: 8 }, [saloon], 12)).toBe('occupied');
    // Landmarks take 3 x 3: (7..9, 7..9).
    expect(placementProblem({ kind: 'decoration', ref: 'bench', x: 9, y: 9 }, [saloon], 12)).toBe('occupied');
    expect(placementProblem({ kind: 'decoration', ref: 'bench', x: 10, y: 8 }, [saloon], 12)).toBeNull();
    expect(placementProblem({ kind: 'landmark', ref: 'cozy', x: 16, y: 16 }, [], 12)).toBe('outside');
    expect(placementProblem({ kind: 'decoration', ref: 'bench', x: 5, y: 8 }, [], 12)).toBe('outside');
    expect(placementProblem({ kind: 'decoration', ref: 'fountain', x: 17, y: 10 }, [], 12)).toBe('outside');
  });

  it('finds the nearest free spot', () => {
    const spot = themeSpot('western');
    const taken: Placed[] = [{ kind: 'landmark', ref: 'cozy', ...spot }];
    const free = findSpot({ kind: 'landmark', ref: 'western' }, taken, 12, spot)!;
    expect(placementProblem({ kind: 'landmark', ref: 'western', ...free }, taken, 12)).toBeNull();
  });

  it('decorations cost 5, 15 or 40 split over two materials, and removing refunds', () => {
    expect(costOf('flower_bed')).toEqual({ petals: 5 });
    expect(costOf('bench')).toEqual({ wood: 15 });
    expect(costOf('fountain')).toEqual({ stone: 20, glass: 20 });
    const placed: Placed[] = [{ kind: 'decoration', ref: 'bench', x: 8, y: 8 }];
    expect(balance({ wood: 30 }, placed).wood).toBe(15);
    expect(balance({ wood: 30 }, []).wood).toBe(30);
  });

  it('has about 60 decorations to build and about 30 for the shop, each with HD art', () => {
    const built = decorations.decorations.filter((d) => !d.shop), shop = decorations.decorations.filter((d) => d.shop);
    expect(built.length).toBeGreaterThanOrEqual(60);
    expect(shop.length).toBeGreaterThanOrEqual(30);
    for (const d of shop) {
      expect(costOf(d.id)).toEqual({});
      expect(decorations.shop_sets[d.shop!]).toBeTruthy();
    }
    for (const d of built) expect(d.materials.length).toBe(d.size === 'large' ? 2 : 1);
    for (const d of decorations.decorations) expect(existsSync(join(import.meta.dirname, '../../../../art/source/objects-hd', `${d.id}.png`))).toBe(true);
  });
});

describe('ground render', () => {
  it('draws sea, beach and grass at the right size', () => {
    const buf = renderGround(12, [{ kind: 'landmark', ref: 'western', ...themeSpot('western') }, { kind: 'landmark', ref: 'cozy', ...themeSpot('cozy') }]);
    if (process.env.GROUND_OUT) writeFileSync(process.env.GROUND_OUT, buf);
    const img = pngjs.PNG.sync.read(buf);
    expect(img.width).toBe((12 + MARGIN * 2) * TILE_PX * GROUND_SCALE);
    // Top-left corner is sea (turquoise: more blue than red).
    expect(img.data[2]).toBeGreaterThan(img.data[0]);
  });
});
