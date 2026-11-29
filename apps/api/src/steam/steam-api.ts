// Thin client for the Steam endpoints Playling uses. Keyless endpoints work without STEAM_API_KEY.
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { REDIS } from '../redis/redis.module.js';

export interface OwnedGame {
  appid: string;
  name: string;
  playtimeMinutes: number;
  lastPlayedAt: Date | null;
}
export interface PlayerSummary {
  personaName: string | null;
  avatarUrl: string | null;
}
export interface StoreItem {
  appid: string;
  name: string;
  tags: string[];
}

export interface AchievementCounts {
  unlocked: number;
  total: number;
  /** API names of the unlocked achievements. */
  names: string[];
}

export class SteamKeyMissingError extends Error {}

const TIMEOUT = 15_000;

@Injectable()
export class SteamApi {
  private readonly log = new Logger(SteamApi.name);
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig, @Inject(REDIS) private readonly redis: Redis) {}

  get hasKey() {
    return !!this.config.STEAM_API_KEY;
  }

  private async getJson(url: string): Promise<any> {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) throw new Error(`Steam ${new URL(url).pathname} answered ${res.status}`);
    return res.json();
  }

  private keyed(path: string, params: Record<string, string>) {
    if (!this.config.STEAM_API_KEY) throw new SteamKeyMissingError();
    const q = new URLSearchParams({ key: this.config.STEAM_API_KEY, ...params });
    return `https://api.steampowered.com/${path}?${q}`;
  }

  /** null when the profile's game details are private. Needs a key. */
  async getOwnedGames(steamId: string): Promise<OwnedGame[] | null> {
    const body = await this.getJson(
      this.keyed('IPlayerService/GetOwnedGames/v1/', {
        steamid: steamId,
        include_appinfo: 'true',
        include_played_free_games: 'true',
      }),
    );
    const games = body?.response?.games;
    if (!Array.isArray(games)) return null;
    return games.map((g: any) => ({
      appid: String(g.appid),
      name: g.name ?? `App ${g.appid}`,
      playtimeMinutes: g.playtime_forever ?? 0,
      lastPlayedAt: g.rtime_last_played ? new Date(g.rtime_last_played * 1000) : null,
    }));
  }

  /**
   * Unlocked and total achievements, plus the API names of the unlocked ones (for curated credits achievements).
   * null when the game has none or they can't be read. Needs a key.
   */
  async getAchievementCounts(steamId: string, appid: string): Promise<AchievementCounts | null> {
    const res = await fetch(this.keyed('ISteamUserStats/GetPlayerAchievements/v1/', { steamid: steamId, appid }), {
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok) return null; // 400 "Requested app has no stats", or a private profile
    const list = (await res.json())?.playerstats?.achievements;
    if (!Array.isArray(list)) return null;
    const unlocked = list.filter((a: any) => a.achieved === 1);
    return { unlocked: unlocked.length, total: list.length, names: unlocked.map((a: any) => String(a.apiname)) };
  }

  /** Persona name and avatar. Uses the Web API with a key, the public community profile without. */
  async getPlayerSummary(steamId: string): Promise<PlayerSummary> {
    try {
      if (this.hasKey) {
        const body = await this.getJson(this.keyed('ISteamUser/GetPlayerSummaries/v2/', { steamids: steamId }));
        const p = body?.response?.players?.[0];
        return { personaName: p?.personaname ?? null, avatarUrl: p?.avatarmedium ?? null };
      }
      const res = await fetch(`https://steamcommunity.com/profiles/${steamId}?xml=1`, { signal: AbortSignal.timeout(TIMEOUT) });
      const xml = await res.text();
      const tag = (name: string) => xml.match(new RegExp(`<${name}><!\\[CDATA\\[(.*?)\\]\\]></${name}>`))?.[1] ?? null;
      return { personaName: tag('steamID'), avatarUrl: tag('avatarMedium') };
    } catch (e) {
      this.log.warn(`Player summary failed for ${steamId}: ${(e as Error).message}`);
      return { personaName: null, avatarUrl: null };
    }
  }

  /** Steam tag id -> English name. Cached for a day. */
  async getTagNames(): Promise<Map<number, string>> {
    const cacheKey = 'steam:taglist:english';
    let raw = await this.redis.get(cacheKey);
    if (!raw) {
      const body = await this.getJson('https://api.steampowered.com/IStoreService/GetTagList/v1/?language=english');
      raw = JSON.stringify(body?.response?.tags ?? []);
      await this.redis.set(cacheKey, raw, 'EX', 24 * 3600);
    }
    // Trimmed: Steam's own "Dystopian " has a trailing space.
    return new Map((JSON.parse(raw) as Array<{ tagid: number; name: string }>).map((t) => [t.tagid, t.name.trim()]));
  }

  /** Names and top 20 user tags (most-voted first) for up to 50 apps per call. */
  async getStoreItems(appids: string[]): Promise<StoreItem[]> {
    const names = await this.getTagNames();
    const out: StoreItem[] = [];
    for (let i = 0; i < appids.length; i += 50) {
      const input = {
        ids: appids.slice(i, i + 50).map((appid) => ({ appid: Number(appid) })),
        context: { language: 'english', country_code: 'US' },
        data_request: { include_tag_count: 20 },
      };
      const body = await this.getJson(
        `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`,
      );
      for (const item of body?.response?.store_items ?? []) {
        if (item.success !== 1) continue;
        const tags = [...(item.tags ?? [])]
          .sort((a: any, b: any) => b.weight - a.weight)
          .map((t: any) => names.get(t.tagid))
          .filter((n: string | undefined): n is string => !!n);
        out.push({ appid: String(item.appid ?? item.id), name: item.name, tags });
      }
    }
    return out;
  }

  /** Steam's own store genres for one app. The store rate-limits this hard, so call it sparingly. */
  async getStoreGenres(appid: string): Promise<string[] | null> {
    try {
      const body = await this.getJson(`https://store.steampowered.com/api/appdetails?appids=${appid}&filters=genres&l=english`);
      const data = body?.[appid];
      return data?.success ? (data.data?.genres ?? []).map((g: any) => g.description as string) : null;
    } catch {
      return null;
    }
  }
}
