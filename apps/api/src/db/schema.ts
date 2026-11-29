import { sql } from 'drizzle-orm';
import { boolean, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const steamAccounts = pgTable('steam_accounts', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  steamId: text('steam_id').notNull().unique(),
  personaName: text('persona_name'),
  avatarUrl: text('avatar_url'),
  /** public | private | unknown: whether game details were readable on the last sync. */
  visibility: text().notNull().default('unknown'),
  /** True when the library came from the built-in demo list because no Steam Web API key is set. */
  demoLibrary: boolean('demo_library').notNull().default(false),
  linkedAt: timestamp('linked_at', { withTimezone: true }).notNull().defaultNow(),
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
});

/** Our own catalogue of Steam games, refreshed weekly, so a player sync never waits on the store. */
export const games = pgTable('games', {
  appid: text().primaryKey(),
  name: text().notNull(),
  tags: jsonb().$type<string[]>().notNull().default([]),
  storeGenres: jsonb('store_genres').$type<string[] | null>(),
  genres: jsonb().$type<string[]>().notNull(),
  theme: text().notNull(),
  endless: boolean().notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
});

export const libraryEntries = pgTable(
  'library_entries',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    appid: text().notNull().references(() => games.appid),
    playtimeMinutes: integer('playtime_minutes').notNull(),
    achievementsUnlocked: integer('achievements_unlocked'),
    achievementsTotal: integer('achievements_total'),
    lastPlayedAt: timestamp('last_played_at', { withTimezone: true }),
    started: boolean().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.appid] })],
);

export const creatures = pgTable('creatures', {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  hatchNumber: integer('hatch_number').generatedAlwaysAsIdentity().unique(),
  code: text().notNull().unique(),
  /** Unsigned 64-bit seed as a decimal string (it doesn't fit PostgreSQL's signed bigint). Never changes. */
  seed: text().notNull(),
  genes: jsonb().$type<Record<string, string>>().notNull(),
  /** Unique gene combination among living creatures. */
  dnaKey: text('dna_key').notNull().unique(),
  /** Top library genres used for the palette nudge at hatch. */
  nudgeGenres: jsonb('nudge_genres').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  stage: text().notNull().default('hatchling'),
  hatchedAt: timestamp('hatched_at', { withTimezone: true }).notNull().defaultNow(),
});
