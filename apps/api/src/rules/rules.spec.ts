import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { classify } from './classifier.js';
import { dna } from './data.js';
import { dnaKey, geneRoll, nudgedOptions, rollGenes } from './dna.js';
import { genreWeights, isStarted, topGenres } from './library.js';
import { rarityOf } from './rarity.js';
import { creatureCode, formatHatchNumber } from './serial.js';

const fixtures = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../../../scripts/fixtures/sample-games.json'), 'utf8'),
).games as Array<{ appid: string; name: string; tags: string[]; store_genres: string[] }>;
const fixture = (name: string) => fixtures.find((g) => g.name.includes(name))!;

describe('classifier (matches docs/steam-mapping.md)', () => {
  it('Red Dead Redemption 2: Adventure + Action, Western, not endless', () => {
    const g = fixture('Red Dead');
    expect(classify({ appid: g.appid, tags: g.tags, storeGenres: g.store_genres })).toMatchObject({
      genres: ['adventure', 'action'],
      theme: 'western',
      endless: false,
    });
  });
  it('Counter-Strike 2: the override wins, tags alone come close', () => {
    const g = fixture('Counter-Strike');
    expect(classify({ appid: g.appid, tags: g.tags, storeGenres: g.store_genres })).toMatchObject({ genres: ['shooter'], theme: 'military', endless: true, overridden: true });
    expect(classify({ appid: 'x', tags: g.tags, storeGenres: g.store_genres })).toMatchObject({ genres: ['shooter', 'action'], theme: 'military', endless: true });
  });
  it('a game with no usable tags falls back to Cozy and a wildcard theme', () => {
    expect(classify({ appid: 'x', tags: ['Indie', 'Pixel Graphics'] })).toMatchObject({ genres: ['cozy'], theme: 'wildcard' });
  });
});

describe('DNA', () => {
  it('rolls are stable for a seed and in [0, 1)', () => {
    const r = geneRoll(123456789n, 'palette');
    expect(r).toBe(geneRoll(123456789n, 'palette'));
    expect(r).toBeGreaterThanOrEqual(0);
    expect(r).toBeLessThan(1);
    expect(rollGenes(42n)).toEqual(rollGenes(42n));
  });

  it('each gene uses its own hash, so genes are independent of each other', () => {
    expect(geneRoll(42n, 'eyes')).not.toBe(geneRoll(42n, 'tail'));
  });

  it('picks every option at roughly its designed odds', () => {
    const counts: Record<string, number> = {};
    const N = 40_000;
    for (let i = 0; i < N; i++) {
      const g = rollGenes(BigInt(i) * 7919n);
      counts[g.body] = (counts[g.body] ?? 0) + 1;
      if (g.mutation !== 'none') counts.mutated = (counts.mutated ?? 0) + 1;
    }
    expect(counts.upright / N).toBeCloseTo(0.5, 1);
    expect(counts.mutated / N).toBeGreaterThan(0.005);
    expect(counts.mutated / N).toBeLessThan(0.015);
  });

  it('the library nudge boosts matching palettes but keeps every tier total', () => {
    const base = dna.genes.palette.options;
    const nudged = nudgedOptions('palette', ['cozy']);
    const tierSum = (opts: typeof base, tier: string) => opts.filter((o) => o.tier === tier).reduce((s, o) => s + o.odds, 0);
    for (const tier of ['common', 'uncommon', 'rare', 'epic']) expect(tierSum(nudged, tier)).toBeCloseTo(tierSum(base, tier), 9);
    const mint = (opts: typeof base) => opts.find((o) => o.id === 'mint')!.odds;
    const sky = (opts: typeof base) => opts.find((o) => o.id === 'sky')!.odds;
    expect(mint(nudged)).toBeGreaterThan(mint(base));
    expect(sky(nudged)).toBeLessThan(sky(base));
    expect(nudged.find((o) => o.id === 'opal')!.odds).toBe(base.find((o) => o.id === 'opal')!.odds);
  });

  it('dnaKey changes when any gene changes', () => {
    const g = rollGenes(1n);
    expect(dnaKey({ ...g, tail: g.tail === 'nub' ? 'puff' : 'nub' })).not.toBe(dnaKey(g));
  });
});

describe('serials', () => {
  it('codes look like KITO-7F3A and are stable', () => {
    const code = creatureCode(99n);
    expect(code).toMatch(/^[BDFGHKLMNPRSTVZ][AEIOU][BDFGHKLMNPRSTVZ][AEIOU]-[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(creatureCode(99n)).toBe(code);
    expect(creatureCode(99n, 1)).not.toBe(code);
  });
  it('hatch numbers pad to six digits', () => {
    expect(formatHatchNumber(7)).toBe('#000007');
    expect(formatHatchNumber(1234567)).toBe('#1234567');
  });
});

describe('rarity', () => {
  const commonest = { body: 'upright', palette: 'mint', pattern: 'none', eyes: 'round', ears_horns: 'round', tail: 'nub', mutation: 'none' } as const;
  it('a creature of common genes is Common, a golden opal one is Legendary', () => {
    expect(rarityOf(commonest).tier).toBe('common');
    const r = rarityOf({ ...commonest, palette: 'opal', mutation: 'golden', pattern: 'stars', eyes: 'odd' });
    expect(r.tier).toBe('legendary');
    expect(r.rarestGene).toEqual({ gene: 'mutation', option: 'golden', oneIn: 1250 });
  });
});

describe('library rules', () => {
  it('a game counts as started after 2 hours, or 30 minutes with an achievement', () => {
    expect(isStarted({ playtimeMinutes: 120, achievementsUnlocked: null })).toBe(true);
    expect(isStarted({ playtimeMinutes: 45, achievementsUnlocked: 1 })).toBe(true);
    expect(isStarted({ playtimeMinutes: 45, achievementsUnlocked: 0 })).toBe(false);
    expect(isStarted({ playtimeMinutes: 20, achievementsUnlocked: 5 })).toBe(false);
  });
  it('top genres weigh primary 70 / secondary 30, playtime breaks ties', () => {
    const games = [
      { playtimeMinutes: 600, genres: ['rpg', 'action'] },
      { playtimeMinutes: 100, genres: ['action'] },
      { playtimeMinutes: 900, genres: ['strategy'] },
    ];
    expect(genreWeights(games).map((w) => w.genre)).toEqual(['action', 'strategy', 'rpg']);
    expect(topGenres(games)).toEqual(['action', 'strategy']);
  });
});
