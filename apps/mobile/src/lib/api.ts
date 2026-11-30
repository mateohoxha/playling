// Typed calls to the Playling API.
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';

export interface Gene { id: string; name: string; drawn: boolean }
export interface Creature {
  id: string;
  code: string;
  hatchNumber: number;
  hatchLabel: string;
  stage: 'hatchling' | 'juvenile' | 'adult';
  stageSeen: 'hatchling' | 'juvenile' | 'adult';
  equipped: Equipped;
  genes: Record<'body' | 'palette' | 'pattern' | 'eyes' | 'ears_horns' | 'tail' | 'mutation', Gene>;
  rarity: {
    tier: string;
    tierName: string;
    rarerThanPercent: number;
    rarestGene: { gene: string; option: string; oneIn: number };
    genes: Record<string, { option: string; name: string; tier: string; oneIn: number }>;
  };
  hatchedAt: string;
}
export type HatchBlock = 'no_steam' | 'not_synced' | 'private_profile' | 'no_started_game' | 'already_hatched';
export interface Me {
  user: { id: string; email: string };
  steam: {
    steamId: string;
    personaName: string | null;
    avatarUrl: string | null;
    visibility: 'public' | 'private' | 'unknown';
    demoLibrary: boolean;
    lastSyncedAt: string | null;
  } | null;
  library: { gamesPlayed: number; gamesStarted: number; topGenres: { id: string; name: string }[]; genresPlayed: number };
  creature: Creature | null;
  growth: Growth | null;
  stage: 'egg' | Creature['stage'];
  canHatch: boolean;
  hatchBlock: HatchBlock | null;
}
export type Slot = 'hat' | 'held' | 'back';
export type Equipped = Partial<Record<Slot, string>>;
export type StageId = 'egg' | 'hatchling' | 'juvenile' | 'adult';
export type MoodId = 'excited' | 'curious' | 'cozy' | 'content' | 'sleepy';
export interface Trait { trait: string; name: string; genre: string; points: number; tier: number; nextTierAt: number | null }
export interface Item {
  id: string;
  name: string;
  slot: Slot;
  genre: string | null;
  theme: string | null;
  earnedBy: string | null;
  earnedByName: string | null;
  /** Gold variant from a verified finish through a rare credits achievement. */
  gilded: boolean;
  gildedBy: string | null;
}
export interface Landmark { theme: string; name: string; landmark: string; credits: number; level: number; nextLevelAt: number | null; corner: boolean }
export interface Growth {
  stage: StageId;
  stageSeen: StageId;
  mood: { id: MoodId; line: string };
  traits: Trait[];
  materials: Record<string, number>;
  evolution: {
    finishes: number;
    finishesAfterHatch: number;
    genresPlayed: number;
    next: { stage: StageId; finishes: number; genresPlayed: number; finishesAfterHatch: number } | null;
  };
  items: Item[];
  equipped: Equipped;
  slots: number;
  landmarks: Landmark[];
  wildcardCredits: number;
  wildcardAssigned: number;
  islandSize: number;
  rings: number;
  pending: { appid: string; name: string; reason: 'playtime' | 'manual_limit'; minutesNeeded?: number }[];
  recent: { kind: string; game: string | null; genre: string | null; milestone: string | null; at: string }[];
}
export interface LibraryGame {
  appid: string;
  name: string;
  manual: boolean;
  playtimeMinutes: number;
  started: boolean;
  genres: { id: string; name: string }[];
  theme: { id: string; name: string };
  endless: boolean;
  status: 'finished' | 'pending' | 'can_claim' | 'playing' | 'not_started';
  finishSource: string | null;
  credits: { name: string; percent: number; gilded: boolean } | null;
  pending: { reason: 'playtime' | 'manual_limit'; minutesNeeded?: number } | null;
  milestones: { id: string; hours: number; reached: boolean }[];
}
export interface IslandObject {
  id: string;
  kind: 'landmark' | 'decoration' | 'prop';
  ref: string;
  x: number;
  y: number;
  footprint: number;
  art: string;
  name: string;
  level: number | null;
  refund?: Record<string, number> | null;
}
export interface Island {
  size: number;
  rings: number;
  window: { x0: number; y0: number; x1: number; y1: number };
  groundUrl: string;
  snapshotUrl: string;
  objects: IslandObject[];
  materials: { earned: Record<string, number>; free: Record<string, number> };
  catalog: { id: string; name: string; size: 'small' | 'medium' | 'large'; materials: string[]; cost: Record<string, number>; footprint: number; affordable: boolean; shop?: string; shopSet?: string | null }[];
  landmarks: Landmark[];
  /** Built landmarks waiting to be placed (free, from the Decorate tray). */
  landmarkTray: { theme: string; name: string; themeName: string; level: number; art: string; footprint: number }[];
  wildcardCredits: number;
  wildcardFree: number;
  nextRingAt: number | null;
  finishes: number;
}
/** What a Steam sync added: materials in total and per game (empty before hatching and on the first read). */
export interface SyncEarned {
  total: Record<string, number>;
  games: { appid: string; name: string; materials: Record<string, number> }[];
}
export interface SyncResponse { gamesPlayed: number; gamesStarted: number; genresPlayed: number; earned?: SyncEarned }
export interface Profile {
  code: string;
  hatchLabel: string;
  hatchedAt: string;
  stage: Creature['stage'];
  genes: Creature['genes'];
  rarity: Creature['rarity'];
  equipped: Equipped;
  mood: { id: MoodId; line: string };
  traits: Trait[];
  finishes: number;
  genresPlayed: number;
  itemsEarned: number;
  landmarks: { theme: string; landmark: string; level: number }[];
  island: { size: number; window: Island['window']; objects: IslandObject[]; groundUrl: string; snapshotUrl: string };
}
export interface Friend {
  code: string;
  hatchLabel: string;
  stage: Creature['stage'];
  genes: Creature['genes'];
  rarity: { tier: string; tierName: string };
  equipped: Equipped;
  addedAt: string;
}

