# Playling

A cozy mobile game powered by your real gaming: a pixel-art creature and island that grow from the games you play on Steam (and games you add by hand).

## What's here

| Path | What |
|---|---|
| [`docs/steam-mapping.md`](docs/steam-mapping.md) | How Steam tags and genres map to Playling's 10 genres and 10 themes |
| [`docs/growth-rules.md`](docs/growth-rules.md) | DNA, rarity, serials, finish detection, manual vs verified, mood, items, evolution, island |
| [`data/`](data) | The rules as JSON, for the API and app to load |
| [`scripts/check-data.mjs`](scripts/check-data.mjs) | Validates the data and shows sample results: `node scripts/check-data.mjs` |
| [`apps/api`](apps/api) | NestJS API: accounts, Steam linking and library sync, hatching (PostgreSQL via Drizzle, Redis) |
| [`apps/mobile`](apps/mobile) | Expo / React Native app |
| [`art/`](art) | PixelLab sprite export (`playling-sprites-v1.json`), source sheets and previews |
| [`tools/`](tools) | `npm run sprites`: palette-swapped, pre-scaled creature sprites for the app |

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

**Steam.** Linking uses Steam's own sign-in page (OpenID) and needs no key. Reading a player's library needs a Steam Web API key in `STEAM_API_KEY` ([get one](https://steamcommunity.com/dev/apikey)). Until it is set, a linked account gets a demo library of 8 real Steam games, labelled as a demo in the app; their tags still come from the live Steam store.
