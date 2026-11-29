// Our game catalogue: Steam labels in, Playling genres and theme out, refreshed weekly.
import { Injectable, Logger } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { inArray, sql } from 'drizzle-orm';
import { schema, type Database } from '../db/database.js';
import { classify, knownTagCount } from '../rules/classifier.js';
import { SteamApi } from './steam-api.js';

const STALE_MS = 7 * 24 * 3600 * 1000;
/** Store genres only for games whose tags say little, and only a few per sync (the store rate-limits). */
const MIN_KNOWN_TAGS = 3;
const MAX_GENRE_LOOKUPS = 10;

export type CatalogGame = typeof schema.games.$inferSelect;

@Injectable()
export class CatalogService {
  private readonly log = new Logger(CatalogService.name);
  constructor(@InjectDrizzle() private readonly db: Database, private readonly steam: SteamApi) {}

  /** Makes sure every game is in the catalogue and fresh, and returns them by appid. */
  async ensure(wanted: Array<{ appid: string; name: string }>): Promise<Map<string, CatalogGame>> {
    if (!wanted.length) return new Map();
    const ids = wanted.map((w) => w.appid);
    const have = await this.db.select().from(schema.games).where(inArray(schema.games.appid, ids));
    const byId = new Map(have.map((g) => [g.appid, g]));
    const stale = wanted.filter((w) => {
      const g = byId.get(w.appid);
      return !g || Date.now() - g.fetchedAt.getTime() > STALE_MS;
    });
    if (!stale.length) return byId;

    let items: Awaited<ReturnType<SteamApi['getStoreItems']>> = [];
    try {
      items = await this.steam.getStoreItems(stale.map((s) => s.appid));
    } catch (e) {
      this.log.warn(`Store tags unavailable: ${(e as Error).message}`);
      if (stale.every((s) => byId.has(s.appid))) return byId; // keep stale data rather than fail
    }
    const itemById = new Map(items.map((i) => [i.appid, i]));

    let genreLookups = 0;
    const rows = [];
    for (const w of stale) {
      const item = itemById.get(w.appid);
      const tags = item?.tags ?? byId.get(w.appid)?.tags ?? [];
      let storeGenres = byId.get(w.appid)?.storeGenres ?? null;
      if (!storeGenres && knownTagCount(tags) < MIN_KNOWN_TAGS && genreLookups < MAX_GENRE_LOOKUPS) {
        genreLookups++;
        storeGenres = await this.steam.getStoreGenres(w.appid);
      }
      const c = classify({ appid: w.appid, tags, storeGenres: storeGenres ?? [] });
      rows.push({
        appid: w.appid,
        name: item?.name ?? w.name,
        tags,
        storeGenres,
        genres: c.genres,
        theme: c.theme,
        endless: c.endless,
        fetchedAt: new Date(),
      });
    }
    const saved = await this.db
      .insert(schema.games)
      .values(rows)
      .onConflictDoUpdate({
        target: schema.games.appid,
        set: {
          name: sql`excluded.name`,
          tags: sql`excluded.tags`,
          storeGenres: sql`excluded.store_genres`,
          genres: sql`excluded.genres`,
          theme: sql`excluded.theme`,
          endless: sql`excluded.endless`,
          fetchedAt: sql`excluded.fetched_at`,
        },
      })
      .returning();
    for (const g of saved) byId.set(g.appid, g);
    return byId;
  }
}
