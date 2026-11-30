// Growth: turns a player's games into an event log, and folds the log into creature and island state.
// See docs/growth-rules.md sections 4 to 11. Pure functions, so they are easy to test and replay.
import { credits, genres as genreList, growthRules as R, items as itemData, themes } from './data.js';

export type EventKind = 'started' | 'new_genre' | 'finish' | 'milestone' | 'playtime';
export type StageId = 'egg' | 'hatchling' | 'juvenile' | 'adult';
export type MoodId = 'excited' | 'curious' | 'cozy' | 'content' | 'sleepy';

export interface GrowthEvent {
  /** Dedupe key, unique per player: started:<appid>, finish:<appid>, playtime:<appid>:<day>, ... */
  key: string;
  kind: EventKind;
  appid: string | null;
  genres: string[];
  theme: string | null;
  /** A key of growth-rules.json > sources, or 'steam' / 'manual' for starts and milestones. */
  source: string;
  weight: number;
  /** Detected before the creature hatched (onboarding history, section 7). */
  history: boolean;
  /** False when a limit held the reward back (it still counts for genres played). */
  rewarded: boolean;
  data: {
    minutes?: number;
    milestone?: string;
    day?: string;
    /** Verified finishes: the curated credits achievement that proved it. */
    achievement?: string;
    /** Verified finish through a credits achievement fewer than 10% of players have: gilds an item. */
    gilded?: boolean;
  };
  occurredAt: Date;
}

export interface GameInput {
  appid: string;
  name: string;
  genres: string[];
  theme: string;
  endless: boolean;
  playtimeMinutes: number;
  started: boolean;
  achievementsUnlocked: number | null;
  achievementsTotal: number | null;
  manual: boolean;
  /** Manual games only: the player marked it finished. */
  markedFinished?: boolean;
  /** Steam games only: the player tapped "I finished it". */
  claimed?: boolean;
  /** Steam games only: the curated credits achievement (data/credits.json) the player has unlocked. */
  creditsAchievement?: string | null;
}

/** The curated credits achievement, if `api` is one for this game, with its global unlock share. */
export function creditsFor(appid: string, api: string | null | undefined): { api: string; name: string; percent: number } | null {
  if (!api) return null;
  const a = credits.games[appid]?.achievements.find((x) => x.api === api);
  return a ? { api, name: a.name ?? api, percent: a.percent ?? 100 } : null;
}

/** Which curated credits achievement (if any) is among a player's unlocked ones. */
export function unlockedCredits(appid: string, unlocked: string[]): string | null {
  const game = credits.games[appid];
  if (!game) return null;
  const have = new Set(unlocked);
  // Prefer the rarest one the player has, so a harder ending can gild an item.
  const found = game.achievements.filter((a) => have.has(a.api)).sort((a, b) => (a.percent ?? 100) - (b.percent ?? 100));
  return found[0]?.api ?? null;
}
export const hasCuratedCredits = (appid: string) => !!credits.games[appid];

export interface PendingFinish {
  appid: string;
  reason: 'playtime' | 'manual_limit';
  /** Minutes still needed, for "I'll celebrate when your playtime catches up". */
  minutesNeeded?: number;
}

const DAY = 86_400_000;
const genre = (id: string) => genreList.find((g) => g.id === id);
export const materialOf = (genreId: string) => genre(genreId)?.material ?? 'petals';
export const traitOf = (genreId: string) => genre(genreId)?.trait ?? 'charm';

/** Reference playtime in minutes: per-genre fallback until we have 20 finishers of a game. */
export function referenceMinutes(game: Pick<GameInput, 'genres'>): number {
  const hours = R.finish_detection.reference_time.fallback_hours_by_genre[game.genres[0]] ?? 8;
  return hours * 60;
}

/** Minutes a Steam claim needs before it counts. */
export function claimMinutes(game: Pick<GameInput, 'genres'>): number {
  const c = R.finish_detection.claim;
  return Math.max(c.min_playtime_hours_floor * 60, c.min_playtime_vs_reference * referenceMinutes(game));
}

/** Hours at which endless milestones m1..m4 are reached. */
export const MILESTONE_HOURS: Record<string, number> = { m1: 5, m2: 10, m3: 30, m4: 100 };

export interface DetectContext {
  now: Date;
  /** The creature hasn't hatched yet: everything found now is history. */
  history: boolean;
  /** Keys already stored for this player. */
  existing: Map<string, GrowthEvent>;
}

/**
 * Finds the events the player has earned that aren't stored yet. Idempotent: running it twice adds nothing.
 * Playtime events are added separately, from the change in playtime between syncs.
 */
