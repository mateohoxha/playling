import { credits, tagMap } from './data.js';
import { creditsFor, detect, fold, unlockedCredits, type GameInput } from './growth.js';

const NOW = new Date('2026-11-29T12:00:00Z');
const steam = (appid: string, over: Partial<GameInput> = {}): GameInput => ({
  appid, name: appid, genres: ['simulation', 'cozy'], theme: 'cozy', endless: false, playtimeMinutes: 120, started: true,
  achievementsUnlocked: 1, achievementsTotal: 49, manual: false, ...over,
});
const run = (games: GameInput[]) => detect(games, { now: NOW, history: false, existing: new Map() });

describe('curated credits achievements', () => {
  it('every entry lists achievements with names and unlock shares', () => {
    expect(Object.keys(credits.games).length).toBeGreaterThanOrEqual(30);
    for (const g of Object.values(credits.games)) {
      expect(g.achievements.length).toBeGreaterThan(0);
      for (const a of g.achievements) expect(a.name && typeof a.percent === 'number').toBeTruthy();
    }
  });

  it('picks the rarest curated achievement the player has', () => {
    expect(unlockedCredits('413150', ['Achievement_LocalLegend', 'Achievement_Joja', 'other'])).toBe('Achievement_Joja');
    expect(unlockedCredits('413150', ['other'])).toBeNull();
    expect(unlockedCredits('999999', ['x'])).toBeNull();
  });

  it('a credits achievement is a verified finish at full weight, with any playtime', () => {
    const { events } = run([steam('413150', { creditsAchievement: 'Achievement_LocalLegend' })]);
    expect(events.find((e) => e.kind === 'finish')).toMatchObject({
      source: 'steam_verified_finish', weight: 1, data: { achievement: 'Achievement_LocalLegend', gilded: false },
    });
  });

  it('a credits achievement under 10% of players gilds the genre item it earned', () => {
    expect(creditsFor('413150', 'Achievement_Joja')!.percent).toBeLessThan(credits.gilded_max_percent);
    const { events } = run([steam('413150', { creditsAchievement: 'Achievement_Joja' })]);
    expect(events.find((e) => e.kind === 'finish')!.data.gilded).toBe(true);
    const items = fold(events).items;
    expect(items.find((i) => i.genre === 'simulation')).toMatchObject({ gilded: true, gildedBy: '413150' });
    expect(items.filter((i) => i.theme).every((i) => !i.gilded)).toBe(true);
  });

  it('ignores achievement names that are not curated for that game', () => {
    const { events } = run([steam('413150', { creditsAchievement: 'ACH01' })]);
    expect(events.some((e) => e.kind === 'finish')).toBe(false);
  });
});

describe('tag map against the live Steam list', () => {
  it('has no names left to verify', () => {
    expect((tagMap as unknown as { verify_tags: string[] }).verify_tags).toEqual([]);
  });
});