export const MATERIAL_NAMES: Record<string, string> = {
  iron: 'Iron', rope: 'Rope', crystal: 'Crystal', stone: 'Stone', brass: 'Brass',
  rubber: 'Rubber', glass: 'Glass', wood: 'Wood', shadow_ink: 'Shadow ink', petals: 'Petals',
};
/** Which material each genre gives (data/genres.json). */
export const GENRE_MATERIAL: Record<string, string> = {
  action: 'iron', adventure: 'rope', rpg: 'crystal', strategy: 'stone', shooter: 'brass',
  sports: 'rubber', puzzle: 'glass', simulation: 'wood', horror: 'shadow_ink', cozy: 'petals',
};
/** Genre names short enough for a tile. */
export const GENRE_SHORT: Record<string, string> = {
  action: 'Action', adventure: 'Adventure', rpg: 'RPG', strategy: 'Strategy', shooter: 'Shooter',
  sports: 'Sports', puzzle: 'Puzzle', simulation: 'Simulation', horror: 'Horror', cozy: 'Cozy',
};
/** The genre that gives each material. */
export const MATERIAL_GENRE: Record<string, string> = Object.fromEntries(Object.entries(GENRE_MATERIAL).map(([g, m]) => [m, g]));
/** Each theme's landmark (data/themes.json). */
export const LANDMARK: Record<string, string> = {
  western: 'Frontier Saloon', fantasy: 'Little Castle', scifi: 'Neon Lab', military: 'Training Grounds', horror: 'Spooky Manor',
  japan: 'Hillside Shrine', cozy: 'Garden Cottage', postapoc: 'Scrap Bunker', sports: 'Mini Stadium', space: 'Launch Pad',
};
/** A landmark's art at a level (level 1 when not built yet). */
export const landmarkArt = (theme: string, level = 1) => `landmark_${theme}${level > 1 ? `_${Math.min(3, level)}` : ''}`;
export const GENRES: { id: string; name: string }[] = [
  { id: 'action', name: 'Action' }, { id: 'adventure', name: 'Adventure' }, { id: 'rpg', name: 'RPG' },
  { id: 'strategy', name: 'Strategy' }, { id: 'shooter', name: 'Shooter' }, { id: 'sports', name: 'Sports and racing' },
  { id: 'puzzle', name: 'Puzzle' }, { id: 'simulation', name: 'Simulation and building' }, { id: 'horror', name: 'Horror' },
  { id: 'cozy', name: 'Cozy and casual' },
];
export const THEMES: { id: string; name: string }[] = [
  { id: 'western', name: 'Western' }, { id: 'fantasy', name: 'Fantasy' }, { id: 'scifi', name: 'Sci-fi' },
  { id: 'military', name: 'Military' }, { id: 'horror', name: 'Horror' }, { id: 'japan', name: 'Japan' },
  { id: 'cozy', name: 'Cozy' }, { id: 'postapoc', name: 'Post-apocalyptic' }, { id: 'sports', name: 'Sports' },
  { id: 'space', name: 'Space' }, { id: 'wildcard', name: 'None of these' },
];
/** A creature code inside any text: a pasted link, a QR payload or the code itself. */
export const findCode = (text: string) => text.toUpperCase().match(/\b([A-Z]{4}-[0-9A-Z]{4})\b/)?.[1] ?? null;

export class ApiError extends Error {
  constructor(public status: number, message: string, public body: any) {
    super(message);
  }
}

export async function request<T>(path: string, init: { method?: string; body?: unknown; token?: string | null } = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const msg = Array.isArray(body?.message) ? body.message.join(', ') : (body?.message ?? `Request failed (${res.status})`);
    throw new ApiError(res.status, msg, body);
  }
  return body as T;
}
