import { detect, fold, materialsEarned, landmarks, laterStage, mood, stageFor, tierFor, type GameInput, type GrowthEvent } from './growth.js';

const NOW = new Date('2026-11-29T12:00:00Z');
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);

let n = 0;
const game = (over: Partial<GameInput> = {}): GameInput => ({
  appid: String(++n), name: `Game ${n}`, genres: ['rpg'], theme: 'fantasy', endless: false,
  playtimeMinutes: 600, started: true, achievementsUnlocked: null, achievementsTotal: null, manual: false, ...over,
});
const run = (games: GameInput[], existing: GrowthEvent[] = [], history = false, now = NOW) =>
  detect(games, { now, history, existing: new Map(existing.map((e) => [e.key, e])) });

describe('detect', () => {
  it('records a start and a first-genre bonus once, and is idempotent', () => {
    const g = game({ genres: ['rpg', 'adventure'] });
    const first = run([g]).events;
    expect(first.map((e) => e.key).sort()).toEqual([`started:${g.appid}`, 'new_genre:adventure', 'new_genre:rpg'].sort());
    expect(run([g], first).events).toEqual([]);
  });

  it('only 5 new games a week give the start reward (history is exempt)', () => {
    const games = Array.from({ length: 7 }, () => game());
    const live = run(games).events.filter((e) => e.kind === 'started');
    expect(live.filter((e) => e.rewarded)).toHaveLength(5);
    const hist = run(games, [], true).events.filter((e) => e.kind === 'started');
    expect(hist.every((e) => e.rewarded)).toBe(true);
  });

  it('achievement threshold: 50% of achievements and 60% of the reference time (RPG 30 h)', () => {
    const ok = game({ achievementsUnlocked: 20, achievementsTotal: 40, playtimeMinutes: 18 * 60 });
    const short = game({ achievementsUnlocked: 20, achievementsTotal: 40, playtimeMinutes: 17 * 60 });
    const keys = run([ok, short]).events.filter((e) => e.kind === 'finish');
    expect(keys.map((e) => [e.appid, e.source, e.weight])).toEqual([[ok.appid, 'steam_likely_finish', 0.8]]);
  });

  it('a claim with too little playtime waits, and counts once playtime catches up', () => {
    const g = game({ claimed: true, playtimeMinutes: 10 * 60 }); // RPG needs 15 h
    const first = run([g]);
    expect(first.events.some((e) => e.kind === 'finish')).toBe(false);
    expect(first.pending).toEqual([{ appid: g.appid, reason: 'playtime', minutesNeeded: 300 }]);
    const later = run([{ ...g, playtimeMinutes: 15 * 60 }], first.events);
    expect(later.events.find((e) => e.kind === 'finish')).toMatchObject({ source: 'steam_claimed_finish' });
  });

  it('manual finishes: half weight, at most 3 a week, the rest wait', () => {
    const games = Array.from({ length: 4 }, () => game({ manual: true, markedFinished: true }));
    const { events, pending } = run(games);
    const finishes = events.filter((e) => e.kind === 'finish');
    expect(finishes).toHaveLength(3);
    expect(finishes[0]).toMatchObject({ source: 'manual_finish', weight: 0.5 });
    expect(pending).toEqual([expect.objectContaining({ reason: 'manual_limit' })]);
  });

  it('endless games reach milestones at 5, 10, 30 and 100 hours', () => {
    const g = game({ endless: true, genres: ['shooter'], theme: 'military', playtimeMinutes: 31 * 60, claimed: true });
    const ms = run([g]).events.filter((e) => e.kind === 'milestone').map((e) => e.data.milestone);
    expect(ms).toEqual(['m1', 'm2', 'm3']);
    expect(run([g]).events.some((e) => e.kind === 'finish')).toBe(false);
  });
});

const ev = (over: Partial<GrowthEvent>): GrowthEvent => ({
  key: `k${++n}`, kind: 'finish', appid: String(n), genres: ['rpg'], theme: 'fantasy', source: 'steam_likely_finish',
  weight: 1, history: false, rewarded: true, data: {}, occurredAt: NOW, ...over,
});

