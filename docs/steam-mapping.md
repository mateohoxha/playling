# Steam to Playling mapping

How a Steam game becomes Playling genres (which grow the creature) and a theme (which shapes the island).

- Data: [`data/steam-tag-map.json`](../data/steam-tag-map.json), [`data/genres.json`](../data/genres.json), [`data/themes.json`](../data/themes.json)
- Check it: `node scripts/check-data.mjs` (validates the files and classifies sample games)

## Where the data comes from

Steam gives two kinds of labels for a game:

| Source | What it is | How we get it | Use |
|---|---|---|---|
| **User tags** | Up to 20 player-voted tags, ordered by votes ("Souls-like", "Western", "Cozy") | `IStoreBrowseService/GetItems` with tag data, names from `IStoreService/GetTagList` | Main signal for genres and themes |
| **Store genres** | Steam's own short list (Action, Adventure, RPG, Strategy, Simulation, Sports, Racing, Casual, Indie…) | Store `appdetails` | Fallback for games with few tags |

Both are cached per app in our own game catalogue and refreshed weekly, so a player sync never waits on them.

## The classifier

For each game:

1. **Curated override first.** The top few hundred games get a hand-checked entry (genres, theme, endless flag, credits achievement). Overrides always win.
2. **Score the tags.** Each of the game's top 20 tags adds its weights from the map, times a rank weight `1 / (1 + 0.15 × rank)`. The most-voted tag counts 1.0, the 5th about 0.6, the 20th about 0.26. Tags people vote for most say the most about a game.
3. **Add store genres** at 0.5 each, so a game with weak tags still lands somewhere sensible.
4. **Pick genres.** The top genre always counts. The second counts too if it scores at least 60% of the top one. Never more than 2, as the plan says.
5. **Pick a theme.** The top theme counts if it scores at least 0.5 (about one strong theme tag in the top 7). Otherwise the game has **no theme** and a finish gives a **wildcard credit** the player can put on any landmark.
6. **Check for endless.** Tags like MMORPG, MOBA and Battle Royale add points; 2 points or more makes the game endless (milestones instead of a finish).

Fallbacks: no genre at all goes to Cozy and casual (rare; only for games with no usable tags).

### Sample results

From `node scripts/check-data.mjs`, on tag lists typed from memory:

| Game | Genres | Theme | Endless |
|---|---|---|---|
| Red Dead Redemption 2 | Adventure + Action | Western | no |
| Counter-Strike 2 | Shooter | Military | yes |
| Cozy farm game | Cozy + Simulation | Cozy | no |
| Survival horror | Horror | Horror | no |
| Space trading sim | Simulation | Space | no |
| Samurai souls-like | Action | Japan | no |
| Roguelike deckbuilder | Strategy | none → wildcard | no |
| Battle royale | Shooter + Action | none → wildcard | yes |
| WW2 RTS | Strategy | Military | no |

RDR2 and CS2 match the plan's example. RDR2 and CS2 come out the same with or without their overrides, which is a good sign for the tag weights.

## Decisions and why

**Genres and themes are scored separately.** One tag can feed both, for example "Horror" grows Courage and builds the Spooky Manor, and "Farming Sim" grows Craft and Charm and builds the Garden Cottage. Genre is how a game plays; theme is what it looks like, as the plan says.

**"Indie and cozy" becomes "Cozy and casual".** Steam's "Indie" tag is on roughly half of all games and says who made a game, not how it plays. Mapping it would make Charm the biggest trait for almost everyone. So "Indie" is ignored, and the genre now collects Cozy, Wholesome, Relaxing, Casual, Cute and Party Game. The trait (Charm), material (Petals) and look stay the same. This is the one change to the plan's lists.

**Descriptive tags are ignored.** Tags about art style (Pixel Graphics, 2D), camera (First-Person), modes (Singleplayer, Co-op), mood words (Atmospheric, Story Rich) and structure (Open World, Roguelike, Sandbox) appear in every genre and would blur the result. Some still feed the endless check.

**Hybrid tags split their weight.** "Action RPG" gives RPG 1.0 and Action 0.6. "Metroidvania" gives Action 0.8 and Adventure 0.6. "City Builder" gives Simulation 1.0 and Strategy 0.5. This is how a game ends up with 2 genres.

**Some tags look like a genre but aren't.** "Immersive Sim" goes to Adventure and Action, not Simulation. "Space Sim" counts as Simulation for genre but its strongest pull is the Space theme. "Survival" leans Adventure and Simulation, plus a little Post-apocalyptic.

**Sci-fi vs Space.** "Space", "Space Sim" and "Mars" point to Space; "Sci-fi", "Cyberpunk", "Robots" and "Mechs" point to Sci-fi. When a game has both, whichever ranks higher in its tags wins.

**Japan is about setting, not art style.** "Samurai", "Ninja" and "Feudal Japan" count fully. "Anime" counts only half, so a fantasy JRPG with anime art lands on Fantasy, not Japan.

**Shooter, Puzzle and Horror come only from tags.** Steam has no store genre for them.

**Unthemed games aren't wasted.** Many puzzle, card and abstract games have no setting. Instead of forcing a theme, the finish gives a wildcard credit, which the player places on any landmark. It's a small choice that feels good, and it never blocks progress.

## Coverage and limits

- 153 genre tags and 86 theme tags are mapped; every genre and theme has several.
- **Tag names are checked against Steam's live list** (`IStoreService/GetTagList`, 446 tags, 29 Nov 2026). Of the 23 names that were unverified, 21 were right; "Feudal Japan" and "Occult" don't exist on Steam and were removed. Also fixed: "Vampire" is "Vampires", "Real-Time Tactics" is "Real Time Tactics", and "Online PvP", "Masterpiece" and "Mature" don't exist. Steam's own "Dystopian " has a trailing space, so the API trims tag names. 49 more live tags are now mapped (Farming, Werewolves, Wuxia, Trading Card Game, Bullet Heaven, Cricket and so on). Re-check any time with `node scripts/check-data.mjs --live`.
- **Credits achievements** live in [`data/credits.json`](../data/credits.json): 39 top games, each with the achievement (or any of several, such as one per ending) that marks the credits. They were picked from each game's real achievement schema (`GetSchemaForGame`), never from memory. Where Steam shows a description ("Complete the main storyline") the entry says `evidence: description`; where Steam hides it, the pick comes from the achievement's name, story order and unlock rate and says `evidence: hidden`, so those are the ones to double-check. `node scripts/refresh-credits.mjs` re-reads names and global unlock percentages and fails if an achievement isn't in the schema. Endless games have no curated key achievement yet (CS2 and Dota 2 expose nothing useful), so they use the 5-hour milestone.
- **Overrides can be partial.** An `app_overrides` entry without `genres`, `theme` or `endless` leaves that part to the classifier.
- **Tuning:** after the prototype, run the classifier over the top 1,000 Steam games and hand-check a sample of 100. Fix by changing weights first and adding overrides second.
