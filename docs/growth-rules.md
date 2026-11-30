# Growth rules (v1)

How play turns into a growing creature and island. Every number lives in [`data/growth-rules.json`](../data/growth-rules.json) (with [`dna.json`](../data/dna.json) and [`items.json`](../data/items.json)) and is a starting value to tune in beta.

Three rules drive all of it:

1. **Variety and finished games beat long sessions.** Hours count a little and cap fast.
2. **Nothing that affects growth can be bought.** See the list at the end.
3. **Never punish.** No decay, no loss, no breaking streaks.

Growth is an event log: every reward is a stored event with its source and weight, and state is rebuilt from events. That lets us change a number and replay everyone fairly, and audit cheating.

---

## 1. Creature DNA

Set once at hatch from a random 64-bit seed. The server derives each gene from its own hash of the seed, so adding a gene later never changes existing creatures.

| Gene | Options | Odds |
|---|---|---|
| Body | 2 (upright, four-legged) | 50 / 50 |
| Palette | 24 | 12 common at 6%, 7 uncommon at 3%, 4 rare at 1.5%, 1 epic at 1% |
| Pattern | 12 | None 20%, 5 common at 10%, 4 uncommon at 6%, 2 rare at 3% |
| Eyes | 10 | 6 common at 12%, 3 uncommon at 8%, 1 rare at 4% |
| Ears or horns | 10 | None 10%, 5 common at 12%, 3 uncommon at 8%, 1 rare at 6% |
| Tail | 8 | None 10%, 4 common at 15%, 2 uncommon at 11%, 1 rare at 8% |
| Mutation | 5 + none | 1% in total: shiny 0.40, inverted 0.25, glitch 0.15, ghost 0.12, golden 0.08 |

That is 460,800 base combinations, matching the plan. Parts already drawn (round eyes, round ears, nub horns, nub/puff/leaf tails, both bodies) are marked in `dna.json`.

**Library nudge.** At hatch, palettes linked to the player's top 2 library genres get up to 1.5× odds, but only inside the common and uncommon tiers, which keep their totals. Rare, epic and mutation odds never move, so the hatch feels personal without bending rarity.

**Unique DNA.** If a new creature's genes exactly match a living one, the seed is rerolled (up to 5 times). When a quarter of combinations are in use, we add palettes or patterns, which cost no new body art.

## 2. Rarity

- **Designed odds until 10,000 creatures exist,** then live population counts, recomputed nightly.
- **Per gene:** "Golden mutation: 1 in 1,250".
- **Overall:** a rarity score (sum of `-log10(share)` across genes, plus any trait at tier 4 or higher), shown as a **tier and percentile**: "Rare, rarer than 93% of Playlings".

| Tier | Share of creatures |
|---|---|
| Legendary | top 1% |
| Epic | top 5% |
| Rare | top 15% |
| Uncommon | top 40% |
| Common | the rest |

**One change from the plan:** the plan showed overall rarity as "1 in N". With 7 genes multiplied together, even the most common creature is "1 in 78,000", so every card would show a huge number and it would stop meaning anything. The tier and percentile stay meaningful. "1 in N" is kept for the single rarest gene on the card.

## 3. Serial numbers

- **Hatch number:** global and sequential, never reused, shown as `#000001`.
- **Code:** two syllables plus 4 characters, like `KITO-7F3A`. 75 syllables (15 consonants × 5 vowels) and Crockford base32 (no I, L, O or U) give about 5.9 billion codes. Derived from the seed; on a collision or a blocklisted word, rehash.
- **No rerolls.** One creature per account and the seed never changes, so rarity can't be farmed.

## 4. Turning play into growth

Each game feeds up to 2 of our genres ([mapping](steam-mapping.md)). Points split 70/30 between primary and secondary genre.

| Event | Trait points | Materials |
|---|---|---|
| Game started | 10 | 5 |
| First game in a new genre (bonus) | +15 | +5 |
| Game finished | 40 | 20 |
| Playtime | 1 per hour, max 3 a day, max 30 per game | 1 per hour, max 3 a day, max 20 per game |
| Endless milestones (5 h or key achievement / 10 h / 30 h / 100 h) | 10 / 10 / 15 / 20 | 5 / 5 / 10 / 15 |

**"Started"** means 30 minutes with at least one achievement unlocked, or 2 hours without. Only 5 new games a week give the start reward. Both stop card-idling tools, which run hundreds of games for hours, from looking like play.

