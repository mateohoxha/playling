# Playling

A cozy mobile game powered by your real gaming: a pixel-art creature and island that grow from the games you play on Steam (and games you add by hand).

## What's here

| Path | What |
|---|---|
| [`docs/steam-mapping.md`](docs/steam-mapping.md) | How Steam tags and genres map to Playling's 10 genres and 10 themes |
| [`docs/growth-rules.md`](docs/growth-rules.md) | DNA, rarity, serials, finish detection, manual vs verified, mood, items, evolution, island |
| [`data/`](data) | The rules as JSON, for the API and app to load |
| [`scripts/check-data.mjs`](scripts/check-data.mjs) | Validates the data and shows sample results: `node scripts/check-data.mjs` |

Stack (planned): Expo / React Native, NestJS, PostgreSQL, Redis.