export function detect(games: GameInput[], ctx: DetectContext): { events: GrowthEvent[]; pending: PendingFinish[] } {
  const { now, history, existing } = ctx;
  const out: GrowthEvent[] = [];
  const pending: PendingFinish[] = [];
  const all = () => [...existing.values(), ...out];
  const has = (key: string) => existing.has(key) || out.some((e) => e.key === key);
  const add = (e: Omit<GrowthEvent, 'history' | 'occurredAt' | 'rewarded' | 'data'> & Partial<GrowthEvent>) => {
    out.push({ history, occurredAt: now, rewarded: true, data: {}, ...e });
  };
  const within = (e: GrowthEvent, days: number) => now.getTime() - e.occurredAt.getTime() < days * DAY;

  // Stable order, so the same library always yields the same events.
  const sorted = [...games].sort((a, b) => b.playtimeMinutes - a.playtimeMinutes || a.appid.localeCompare(b.appid));

  for (const g of sorted) {
    if (!g.started) continue;
    const src = g.manual ? 'manual' : 'steam';

    // Started: 10 points, but only 5 new games a week give the reward (stops card idlers).
    if (!has(`started:${g.appid}`)) {
      const recent = all().filter((e) => e.kind === 'started' && !e.history && e.rewarded && within(e, 7)).length;
      add({
        key: `started:${g.appid}`, kind: 'started', appid: g.appid, genres: g.genres, theme: g.theme, source: src, weight: 1,
        rewarded: history || recent < R.game_started.max_rewarded_per_week,
      });
    }
    // First game in a genre: a bonus for that genre.
    for (const id of g.genres) {
      if (!has(`new_genre:${id}`)) add({ key: `new_genre:${id}`, kind: 'new_genre', appid: g.appid, genres: [id], theme: null, source: src, weight: 1 });
    }

    if (g.endless) {
      for (const [m, hours] of Object.entries(MILESTONE_HOURS)) {
        if (g.playtimeMinutes >= hours * 60 && !has(`milestone:${g.appid}:${m}`)) {
          add({ key: `milestone:${g.appid}:${m}`, kind: 'milestone', appid: g.appid, genres: g.genres, theme: g.theme, source: g.manual ? 'manual_playtime' : 'steam_playtime', weight: 1, data: { milestone: m } });
        }
      }
      continue;
    }

    if (has(`finish:${g.appid}`)) continue;
    const finish = (source: string, data: GrowthEvent['data'] = {}) =>
      add({ key: `finish:${g.appid}`, kind: 'finish', appid: g.appid, genres: g.genres, theme: g.theme, source, weight: R.sources[source].weight, data });

    if (g.manual) {
      if (!g.markedFinished) continue;
      const recentManual = all().filter((e) => e.kind === 'finish' && e.source === 'manual_finish' && !e.history && within(e, 7)).length;
      if (history || recentManual < R.manual_limits.max_manual_finishes_per_7_days) finish('manual_finish');
      else pending.push({ appid: g.appid, reason: 'manual_limit' });
      continue;
    }

    // Curated credits achievement first: a verified finish at full weight.
    const credit = creditsFor(g.appid, g.creditsAchievement);
    if (credit) {
      finish('steam_verified_finish', { achievement: credit.api, gilded: credit.percent < credits.gilded_max_percent });
      continue;
    }

    const t = R.finish_detection.threshold;
    const total = g.achievementsTotal ?? 0;
    if (total > 0 && (g.achievementsUnlocked ?? 0) / total >= t.min_achievement_share && g.playtimeMinutes >= t.min_playtime_vs_reference * referenceMinutes(g)) {
      finish('steam_likely_finish');
    } else if (g.claimed) {
      const need = claimMinutes(g);
      if (g.playtimeMinutes >= need) finish('steam_claimed_finish');
      else pending.push({ appid: g.appid, reason: 'playtime', minutesNeeded: Math.ceil(need - g.playtimeMinutes) });
    }
  }
  return { events: out, pending };
}

// ---------------------------------------------------------------------------------------------
// Folding the log into state

export interface TraitState { trait: string; name: string; genre: string; points: number; tier: number; nextTierAt: number | null }
export interface ItemAward {
  id: string;
  name: string;
  slot: 'hat' | 'held' | 'back';
  genre: string | null;
  theme: string | null;
  earnedBy: string | null;
  /** Gold variant, from a verified finish through a rare credits achievement. */
  gilded: boolean;
  /** The game whose finish gilded it. */
  gildedBy: string | null;
}
export interface LandmarkState { theme: string; name: string; landmark: string; credits: number; level: number; nextLevelAt: number | null; corner: boolean }