describe('fold', () => {
  it('splits points 70/30 between primary and secondary genre', () => {
    const s = fold([ev({ genres: ['adventure', 'action'] })]);
    expect(s.traits.find((t) => t.genre === 'adventure')!.points).toBe(28);
    expect(s.traits.find((t) => t.genre === 'action')!.points).toBe(12);
    expect(s.materials.rope).toBe(14);
    expect(s.materials.iron).toBe(6);
  });

  it('playtime caps at 3 hours a day and 30 hours per game', () => {
    const days = Array.from({ length: 20 }, (_, i) => ev({ kind: 'playtime', key: `p${i}`, appid: 'x', data: { minutes: 600 }, source: 'steam_playtime' }));
    const s = fold(days);
    expect(s.traits.find((t) => t.genre === 'rpg')!.points).toBe(30);
    expect(s.materials.crystal).toBe(20);
  });

  it('history counts at 50%, capped at tier 3, with a welcome bundle of materials', () => {
    const hist = Array.from({ length: 20 }, () => ev({ history: true }));
    const s = fold(hist);
    expect(s.traits.find((t) => t.genre === 'rpg')!.points).toBe(100);
    expect(s.materials.crystal).toBe(100);
    expect(s.finishesAfterHatch).toBe(0);
  });

  it('a 1,500 h grinder of one endless game grows far less than a variety player', () => {
    const grinder = fold([
      ev({ kind: 'started', genres: ['shooter'] }),
      ...['m1', 'm2', 'm3', 'm4'].map((m) => ev({ kind: 'milestone', genres: ['shooter'], data: { milestone: m } })),
      ...Array.from({ length: 500 }, (_, i) => ev({ kind: 'playtime', key: `g${i}`, appid: 'cs', genres: ['shooter'], data: { minutes: 180 } })),
    ]);
    const shooter = grinder.traits.find((t) => t.genre === 'shooter')!;
    expect(shooter.points).toBe(10 + 55 + 30);
    expect(grinder.eligibleStage).toBe('hatchling');
  });

  it('evolution: Juvenile at 3 finishes and 4 genres, Adult needs 3 finishes after hatch', () => {
    expect(stageFor(3, 4, 0)).toBe('juvenile');
    expect(stageFor(3, 3, 3)).toBe('hatchling');
    expect(stageFor(10, 7, 2)).toBe('juvenile');
    expect(stageFor(10, 7, 3)).toBe('adult');
    expect(laterStage('juvenile', 'hatchling')).toBe('juvenile');
  });

  it('awards genre items on the 1st, 3rd and 6th finish and a theme item on the first', () => {
    const s = fold(Array.from({ length: 6 }, (_, i) => ev({ occurredAt: new Date(NOW.getTime() + i) })));
    expect(s.items.map((i) => i.id)).toEqual(['spell_tome', 'tiny_sword', 'tiny_cape', 'wizard_hat']);
  });

  it('landmark levels at 1, 3 and 6 theme credits; wildcards count once assigned', () => {
    const s = fold([ev({ theme: 'western' }), ev({ theme: 'western' }), ev({ theme: 'wildcard' }), ev({ kind: 'started', theme: 'japan' })]);
    expect(s.wildcardCredits).toBe(1);
    const lm = landmarks(s, { western: 1 });
    expect(lm.find((l) => l.theme === 'western')).toMatchObject({ credits: 3, level: 2, nextLevelAt: 6 });
    expect(lm.find((l) => l.theme === 'japan')).toMatchObject({ level: 0, corner: true });
    expect(lm.find((l) => l.theme === 'space')).toMatchObject({ level: 0, corner: false });
  });

  it('a ring every 2 finishes, at most 2 rings from history, up to 24 x 24', () => {
    expect(fold(Array.from({ length: 10 }, () => ev({ history: true }))).islandSize).toBe(16);
    expect(fold([...Array.from({ length: 10 }, () => ev({ history: true })), ev({}), ev({})]).islandSize).toBe(18);
    expect(fold(Array.from({ length: 30 }, () => ev({}))).islandSize).toBe(24);
  });

  it('trait tiers at 10, 40, 100, 200, 350', () => {
    expect([9, 10, 40, 99, 100, 350].map(tierFor)).toEqual([0, 1, 2, 2, 3, 5]);
  });
});

describe('mood (never punishing)', () => {
  it('excited after a finish today, curious after a new genre, cozy after 3 play days', () => {
    expect(mood([ev({ occurredAt: ago(0.5) })], [], NOW)).toBe('excited');
    expect(mood([ev({ kind: 'new_genre', occurredAt: ago(1.5) })], [], NOW)).toBe('curious');
    expect(mood([], [ago(0.2), ago(1.2), ago(3.2)], NOW)).toBe('cozy');
  });
  it('sleepy after 10 quiet days, content otherwise; history never makes it excited', () => {
    expect(mood([], [ago(11)], NOW)).toBe('sleepy');
    expect(mood([], [ago(4)], NOW)).toBe('content');
    expect(mood([ev({ history: true })], [], NOW)).toBe('content');
  });
});

describe('materialsEarned', () => {
  it('splits what new events add by game, and adds playtime to a day already stored', () => {
    const rpg = game({ genres: ['rpg'] }), cozy = game({ genres: ['cozy'] });
    const existing = run([rpg]).events; // started + new genre for the RPG
    const pt = (appid: string, genres: string[], minutes: number): GrowthEvent => ({
      key: `playtime:${appid}:2026-11-29`, kind: 'playtime', appid, genres, theme: 'fantasy', source: 'steam_playtime',
      weight: 1, history: false, rewarded: true, data: { minutes, day: '2026-11-29' }, occurredAt: NOW,
    });
    const stored = [...existing, pt(rpg.appid, ['rpg'], 60)];
    const fresh = [...run([rpg, cozy], existing).events, pt(rpg.appid, ['rpg'], 60)];
    const { total, games } = materialsEarned(stored, fresh);
    expect(total).toEqual({ crystal: 1, petals: 10 }); // a second hour of the RPG; the cozy game's start and genre bonus
    expect(games).toEqual(expect.arrayContaining([
      { appid: rpg.appid, materials: { crystal: 1 } },
      { appid: cozy.appid, materials: { petals: 10 } },
    ]));
  });
});
