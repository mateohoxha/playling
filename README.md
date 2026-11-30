# Playling

A cozy mobile game powered by your real gaming: a pixel-art creature and island that grow from the games you play on Steam (and games you add by hand). Art style: HD ("hi-bit") pixel art on an isometric island with modern lighting; see [docs/art-style.md](docs/art-style.md).

## What's here

| Path | What |
|---|---|
| [`docs/steam-mapping.md`](docs/steam-mapping.md) | How Steam tags and genres map to Playling's 10 genres and 10 themes |
| [`docs/growth-rules.md`](docs/growth-rules.md) | DNA, rarity, serials, finish detection, manual vs verified, mood, items, evolution, island |
| [`data/`](data) | The rules as JSON, for the API and app to load |
| [`scripts/check-data.mjs`](scripts/check-data.mjs) | Validates the data and shows sample results: `node scripts/check-data.mjs` (add `--live` to diff tag names against Steam) |
| [`scripts/refresh-credits.mjs`](scripts/refresh-credits.mjs) | Re-reads curated credits achievements from Steam (names, unlock percentages) |
| [`apps/api`](apps/api) | NestJS API: accounts, Steam linking and library sync, hatching, the growth event log, island and sharing (PostgreSQL via Drizzle, Redis) |
| [`apps/mobile`](apps/mobile) | Expo / React Native app |
| [`art/`](art) | HD art masters (`source/hd`, `objects-hd`, `items-hd`, `icons-hd`, `tiles/iso`), part layers, previews; 16-bit originals kept alongside |
| [`tools/`](tools) | `npm run sprites`: palette-swapped, pre-scaled creature sprites, items and island objects for the app |

## Run it locally

Needs Node 24, PostgreSQL and Redis running locally (`brew services start postgresql@14 redis`).

```bash
createdb playling
cd apps/api && cp .env.example .env    # then set JWT_SECRET (openssl rand -base64 32)
npm install && npm run start:dev        # migrates the database, serves http://localhost:3000
```

```bash
cd apps/mobile && cp .env.example .env
npm install && npx expo start --web     # http://localhost:8081
```

**Sign-in.** Email and password, or Google. Apple sign-in is not planned. Google needs a "Web application" OAuth client from Google Cloud Console: put its ID and secret in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and add `<API_PUBLIC_URL>/auth/google/callback` as an authorised redirect URI (for example `http://localhost:3000/auth/google/callback`, plus the tunnel address when testing on a phone). The API runs the whole Google flow in the browser and hands the app a one-time code, so it works in Expo Go and on the web. A store build can use the native Google sheet instead: add its iOS and Android client IDs to `GOOGLE_NATIVE_CLIENT_IDS` and post the ID token to `/auth/google/id-token`. Without the keys the Google button is hidden. A Google sign-in with the same verified email as an existing account signs into that account.

**Steam.** Linking uses Steam's own sign-in page (OpenID) and needs no key. Reading a player's library needs a Steam Web API key in `STEAM_API_KEY` ([get one](https://steamcommunity.com/dev/apikey)). Until it is set, a linked account gets a demo library of 8 real Steam games, labelled as a demo in the app; their tags still come from the live Steam store.

## How growth is built (v1 notes)

- **Event log.** `growth_events` holds every reward with its source and weight; `src/rules/growth.ts` folds it into traits, materials, items, stage, landmarks and island size. Events are never deleted.
- **History.** Everything found before the creature hatches (or the first time the log is built for an older account) counts as onboarding history: 50% points capped at tier 3, a welcome bundle of materials, at most 2 island rings.
- **Finishes.** Steam: the achievement threshold (50% of achievements and 60% of the genre reference time), or "I finished it" with plausible playtime, which waits instead of failing. Endless games use 5, 10, 30 and 100 hour milestones. Manual games: half points, 3 finishes a week.
- **Island.** 12 x 12 growing a ring every 2 finishes to 24 x 24, coordinates in a fixed 24 x 24 space. The API draws the isometric ground from PixelLab iso tiles (`art/source/tiles/iso`) and a full snapshot for shared links.
- **Sharing.** `GET /public/creatures/:code` and `/c/:code` (a web card) show only the creature and island, never email, Steam id or game names.
- **Credits and gilded items.** 39 top games have a curated credits achievement ([`data/credits.json`](data/credits.json)); having it is a verified finish at full weight. A rare one (under 10% of Steam players) gilds an item.
- **Not yet:** the idle-playtime guard.
