// Records growth events and folds them into the creature's state. See src/rules/growth.ts.
import { Injectable, Logger } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, eq, sql } from 'drizzle-orm';
import { schema, type Database } from '../db/database.js';
import { allItems, genres as genreList, themes } from '../rules/data.js';
import {
  claimMinutes,
  creditsFor,
  detect,
  fold,
  landmarks,
  laterStage,
  materialsEarned,
  mergeEvents,
  MILESTONE_HOURS,
  mood,
  MOOD_LINES,
  slotsFor,
  type GameInput,
  type GrowthEvent,
  type PendingFinish,
  type StageId,
  withGilding,
} from '../rules/growth.js';
import type { SyncResult } from '../steam/steam.service.js';

type EventRow = typeof schema.growthEvents.$inferSelect;
const toEvent = (r: EventRow): GrowthEvent => ({
  key: r.key, kind: r.kind as GrowthEvent['kind'], appid: r.appid, genres: r.genres, theme: r.theme, source: r.source,
  weight: r.weight, history: r.history, rewarded: r.rewarded, data: r.data, occurredAt: r.occurredAt,
});
const genreName = (id: string) => genreList.find((g) => g.id === id)?.name ?? id;
const themeName = (id: string) => (id === 'wildcard' ? 'Wildcard' : (themes.find((t) => t.id === id)?.name ?? id));
const day = (d: Date) => d.toISOString().slice(0, 10);

export interface LibraryGameView {
  appid: string;
  name: string;
  manual: boolean;
  playtimeMinutes: number;
  started: boolean;
  genres: { id: string; name: string }[];
  theme: { id: string; name: string };
  endless: boolean;
  /** finished | pending | can_claim | playing (endless) | not_started */
  status: 'finished' | 'pending' | 'can_claim' | 'playing' | 'not_started';
  finishSource: string | null;
  /** Verified finishes: the credits achievement's name and how many Steam players have it. */
  credits: { name: string; percent: number; gilded: boolean } | null;
  pending: PendingFinish | null;
  milestones: Array<{ id: string; hours: number; reached: boolean }>;
}

@Injectable()
export class GrowthService {
  private readonly log = new Logger(GrowthService.name);
  constructor(@InjectDrizzle() private readonly db: Database) {}

  private async creature(userId: string) {
    const [c] = await this.db.select().from(schema.creatures).where(eq(schema.creatures.userId, userId));
    return c ?? null;
  }

  async events(userId: string): Promise<GrowthEvent[]> {
    const rows = await this.db.select().from(schema.growthEvents).where(eq(schema.growthEvents.userId, userId));
    return rows.map(toEvent);
  }

  /** Steam and manual games as rule inputs, with the player's finish claims. */
  async inputs(userId: string): Promise<{ games: GameInput[]; lastPlayed: Date[]; names: Map<string, string> }> {
    const steam = await this.db
      .select({ entry: schema.libraryEntries, game: schema.games })
      .from(schema.libraryEntries)
      .innerJoin(schema.games, eq(schema.games.appid, schema.libraryEntries.appid))
      .where(eq(schema.libraryEntries.userId, userId));
    const claims = new Set(
      (await this.db.select().from(schema.finishClaims).where(eq(schema.finishClaims.userId, userId))).map((c) => c.appid),
    );
    const manual = await this.db.select().from(schema.manualGames).where(eq(schema.manualGames.userId, userId));
    const games: GameInput[] = [
      ...steam.map(({ entry, game }) => ({
        appid: game.appid, name: game.name, genres: game.genres, theme: game.theme, endless: game.endless,
        playtimeMinutes: entry.playtimeMinutes, started: entry.started,
        achievementsUnlocked: entry.achievementsUnlocked, achievementsTotal: entry.achievementsTotal,
        manual: false, claimed: claims.has(game.appid), creditsAchievement: entry.creditsAchievement,
      })),
      ...manual.map((m) => ({
        appid: `m:${m.id}`, name: m.name, genres: m.genres, theme: m.theme, endless: false,
        playtimeMinutes: m.hours * 60, started: true, achievementsUnlocked: null, achievementsTotal: null,
        manual: true, markedFinished: m.finished,
      })),
    ];
    const lastPlayed = [
      ...steam.map((s) => s.entry.lastPlayedAt).filter((d): d is Date => !!d),
      ...manual.map((m) => m.createdAt),
    ];
    return { games, lastPlayed, names: new Map(games.map((g) => [g.appid, g.name])) };
  }

