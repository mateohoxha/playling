// Loads the game rules from the repo's data/ folder (the single source of truth).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const dataDir = process.env.DATA_DIR ?? join(import.meta.dirname, '../../../../data');
const load = <T>(file: string): T => JSON.parse(readFileSync(join(dataDir, file), 'utf8')) as T;

export type Tier = 'common' | 'uncommon' | 'rare' | 'epic';
export interface GeneOption {
  id: string;
  name: string;
  tier: Tier;
  odds: number;
  affinity?: string;
  drawn?: boolean;
}
export interface DnaData {
  genes: Record<string, { layer: string; options: GeneOption[] }>;
  library_nudge: { max_multiplier: number; only_tiers: Tier[] };
}
export interface Genre {
  id: string;
  name: string;
  trait: string;
  trait_name: string;
  material: string;
  material_name: string;
}
export interface Theme {
  id: string;
  name: string;
  landmark: string;
}
export interface TagMap {
  algorithm: {
    tags_considered: number;
    store_genre_weight: number;
    max_genres_per_game: number;
    secondary_genre_min_ratio: number;
    theme_min_score: number;
    no_genre_fallback: string;
    no_theme_fallback: string;
  };
  ignored_tags: string[];
  genre_tags: Record<string, Record<string, number>>;
  theme_tags: Record<string, Record<string, number>>;
  store_genres: Record<string, string | null>;
  endless_detection: { tag_points: Record<string, number>; threshold: number };
  app_overrides: Record<string, { name: string; genres: string[]; theme: string | null; endless: boolean }>;
}
export interface GrowthRules {
  game_started: { min_minutes_with_achievement: number; min_minutes_without_achievement: number };
  trait_points: { genre_split: { primary: number; secondary: number; single_genre: number } };
}

export const dna = load<DnaData>('dna.json');
export const genres = load<{ genres: Genre[] }>('genres.json').genres;
export const themes = load<{ themes: Theme[] }>('themes.json').themes;
export const tagMap = load<TagMap>('steam-tag-map.json');
export const growthRules = load<GrowthRules>('growth-rules.json');

/** Gene names in a fixed order. New genes go at the end. */
export const GENE_NAMES = ['body', 'palette', 'pattern', 'eyes', 'ears_horns', 'tail', 'mutation'] as const;
export type GeneName = (typeof GENE_NAMES)[number];
export type Genes = Record<GeneName, string>;
