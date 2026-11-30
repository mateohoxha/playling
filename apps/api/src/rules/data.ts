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
  app_overrides: Record<string, { name: string; genres?: string[]; theme?: string | null; endless?: boolean }>;
}
type Milestones = { m1: number; m2: number; m3: number; m4: number };
export interface GrowthRules {
  sources: Record<string, { weight: number; label: string }>;
  game_started: { min_minutes_with_achievement: number; min_minutes_without_achievement: number; max_rewarded_per_week: number };
  trait_points: {
    game_started: number;
    first_game_in_genre_bonus: number;
    finish: number;
    playtime_per_hour: number;
    playtime_daily_cap: number;
    playtime_per_game_cap: number;
    endless_milestones: Milestones;
    genre_split: { primary: number; secondary: number; single_genre: number };
    tiers: Array<{ tier: number; points: number }>;
  };
  materials: {
    game_started: number;
    first_game_in_genre_bonus: number;
    finish: number;
    playtime_per_hour: number;
    playtime_daily_cap: number;
    playtime_per_game_cap: number;
    endless_milestones: Milestones;
    duplicate_item_bonus: number;
  };
  finish_detection: {
    threshold: { min_achievement_share: number; min_playtime_vs_reference: number };
    claim: { min_playtime_vs_reference: number; min_playtime_hours_floor: number };
    reference_time: { fallback_hours_by_genre: Record<string, number> };
  };
  manual_limits: { max_manual_finishes_per_7_days: number; max_manual_hours_per_game_per_day: number };
  onboarding_history: { trait_points_weight: number; trait_tier_cap_from_history: number; island_rings_cap_from_history: number };
  evolution: { stages: Array<{ id: string; name: string; requires: unknown; slots?: number; sprite_px?: number }> };
  landmarks: { levels: Array<{ level: number; credits: number }> };
  island: {
    start_size: number;
    max_size_v1: number;
    ring_every_finishes: number;
    decoration_costs: Record<'small' | 'medium' | 'large', { amount: number; materials: number }>;
  };
}
export interface Item { id: string; name: string; slot: 'hat' | 'held' | 'back' }
export interface ItemsData { genre_items: Record<string, Item[]>; theme_items: Record<string, Item> }
/** `shop` names the shop set of a paid decoration: no materials, and it can't be built until bought. */
export interface Decoration { id: string; name: string; size: 'small' | 'medium' | 'large'; materials: string[]; shop?: string }
export interface DecorationsData {
  decorations: Decoration[];
  shop_sets: Record<string, string>;
  theme_props: Record<string, Array<{ id: string; name: string }>>;
  theme_ground: Record<string, string>;
}

export const dna = load<DnaData>('dna.json');
export const genres = load<{ genres: Genre[] }>('genres.json').genres;
export const themes = load<{ themes: Theme[] }>('themes.json').themes;
export const tagMap = load<TagMap>('steam-tag-map.json');
export const growthRules = load<GrowthRules>('growth-rules.json');
export const items = load<ItemsData>('items.json');
export const decorations = load<DecorationsData>('decorations.json');
export interface CreditsGame {
  name: string;
  evidence: 'description' | 'hidden';
  note?: string;
  achievements: Array<{ api: string; name?: string; percent?: number }>;
}
export interface CreditsData { gilded_max_percent: number; games: Record<string, CreditsGame> }
export const credits = load<CreditsData>('credits.json');
export const allItems: Item[] = [...Object.values(items.genre_items).flat(), ...Object.values(items.theme_items)];

/** Gene names in a fixed order. New genes go at the end. */
export const GENE_NAMES = ['body', 'palette', 'pattern', 'eyes', 'ears_horns', 'tail', 'mutation'] as const;
export type GeneName = (typeof GENE_NAMES)[number];
export type Genes = Record<GeneName, string>;