export interface GrowthState {
  traits: TraitState[];
  materials: Record<string, number>;
  finishes: number;
  finishesAfterHatch: number;
  genresPlayed: string[];
  eligibleStage: Exclude<StageId, 'egg'>;
  items: ItemAward[];
  themeCredits: Record<string, number>;
  wildcardCredits: number;
  /** Themes with a started game: their corner exists before any landmark. */
  startedThemes: string[];
  rings: number;
  islandSize: number;
}

const TIERS = R.trait_points.tiers;
export const tierFor = (points: number) => TIERS.reduce((t, x) => (points >= x.points ? x.tier : t), 0);
const nextTierAt = (points: number) => TIERS.find((x) => points < x.points)?.points ?? null;

/** 70/30 between primary and secondary genre. */
function split(genres: string[]): Array<[string, number]> {
  const s = R.trait_points.genre_split;
  if (genres.length <= 1) return genres.map((g) => [g, s.single_genre]);
  return [[genres[0], s.primary], [genres[1], s.secondary]];
}

/** A finished game, or an endless game's 30-hour milestone, counted once for unlocks. */
const isFinishUnit = (e: GrowthEvent) => e.kind === 'finish' || (e.kind === 'milestone' && e.data.milestone === 'm3');

export function fold(events: GrowthEvent[]): GrowthState {
  const T = R.trait_points, M = R.materials, H = R.onboarding_history;
  const traitLive: Record<string, number> = {}, traitHist: Record<string, number> = {};
  const matLive: Record<string, number> = {}, matHist: Record<string, number> = {};
  const give = (genres: string[], trait: number, mat: number, history: boolean) => {
    for (const [g, share] of split(genres)) {
      const tb = history ? traitHist : traitLive, mb = history ? matHist : matLive;
      tb[g] = (tb[g] ?? 0) + trait * share;
      mb[materialOf(g)] = (mb[materialOf(g)] ?? 0) + mat * share;
    }
  };

  const playtime = new Map<string, { genres: string[]; weight: number; hist: number; live: number }>();
  const sorted = [...events].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime() || a.key.localeCompare(b.key));

  for (const e of sorted) {
    switch (e.kind) {
      case 'started':
        if (e.rewarded) give(e.genres, T.game_started, M.game_started, e.history);
        break;
      case 'new_genre':
        give(e.genres, T.first_game_in_genre_bonus, M.first_game_in_genre_bonus, e.history);
        break;
      case 'finish':
        give(e.genres, T.finish * e.weight, M.finish * e.weight, e.history);
        break;
      case 'milestone': {
        const m = e.data.milestone as 'm1' | 'm2' | 'm3' | 'm4';
        give(e.genres, T.endless_milestones[m] * e.weight, M.endless_milestones[m] * e.weight, e.history);
        break;
      }
      case 'playtime': {
        // Hours count a little and cap fast: 3 a day, 30 per game (20 for materials).
        const p = playtime.get(e.appid!) ?? { genres: e.genres, weight: e.weight, hist: 0, live: 0 };
        const hours = (e.data.minutes ?? 0) / 60;
        if (e.history) p.hist += hours;
        else p.live += Math.min(T.playtime_daily_cap, hours);
        playtime.set(e.appid!, p);
        break;
      }
    }
  }
  for (const p of playtime.values()) {
    for (const [cap, per, kind] of [[T.playtime_per_game_cap, T.playtime_per_hour, 'trait'], [M.playtime_per_game_cap, M.playtime_per_hour, 'mat']] as const) {
      const hist = Math.min(cap, p.hist);
      const live = Math.min(cap, p.hist + p.live) - hist;
      if (kind === 'trait') { give(p.genres, hist * per * p.weight, 0, true); give(p.genres, live * per * p.weight, 0, false); }
      else { give(p.genres, 0, hist * per * p.weight, true); give(p.genres, 0, live * per * p.weight, false); }
    }
  }

  const histCap = TIERS.find((t) => t.tier === H.trait_tier_cap_from_history)!.points;
  const traits: TraitState[] = genreList.map((g) => {
    const points = Math.floor(Math.min(histCap, (traitHist[g.id] ?? 0) * H.trait_points_weight) + (traitLive[g.id] ?? 0));
    return { trait: g.trait, name: g.trait_name, genre: g.id, points, tier: tierFor(points), nextTierAt: nextTierAt(points) };
  }).sort((a, b) => b.points - a.points);

  const materials: Record<string, number> = {};
  for (const g of genreList) {
    materials[g.material] = Math.floor(Math.min(100, (matHist[g.material] ?? 0) * 0.5) + (matLive[g.material] ?? 0));
  }

  // Unlocks count every accepted finish as 1.
  const units = sorted.filter(isFinishUnit);
  const finishes = units.length;
  const finishesAfterHatch = units.filter((e) => !e.history).length;
  const genresPlayed = [...new Set(sorted.filter((e) => e.kind === 'started').flatMap((e) => e.genres))];

  const items = awardItems(units, sorted);
  const added = new Set<string>();
  for (const e of sorted) if (isFinishUnit(e)) added.add(e.key);

  const themeCredits: Record<string, number> = {};
  let wildcardCredits = 0;
  for (const e of sorted) {
    const credit = e.kind === 'finish' || (e.kind === 'milestone' && ['m1', 'm3', 'm4'].includes(e.data.milestone ?? ''));
    if (!credit) continue;
    if (!e.theme || e.theme === 'wildcard') wildcardCredits++;
    else themeCredits[e.theme] = (themeCredits[e.theme] ?? 0) + 1;
  }
  const startedThemes = [...new Set(sorted.filter((e) => e.kind === 'started' && e.theme && e.theme !== 'wildcard').map((e) => e.theme!))];

  const histUnits = units.length - finishesAfterHatch;
  const I = R.island;
  const maxRings = (I.max_size_v1 - I.start_size) / 2;
  const rings = Math.min(maxRings, Math.floor((Math.min(histUnits, H.island_rings_cap_from_history * I.ring_every_finishes) + finishesAfterHatch) / I.ring_every_finishes));

  return {
    traits,
    materials,
    finishes,
    finishesAfterHatch,
    genresPlayed,
    eligibleStage: stageFor(finishes, genresPlayed.length, finishesAfterHatch),
    items,
    themeCredits,
    wildcardCredits,
    startedThemes,
    rings,
    islandSize: I.start_size + rings * 2,
  };
}

