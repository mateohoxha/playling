// Typed calls to the Playling API.
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';

export interface Gene { id: string; name: string; drawn: boolean }
export interface Creature {
  id: string;
  code: string;
  hatchNumber: number;
  hatchLabel: string;
  stage: 'hatchling' | 'juvenile' | 'adult';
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
  stage: 'egg' | Creature['stage'];
  canHatch: boolean;
  hatchBlock: HatchBlock | null;
}
export interface LibraryGame {
  appid: string;
  name: string;
  playtimeMinutes: number;
  started: boolean;
  genres: { id: string; name: string }[];
  theme: { id: string; name: string };
  endless: boolean;
}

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