  /**
   * Adds the events the player earned since last time, then moves the creature's stage forward.
   * `sync` carries playtime changes from a Steam sync. Safe to call any time.
   */
  async recompute(userId: string, sync?: SyncResult, manualHours?: { appid: string; minutes: number; genres: string[] }) {
    const creature = await this.creature(userId);
    const existingRows = await this.events(userId);
    const existing = new Map(existingRows.map((e) => [e.key, e]));
    const backfill = existing.size === 0;
    // Before hatching, and the first time we build the log, everything found is history.
    const history = !creature || backfill;
    const now = new Date();
    const { games, names } = await this.inputs(userId);
    const byId = new Map(games.map((g) => [g.appid, g]));

    const playtime: GrowthEvent[] = [];
    const addPlaytime = (appid: string, minutes: number, hist: boolean, weight: number) => {
      const g = byId.get(appid);
      if (!g || minutes <= 0) return;
      playtime.push({
        key: hist ? `playtime:${appid}:history` : `playtime:${appid}:${day(now)}`,
        kind: 'playtime', appid, genres: g.genres, theme: g.theme,
        source: g.manual ? 'manual_playtime' : 'steam_playtime', weight, history: hist, rewarded: true,
        data: { minutes, day: hist ? undefined : day(now) }, occurredAt: now,
      });
    };
    if (backfill) {
      for (const g of games) addPlaytime(g.appid, g.playtimeMinutes, true, g.manual ? 0.25 : 1);
    } else {
      for (const d of sync?.deltas ?? []) addPlaytime(d.appid, d.minutes, history, 1);
      if (manualHours) addPlaytime(manualHours.appid, manualHours.minutes, history, 0.25);
    }

    const { events } = detect(games, { now, history, existing });
    const fresh = [...playtime, ...events];
    if (fresh.length) {
      await this.db
        .insert(schema.growthEvents)
        .values(fresh.map((e) => ({ ...e, userId })))
        .onConflictDoUpdate({
          target: [schema.growthEvents.userId, schema.growthEvents.key],
          // Only playtime rows grow (more minutes on the same day); everything else is written once.
          set: {
            data: sql`case when ${schema.growthEvents.kind} = 'playtime'
              then jsonb_set(${schema.growthEvents.data}, '{minutes}', to_jsonb(coalesce((${schema.growthEvents.data}->>'minutes')::int, 0) + coalesce((excluded.data->>'minutes')::int, 0)))
              else ${schema.growthEvents.data} end`,
          },
        });
    }

    const state = fold(mergeEvents(existing.values(), fresh));
    if (creature) {
      const equipped = withGilding(creature.equipped, state.items);
      if (JSON.stringify(equipped) !== JSON.stringify(creature.equipped)) {
        await this.db.update(schema.creatures).set({ equipped }).where(eq(schema.creatures.id, creature.id));
      }
      const stage = laterStage(creature.stage as StageId, state.eligibleStage);
      if (stage !== creature.stage) {
        await this.db
          .update(schema.creatures)
          .set({ stage, stageChangedAt: now })
          .where(and(eq(schema.creatures.id, creature.id), eq(schema.creatures.stage, creature.stage)));
        this.log.log(`${creature.code} evolved to ${stage}`);
      }
    }
    if (fresh.length) this.log.log(`Recorded ${fresh.length} growth events for ${userId}${history ? ' (history)' : ''}`);
    // What this run added, for the app's "materials earned" popup. Not shown for history (before hatching, or the first read).
    const gain = history ? { total: {}, games: [] } : materialsEarned(existingRows, fresh);
    const earned = { total: gain.total, games: gain.games.map((g) => ({ ...g, name: names.get(g.appid) ?? 'A game' })) };
    return { state, earned };
  }

