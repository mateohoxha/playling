import { BadRequestException, ConflictException, Inject, Injectable, Logger } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { randomBytes } from 'node:crypto';
import { and, eq, notInArray, sql } from 'drizzle-orm';
import { Redis } from 'ioredis';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { isUniqueViolation, schema, type Database } from '../db/database.js';
import { REDIS } from '../redis/redis.module.js';
import { isStarted, needsAchievementCheck } from '../rules/library.js';
import { CatalogService } from './catalog.service.js';
import { DEMO_LIBRARY } from './demo-library.js';
import { SteamApi, type OwnedGame } from './steam-api.js';
import { SteamOpenId } from './steam-openid.js';

const LINK_TTL_S = 600;
const MAX_ACHIEVEMENT_CHECKS = 25;

interface LinkState {
  userId: string;
  returnTo: string;
}

export type LinkOutcome = { ok: true; returnTo: string } | { ok: false; returnTo: string | null; reason: string };

@Injectable()
export class SteamService {
  private readonly log = new Logger(SteamService.name);
  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly api: SteamApi,
    private readonly openid: SteamOpenId,
    private readonly catalog: CatalogService,
  ) {}

  private callbackUrl(state: string) {
    return `${this.config.API_PUBLIC_URL}/steam/link/callback?state=${state}`;
  }

  /** Step 1 (signed in): a one-time link the app opens in a browser. */
  async beginLink(userId: string, returnTo: string): Promise<{ url: string }> {
    if (!this.config.APP_RETURN_URL_PREFIXES.some((p) => returnTo.startsWith(p))) {
      throw new BadRequestException('returnTo is not an allowed app address');
    }
    const state = randomBytes(24).toString('base64url');
    await this.redis.set(`steam:link:${state}`, JSON.stringify({ userId, returnTo } satisfies LinkState), 'EX', LINK_TTL_S);
    return { url: `${this.config.API_PUBLIC_URL}/steam/link/start?state=${state}` };
  }

  /** Step 2 (browser): the Steam sign-in page, if the state is still valid. */
  async steamSignInUrl(state: string): Promise<string | null> {
    const exists = await this.redis.exists(`steam:link:${state}`);
    return exists ? this.openid.authUrl(this.callbackUrl(state), this.config.API_PUBLIC_URL) : null;
  }

  /** Step 3 (browser): Steam sends the player back here. Links the account, then the app syncs. */
  async completeLink(state: string, params: Record<string, string>): Promise<LinkOutcome> {
    const raw = await this.redis.getdel(`steam:link:${state}`);
    if (!raw) return { ok: false, returnTo: null, reason: 'expired' };
    const { userId, returnTo } = JSON.parse(raw) as LinkState;
    if (params['openid.mode'] === 'cancel') return { ok: false, returnTo, reason: 'cancelled' };

    const steamId = await this.openid.verify(params, this.callbackUrl(state)).catch(() => null);
    if (!steamId) return { ok: false, returnTo, reason: 'not_verified' };

    const summary = await this.api.getPlayerSummary(steamId);
    try {
      await this.db
        .insert(schema.steamAccounts)
        .values({ userId, steamId, ...summary })
        .onConflictDoUpdate({
          target: schema.steamAccounts.userId,
          set: { steamId, ...summary, linkedAt: new Date(), lastSyncedAt: null, visibility: 'unknown' },
        });
    } catch (e) {
      if (isUniqueViolation(e)) return { ok: false, returnTo, reason: 'linked_elsewhere' };
      throw e;
    }
    return { ok: true, returnTo };
  }

  async account(userId: string) {
    const [row] = await this.db.select().from(schema.steamAccounts).where(eq(schema.steamAccounts.userId, userId));
    return row ?? null;
  }

  /** Pulls the library from Steam (or the demo list without a key), classifies it and stores it. */
  async sync(userId: string) {
    const account = await this.account(userId);
    if (!account) throw new ConflictException('Link Steam first');
    const lock = `steam:sync:${userId}`;
    if (!(await this.redis.set(lock, '1', 'EX', 120, 'NX'))) throw new ConflictException('A sync is already running');
    try {
      const demo = !this.api.hasKey;
      const owned: OwnedGame[] | null = demo ? DEMO_LIBRARY.map((d) => ({ ...d, lastPlayedAt: null })) : await this.api.getOwnedGames(account.steamId);

      if (owned === null) {
        await this.db
          .update(schema.steamAccounts)
          .set({ visibility: 'private', demoLibrary: false, lastSyncedAt: new Date() })
          .where(eq(schema.steamAccounts.userId, userId));
        return { visibility: 'private' as const, games: 0 };
      }

      const played = owned.filter((g) => g.playtimeMinutes > 0);
      const catalog = await this.catalog.ensure(played);

      // Achievements only matter for games between 30 minutes and 2 hours.
      const achievements = new Map<string, { unlocked: number; total: number } | null>();
      if (demo) {
        for (const d of DEMO_LIBRARY) if (d.achievementsUnlocked !== null) achievements.set(d.appid, { unlocked: d.achievementsUnlocked, total: d.achievementsTotal ?? 0 });
      } else {
        const toCheck = played.filter((g) => needsAchievementCheck(g.playtimeMinutes)).slice(0, MAX_ACHIEVEMENT_CHECKS);
        for (const g of toCheck) achievements.set(g.appid, await this.api.getAchievementCounts(account.steamId, g.appid).catch(() => null));
      }

      const rows = played
        .filter((g) => catalog.has(g.appid))
        .map((g) => {
          const a = achievements.get(g.appid) ?? null;
          return {
            userId,
            appid: g.appid,
            playtimeMinutes: g.playtimeMinutes,
            achievementsUnlocked: a?.unlocked ?? null,
            achievementsTotal: a?.total ?? null,
            lastPlayedAt: g.lastPlayedAt,
            started: isStarted({ playtimeMinutes: g.playtimeMinutes, achievementsUnlocked: a?.unlocked ?? null }),
            updatedAt: new Date(),
          };
        });

      await this.db.transaction(async (tx) => {
        if (rows.length) {
          await tx
            .insert(schema.libraryEntries)
            .values(rows)
            .onConflictDoUpdate({
              target: [schema.libraryEntries.userId, schema.libraryEntries.appid],
              set: {
                playtimeMinutes: sql`excluded.playtime_minutes`,
                achievementsUnlocked: sql`excluded.achievements_unlocked`,
                achievementsTotal: sql`excluded.achievements_total`,
                lastPlayedAt: sql`excluded.last_played_at`,
                started: sql`excluded.started`,
                updatedAt: sql`excluded.updated_at`,
              },
            });
        }
        // A re-link to another Steam account replaces the old library.
        const keep = rows.map((r) => r.appid);
        await tx
          .delete(schema.libraryEntries)
          .where(
            keep.length
              ? and(eq(schema.libraryEntries.userId, userId), notInArray(schema.libraryEntries.appid, keep))
              : eq(schema.libraryEntries.userId, userId),
          );
        await tx
          .update(schema.steamAccounts)
          .set({ visibility: 'public', demoLibrary: demo, lastSyncedAt: new Date() })
          .where(eq(schema.steamAccounts.userId, userId));
      });
      this.log.log(`Synced ${rows.length} played games for ${userId}${demo ? ' (demo library)' : ''}`);
      return { visibility: 'public' as const, games: rows.length };
    } finally {
      await this.redis.del(lock);
    }
  }
}