/** Juvenile: 3 finishes and 4 genres. Adult: 10 finishes, 7 genres, 3 finishes after hatch. */
/** Stored events plus new ones: a new playtime row on a day already stored adds its minutes, as the database does. */
export function mergeEvents(existing: Iterable<GrowthEvent>, fresh: GrowthEvent[]): GrowthEvent[] {
  const all = new Map([...existing].map((e) => [e.key, e]));
  for (const e of fresh) {
    const cur = all.get(e.key);
    if (!cur) all.set(e.key, e);
    else if (e.kind === 'playtime') all.set(e.key, { ...cur, data: { ...cur.data, minutes: (cur.data.minutes ?? 0) + (e.data.minutes ?? 0) } });
  }
  return [...all.values()];
}

const gained = (before: Record<string, number>, after: Record<string, number>) =>
  Object.fromEntries(Object.entries(after).map(([m, n]) => [m, n - (before[m] ?? 0)]).filter(([, n]) => (n as number) > 0)) as Record<string, number>;

/**
 * Materials that new events add, in total and per game (for the "materials earned" popup after a sync).
 * Each game's share is what its events alone would add, so rounding can make the shares differ from the total by a point.
 */
export function materialsEarned(existing: GrowthEvent[], fresh: GrowthEvent[]) {
  const before = fold(existing).materials;
  const total = gained(before, fold(mergeEvents(existing, fresh)).materials);
  const byApp = new Map<string, GrowthEvent[]>();
  for (const e of fresh) if (e.appid) byApp.set(e.appid, [...(byApp.get(e.appid) ?? []), e]);
  const games = [...byApp].map(([appid, evs]) => ({ appid, materials: gained(before, fold(mergeEvents(existing, evs)).materials) }))
    .filter((g) => Object.keys(g.materials).length > 0);
  return { total, games };
}

export function stageFor(finishes: number, genresPlayed: number, finishesAfterHatch: number): Exclude<StageId, 'egg'> {
  const [, , juv, adult] = R.evolution.stages as Array<{ requires: any }>;
  if (finishes >= adult.requires.finishes && genresPlayed >= adult.requires.genres_played && finishesAfterHatch >= adult.requires.finishes_after_hatch) return 'adult';
  if (finishes >= juv.requires.finishes && genresPlayed >= juv.requires.genres_played) return 'juvenile';
  return 'hatchling';
}

export const STAGE_ORDER: StageId[] = ['egg', 'hatchling', 'juvenile', 'adult'];
/** Stages never go back. */
export const laterStage = <S extends StageId>(a: S, b: S): S => (STAGE_ORDER.indexOf(a) >= STAGE_ORDER.indexOf(b) ? a : b);

