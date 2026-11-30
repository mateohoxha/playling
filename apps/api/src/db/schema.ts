import { sql } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgTable, primaryKey, real, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull().unique(),
  /** Null for accounts that only sign in with Google. */
  passwordHash: text('password_hash'),
  /** Google account id (the ID token's `sub`), once the player has signed in with Google. */
  googleSub: text('google_sub').unique(),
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
    /** The curated credits achievement (data/credits.json) the player has unlocked, if any. */
    creditsAchievement: text('credits_achievement'),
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
  /** The stage the player has seen celebrated. Evolution plays on the next app open when it lags `stage`. */
  stageSeen: text('stage_seen').notNull().default('hatchling'),
  stageChangedAt: timestamp('stage_changed_at', { withTimezone: true }),
  /** Worn items by slot: { hat?: id, held?: id, back?: id }. */
  equipped: jsonb().$type<Partial<Record<'hat' | 'held' | 'back', string>>>().notNull().default(sql`'{}'::jsonb`),
  hatchedAt: timestamp('hatched_at', { withTimezone: true }).notNull().defaultNow(),
});

/** The growth event log (docs/growth-rules.md). State is rebuilt from these rows; rows are never deleted. */
export const growthEvents = pgTable(
  'growth_events',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    key: text().notNull(),
    kind: text().notNull(),
    appid: text(),
    genres: jsonb().$type<string[]>().notNull(),
    theme: text(),
    source: text().notNull(),
    weight: real().notNull(),
    history: boolean().notNull(),
    rewarded: boolean().notNull().default(true),
    data: jsonb().$type<{ minutes?: number; milestone?: string; day?: string }>().notNull().default(sql`'{}'::jsonb`),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('growth_events_user_key').on(t.userId, t.key), index('growth_events_user').on(t.userId)],
);

/** Steam games the player says they finished. Accepted once playtime is plausible; never rejected. */
export const finishClaims = pgTable(
  'finish_claims',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    appid: text().notNull(),
    claimedAt: timestamp('claimed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.appid] })],
);

/** Games added by hand (consoles, other stores). Their appid in events is "m:<id>". */
export const manualGames = pgTable('manual_games', {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  genres: jsonb().$type<string[]>().notNull(),
  theme: text().notNull(),
  hours: integer().notNull().default(0),
  finished: boolean().notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Things placed on a player's island, in 24 x 24 coordinates (the current island is the centred window). */
export const islandObjects = pgTable(
  'island_objects',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    /** landmark | decoration | prop */
    kind: text().notNull(),
    /** Theme id for landmarks, decoration or prop id otherwise. */
    ref: text().notNull(),
    /** Null for an earned landmark the player hasn't placed yet (it waits in the Decorate tray). */
    x: integer(),
    y: integer(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('island_objects_user').on(t.userId)],
);

/** Wildcard landmark credits the player gave to a theme. */
export const wildcardAssignments = pgTable(
  'wildcard_assignments',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    theme: text().notNull(),
    credits: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.theme] })],
);

/** Creatures a player saved to visit again (by code or QR). One-way, view-only. */
export const friends = pgTable(
  'friends',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    creatureId: uuid('creature_id').notNull().references(() => creatures.id, { onDelete: 'cascade' }),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.creatureId] })],
);
