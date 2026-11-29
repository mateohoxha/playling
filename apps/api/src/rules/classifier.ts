// Steam game -> Playling genres and theme. See docs/steam-mapping.md.
import { tagMap } from './data.js';

export interface GameLabels {
  appid: string;
  /** Steam user tags by name, most-voted first. */
  tags: string[];
  /** Steam store genres by name, for example "Action". */
  storeGenres?: string[];
}
export interface Classification {
  genres: string[];
  theme: string; // a theme id, or "wildcard"
  endless: boolean;
  overridden: boolean;
}

const A = tagMap.algorithm;
const ignored = new Set(tagMap.ignored_tags);
const rankWeight = (rank: number) => 1 / (1 + 0.15 * rank);

export function classify(game: GameLabels): Classification {
  const genreScores: Record<string, number> = {};
  const themeScores: Record<string, number> = {};
  game.tags.slice(0, A.tags_considered).forEach((tag, rank) => {
    if (ignored.has(tag)) return;
    const rw = rankWeight(rank);
    for (const [g, w] of Object.entries(tagMap.genre_tags[tag] ?? {})) genreScores[g] = (genreScores[g] ?? 0) + w * rw;
    for (const [t, w] of Object.entries(tagMap.theme_tags[tag] ?? {})) themeScores[t] = (themeScores[t] ?? 0) + w * rw;
  });
  for (const sg of game.storeGenres ?? []) {
    const g = tagMap.store_genres[sg];
    if (g) genreScores[g] = (genreScores[g] ?? 0) + A.store_genre_weight;
  }

  const ranked = Object.entries(genreScores).sort((a, b) => b[1] - a[1]);
  let genres = ranked.length ? [ranked[0][0]] : [A.no_genre_fallback];
  if (ranked[1] && ranked[1][1] >= A.secondary_genre_min_ratio * ranked[0][1]) genres.push(ranked[1][0]);

  const themeRanked = Object.entries(themeScores).sort((a, b) => b[1] - a[1]);
  let theme = themeRanked.length && themeRanked[0][1] >= A.theme_min_score ? themeRanked[0][0] : A.no_theme_fallback;

  const ed = tagMap.endless_detection;
  let endless = game.tags.reduce((s, t) => s + (ed.tag_points[t] ?? 0), 0) >= ed.threshold;

  const override = tagMap.app_overrides[game.appid];
  if (override) {
    genres = override.genres ?? genres;
    theme = override.theme ?? theme;
    endless = override.endless ?? endless;
  }
  return { genres: genres.slice(0, A.max_genres_per_game), theme, endless, overridden: !!override };
}

/** How many of a game's tags the map knows. Few known tags means store genres are worth fetching. */
export function knownTagCount(tags: string[]): number {
  return tags.filter((t) => !ignored.has(t) && (tagMap.genre_tags[t] || tagMap.theme_tags[t])).length;
}