**Trait tiers:** 10, 40, 100, 200, 350 points. In practice, starting a game reaches tier 1, one finish reaches tier 2, about 3 finishes reach tier 3, and about 7 finishes in a genre reach tier 5. Overlays appear at tiers 1, 3 and 5 (the plan's 3 visible tiers), and only the top 3 traits show at once to keep the sprite readable.

**How it plays out over a year** (`node scripts/check-data.mjs`):

| Player | Result |
|---|---|
| Variety player: 14 games, 10 genres, 10 finished, 254 h | Adult, 908 trait points, top traits at tier 3 |
| Grinder: one endless shooter, 1,500 h | Hatchling, 110 trait points, one trait at tier 3 |
| Console player, manual only, same games as the variety player | Adult, 400 trait points, top traits at tier 2 |

The grinder plays 6 times longer and grows an eighth as much. That's the intent: hours still help, but trying and finishing games is what grows the creature.

## 5. How a "finished game" is detected

Checked in this order:

| Method | When | Weight |
|---|---|---|
| **Curated credits achievement** | We've hand-picked the achievement that marks the credits for this game, and the player has it | 100% |
| **Achievement threshold** | No curated entry; the player has ≥ 50% of the game's achievements and ≥ 60% of the reference playtime | 80% |
| **Player claim, Steam game** | Player taps "I finished it" and has ≥ 50% of the reference playtime (at least 1 hour) | 80% |
| **Player claim, manual game** | Player marks it finished | 50% |

**Reference playtime** is the median playtime of our own players with a verified or likely finish of that game, once 20 exist. Before that, a per-genre fallback is used for plausibility only (for example RPG 30 h, puzzle 6 h). No third-party completion sites, as the plan decided.

**A claim is never rejected.** If playtime looks too short, the claim is saved as pending and counts automatically on the first sync where it fits. The creature says something like "I'll celebrate when your playtime catches up", never an error.

**Endless games** (CS2, Dota, Rocket League) use milestones: a curated key achievement or first win (or 5 hours), then 10, 30 and 100 hours. The 30-hour milestone counts as a finish for evolution, items and island growth. Milestones at the first step, 30 h and 100 h each give one landmark credit, at most 3 per game.

**History.** At sign-up, finishes whose deciding achievement was unlocked before the account existed count as history (see section 7).

## 6. Manual vs verified (the open question from the plan)

**Recommendation: manual games count fully for unlocks, but give half the points.**

- **Unlocks count every accepted finish as 1:** evolution, landmark levels, items and island rings. A console player who only adds games by hand can reach Adult and build a full island. Locking them out would make the app useless for a big part of the audience until PlayStation and Xbox links exist.
- **Points and materials are weighted:** manual finish 50% (the plan said 40%), manual hours 25%. Manual players grow slower and their traits sit about a tier lower, which keeps verified progress meaningful. I raised 40% to 50% because the rate limits below do most of the anti-cheat work, and a clean "half" is easier to explain.
- **Rate limits do the guarding:** at most 3 manual finishes per 7 days, at most 12 manual hours per game per day, and flags for impossible patterns (more than 5 finishes in a day, hours above 5× the reference). Flagged events wait for review and don't count yet; nothing earned is ever taken away.
- **Verified extras stay verified:** gilded item variants come only from verified finishes, and cards show a "verified" badge on Steam-backed progress.
- **Upgrade path:** if a manual game later appears in a linked Steam library, it is replayed with Steam data and the better result is kept.

Because nothing growth-related can be bought, cheating only inflates your own creature, so these guards can stay light.

## 7. Onboarding and history

A veteran with 500 Steam games should see their past on day one, but still have something to grow toward.

- Trait points from history count at 50%, capped at tier 3. The creature's personality shows right away.
- History finishes unlock landmark levels and items as normal, so the island reflects what they've played.
- History finishes count toward Juvenile. **Adult needs at least 3 finishes after hatching.**
- History adds at most 2 island rings, and materials come as one welcome bundle (50%, capped at 100 per material).

## 8. Evolution

| Stage | Unlocks when | Slots | Sprite |
|---|---|---|---|
| Egg | Account created | 0 | |
| Hatchling | Steam linked with a started game, 3 manual games added, or 3 to 5 favourites picked (private-profile path) | 1 | 32 px |
| Juvenile | 3 finishes and 4 genres played | 2 | 48 px |
| Adult | 10 finishes and 7 genres played, 3 of the finishes after hatch | 3 | 64 px |

A genre counts as played when one started game has it as primary or secondary genre. Stages never go back. Evolution plays on the next app open with a share card.

**Adult form:** the plan says the Adult is shaped by its top 2 traits. With 10 traits that's 45 pairs per body, too much art. Instead, the Adult keeps a permanent signature mark from its top trait (its tier-3 overlay, recoloured) and an accent colour from its second trait. Two creatures with the same DNA still end up different, with no extra body art.

## 9. Mood

Mood changes the face and idle animation only. It never affects growth.

| Mood | When (first match wins) |
|---|---|
| Excited | A finish or a new game in the last 24 hours |
| Curious | First game in a new genre in the last 48 hours |
| Cozy | Played on 3 of the last 5 days |
| Content | Default |
| Sleepy | No play or manual entry for 10 days |

Opening the app while sleepy plays a happy wake-up emote. There is no sad, hungry, sick or angry mood. The sad face already drawn stays unused by mood in v1. Notifications never guilt: "Your Playling evolved" is fine, "Your Playling misses you" is not.

## 10. Items

40 items, matching the plan's target: 3 per genre (30) plus 1 signature item per theme (10). Full list in [`items.json`](../data/items.json).

- **Genre items:** the 1st, 3rd and 6th finish in a genre award that genre's items in order. A finish counts for its primary genre.
- **Theme items:** the first finish in a theme also awards its signature item, such as the Cowboy Hat (Western) or Tiny Sword (Fantasy), as in the plan's examples.
- **Gilded variants:** a gold palette swap of a genre item, for a verified finish of a game whose credits achievement fewer than 10% of its players have (Steam's global unlock percentage, in [`credits.json`](../data/credits.json)). When a game lists several credits achievements (one per ending or difficulty), the rarest one the player has decides, so a Hardcore finish can gild where a Casual one doesn't. A gilded finish gilds the earliest earned, not yet gilded item of its genre. The gold art is generated from each item by `npm run sprites`.
- **Duplicates** give 10 bonus materials instead.
- Slots: hat, held, back. Earned items can never be bought.

## 11. Island

**Materials** come from genres (Iron, Rope, Crystal, Stone, Brass, Rubber, Glass, Wood, Shadow ink, Petals) using the table in section 4. They're spent only on decorations: small 5, medium 15, large 40 (large ones need 2 material types). Moving and removing decorations is free with a full refund.

**Landmarks** are trophies and never cost materials, so a shortage can't block one. The game never places one for the player: a newly built landmark is announced once, then waits in the Decorate tray until the player puts it where they like. Putting it back returns it to the tray, so it's never lost.

| Level | Theme credits |
|---|---|
| 1 | 1 |
| 2 | 3 |
| 3 | 6 |

A finished game gives 1 credit to its theme. Endless games give credits at milestones (up to 3). Unthemed finishes give a wildcard credit the player assigns. Starting a game in a theme already gives that theme's 2 props, placed near its corner, before any landmark.

The 10 landmarks: Frontier Saloon (Western), Little Castle (Fantasy), Neon Lab (Sci-fi), Training Grounds (Military), Spooky Manor (Horror), Hillside Shrine (Japan), Garden Cottage (Cozy), Scrap Bunker (Post-apocalyptic), Mini Stadium (Sports), Launch Pad (Space). Level details are in [`themes.json`](../data/themes.json). All are generic to the theme, never a real game's places.

**Grid:** 12 × 12 to start, one ring (+1 tile on each side) every 2 finishes, up to 24 × 24 after 12 finishes.

## 12. Never for sale

Trait points, materials, earned items, evolution, landmark levels, island rings, mood, rarity, serials or codes, rerolls, and speed-ups of any kind. The shop sells only looks, labelled "cosmetic".

## Changes from the plan, at a glance

1. "Indie and cozy" is renamed "Cozy and casual", and the Indie tag is ignored ([why](steam-mapping.md#decisions-and-why)).
2. Manual finishes give 50% of points instead of 40%, and count fully for unlocks with rate limits.
3. Overall rarity shows as a tier and percentile instead of "1 in N".
4. The Adult form uses a signature mark and accent colour instead of a separate form per trait pair.
5. Items are 30 genre items plus 10 theme signature items (still about 40).