export function slotsFor(stage: StageId): number {
  const s = (R.evolution.stages as Array<{ id: string; slots?: number }>).find((x) => x.id === stage);
  return s?.slots ?? 0;
}

/**
 * Genre items on the 1st, 3rd and 6th finish in a genre (primary only); a theme item on the first finish in a theme.
 * A gilded finish (verified, rare credits achievement) gilds the earliest earned, not yet gilded item of its genre.
 */
function awardItems(units: GrowthEvent[], _all: GrowthEvent[]): ItemAward[] {
  const out: ItemAward[] = [];
  const perGenre: Record<string, number> = {};
  const themesSeen = new Set<string>();
  const at = [1, 3, 6];
  for (const e of units) {
    const g = e.genres[0];
    if (g) {
      perGenre[g] = (perGenre[g] ?? 0) + 1;
      const idx = at.indexOf(perGenre[g]);
      const item = itemData.genre_items[g]?.[idx];
      if (idx >= 0 && item) out.push({ ...item, genre: g, theme: null, earnedBy: e.appid, gilded: false, gildedBy: null });
      if (e.kind === 'finish' && e.data.gilded) {
        const target = out.find((i) => i.genre === g && !i.gilded);
        if (target) Object.assign(target, { gilded: true, gildedBy: e.appid });
      }
    }
    if (e.theme && e.theme !== 'wildcard' && !themesSeen.has(e.theme)) {
      themesSeen.add(e.theme);
      const item = itemData.theme_items[e.theme];
      if (item) out.push({ ...item, genre: null, theme: e.theme, earnedBy: e.appid, gilded: false, gildedBy: null });
    }
  }
  return out;
}

/** What `equipped` stores for a worn item: the gilded variant's art id when the item is gilded. */
export const wornId = (item: Pick<ItemAward, 'id' | 'gilded'>) => (item.gilded ? `${item.id}_gilded` : item.id);
/** Equipped ids brought up to date with the items' gilding (an item can be gilded after it was put on). */
export function withGilding(equipped: Partial<Record<string, string>>, items: ItemAward[]) {
  const out: Record<string, string> = {};
  for (const [slot, id] of Object.entries(equipped)) {
    if (!id) continue;
    const item = items.find((i) => i.id === id.replace(/_gilded$/, ''));
    out[slot] = item ? wornId(item) : id;
  }
  return out;
}

/** Landmark levels from theme credits, plus wildcard credits the player assigned. */
export function landmarks(state: Pick<GrowthState, 'themeCredits' | 'startedThemes'>, assigned: Record<string, number>): LandmarkState[] {
  const levels = R.landmarks.levels;
  return themes.map((t) => {
    const credits = (state.themeCredits[t.id] ?? 0) + (assigned[t.id] ?? 0);
    const level = levels.reduce((l, x) => (credits >= x.credits ? x.level : l), 0);
    return {
      theme: t.id, name: t.name, landmark: t.landmark, credits, level,
      nextLevelAt: levels.find((x) => credits < x.credits)?.credits ?? null,
      corner: level > 0 || state.startedThemes.includes(t.id),
    };
  });
}

// ---------------------------------------------------------------------------------------------
// Mood: face and idle animation only, never growth. First match wins.

export function mood(events: GrowthEvent[], playDays: Date[], now: Date): MoodId {
  const ago = (d: Date) => now.getTime() - d.getTime();
  const live = events.filter((e) => !e.history);
  if (live.some((e) => (isFinishUnit(e) || e.kind === 'started') && ago(e.occurredAt) < DAY)) return 'excited';
  if (live.some((e) => e.kind === 'new_genre' && ago(e.occurredAt) < 2 * DAY)) return 'curious';

  const activity = [...playDays, ...live.map((e) => e.occurredAt)];
  const days = new Set(activity.filter((d) => ago(d) < 5 * DAY && ago(d) >= 0).map((d) => d.toISOString().slice(0, 10)));
  if (days.size >= 3) return 'cozy';
  if (activity.length) {
    const latest = Math.max(...activity.map((d) => d.getTime()));
    if (now.getTime() - latest >= 10 * DAY) return 'sleepy';
  }
  return 'content';
}

/** What the creature says, gently. Never guilt. */
export const MOOD_LINES: Record<MoodId, string> = {
  excited: 'Something new happened! I can feel it.',
  curious: 'A whole new kind of game. What is it like?',
  cozy: "We've been playing a lot lately. I like it.",
  content: 'All good here.',
  sleepy: 'Zzz… wake me when you play something.',
};
