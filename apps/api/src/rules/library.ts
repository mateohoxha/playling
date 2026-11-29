// Library-level rules used at hatch: when a game counts as started, and the player's top genres.
import { growthRules } from './data.js';

export interface PlayedGame {
  playtimeMinutes: number;
  achievementsUnlocked: number | null; // null = unknown or the game has no achievements
  genres: string[];
}

/** 30 minutes with at least one achievement, otherwise 2 hours. Stops card idlers. */
export function isStarted(g: Pick<PlayedGame, 'playtimeMinutes' | 'achievementsUnlocked'>): boolean {
  const r = growthRules.game_started;
  if (g.playtimeMinutes >= r.min_minutes_without_achievement) return true;
  return g.playtimeMinutes >= r.min_minutes_with_achievement && (g.achievementsUnlocked ?? 0) > 0;
}

/** Started games that need an achievement check to decide (between 30 minutes and 2 hours). */
export function needsAchievementCheck(playtimeMinutes: number): boolean {
  const r = growthRules.game_started;
  return playtimeMinutes >= r.min_minutes_with_achievement && playtimeMinutes < r.min_minutes_without_achievement;
}

export type StartedGame = Pick<PlayedGame, 'playtimeMinutes' | 'genres'>;

/** Genres weighted across started games, 70/30 between primary and secondary, playtime breaking ties. */
export function genreWeights(started: StartedGame[]): Array<{ genre: string; weight: number; minutes: number }> {
  const split = growthRules.trait_points.genre_split;
  const w: Record<string, { weight: number; minutes: number }> = {};
  for (const g of started) {
    g.genres.forEach((genre, i) => {
      const share = g.genres.length === 1 ? split.single_genre : i === 0 ? split.primary : split.secondary;
      w[genre] ??= { weight: 0, minutes: 0 };
      w[genre].weight += share;
      w[genre].minutes += g.playtimeMinutes * share;
    });
  }
  return Object.entries(w)
    .map(([genre, v]) => ({ genre, ...v }))
    .sort((a, b) => b.weight - a.weight || b.minutes - a.minutes);
}

export const topGenres = (started: StartedGame[], n = 2) => genreWeights(started).slice(0, n).map((x) => x.genre);