  /** Everything the creature screen shows. */
  async view(userId: string) {
    const creature = await this.creature(userId);
    const events = await this.events(userId);
    const { games, lastPlayed, names } = await this.inputs(userId);
    const state = fold(events);
    const { pending } = detect(games, { now: new Date(), history: !creature, existing: new Map(events.map((e) => [e.key, e])) });
    const playDays = [...lastPlayed, ...events.filter((e) => e.kind === 'playtime' && !e.history).map((e) => e.occurredAt)];
    const stage = (creature?.stage ?? 'egg') as StageId;
    const assigned = await this.wildcards(userId);
    const m = mood(events, playDays, new Date());

    const recent = events
      .filter((e) => !e.history && ['finish', 'milestone', 'new_genre', 'started'].includes(e.kind))
      .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
      .slice(0, 8)
      .map((e) => ({
        kind: e.kind,
        game: e.appid ? (names.get(e.appid) ?? null) : null,
        genre: e.kind === 'new_genre' ? genreName(e.genres[0]) : null,
        milestone: e.data.milestone ?? null,
        at: e.occurredAt,
      }));

    return {
      stage,
      stageSeen: (creature?.stageSeen ?? 'hatchling') as StageId,
      mood: { id: m, line: MOOD_LINES[m] },
      traits: state.traits,
      materials: state.materials,
      evolution: {
        finishes: state.finishes,
        finishesAfterHatch: state.finishesAfterHatch,
        genresPlayed: state.genresPlayed.length,
        next:
          stage === 'adult' ? null
          : stage === 'juvenile' ? { stage: 'adult', finishes: 10, genresPlayed: 7, finishesAfterHatch: 3 }
          : { stage: 'juvenile', finishes: 3, genresPlayed: 4, finishesAfterHatch: 0 },
      },
      items: state.items.map((i) => ({ ...i, earnedByName: i.earnedBy ? (names.get(i.earnedBy) ?? null) : null })),
      equipped: creature?.equipped ?? {},
      slots: slotsFor(stage),
      landmarks: landmarks(state, assigned),
      wildcardCredits: state.wildcardCredits,
      wildcardAssigned: Object.values(assigned).reduce((a, b) => a + b, 0),
      islandSize: state.islandSize,
      rings: state.rings,
      pending: pending.map((p) => ({ ...p, name: names.get(p.appid) ?? p.appid })),
      recent,
    };
  }

  async wildcards(userId: string): Promise<Record<string, number>> {
    const rows = await this.db.select().from(schema.wildcardAssignments).where(eq(schema.wildcardAssignments.userId, userId));
    return Object.fromEntries(rows.map((r) => [r.theme, r.credits]));
  }

  /** Steam and manual games with their finish status, for the games list. */
  async library(userId: string): Promise<LibraryGameView[]> {
    const events = await this.events(userId);
    const keys = new Map(events.map((e) => [e.key, e]));
    const { games } = await this.inputs(userId);
    const { pending } = detect(games, { now: new Date(), history: false, existing: keys });
    return games
      .map((g): LibraryGameView => {
        const fin = keys.get(`finish:${g.appid}`);
        const p = pending.find((x) => x.appid === g.appid) ?? null;
        return {
          appid: g.appid, name: g.name, manual: g.manual, playtimeMinutes: g.playtimeMinutes, started: g.started,
          genres: g.genres.map((id) => ({ id, name: genreName(id) })),
          theme: { id: g.theme, name: themeName(g.theme) },
          endless: g.endless,
          status: g.endless ? 'playing' : fin ? 'finished' : p ? 'pending' : g.started ? 'can_claim' : 'not_started',
          finishSource: fin?.source ?? null,
          credits: (() => {
            const c = creditsFor(g.appid, fin?.data.achievement);
            return c ? { name: c.name, percent: c.percent, gilded: !!fin?.data.gilded } : null;
          })(),
          pending: p,
          milestones: g.endless
            ? Object.entries(MILESTONE_HOURS).map(([id, hours]) => ({ id, hours, reached: keys.has(`milestone:${g.appid}:${id}`) }))
            : [],
        };
      })
      .sort((a, b) => b.playtimeMinutes - a.playtimeMinutes);
  }

  claimMinutes = claimMinutes;
  itemExists = (id: string) => allItems.some((i) => i.id === id);
}
