import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { desc, eq } from 'drizzle-orm';
import { schema, type Database } from '../db/database.js';
import { genres as genreList, themes } from '../rules/data.js';
import { genreWeights, type StartedGame } from '../rules/library.js';

const genreName = (id: string) => genreList.find((g) => g.id === id)?.name ?? id;
const themeName = (id: string) => (id === 'wildcard' ? 'Wildcard' : (themes.find((t) => t.id === id)?.name ?? id));

type LibraryGame = { playtimeMinutes: number; started: boolean; genres: Array<{ id: string }> };
const toStarted = (games: LibraryGame[]): StartedGame[] =>
  games.filter((g) => g.started).map((g) => ({ playtimeMinutes: g.playtimeMinutes, genres: g.genres.map((x) => x.id) }));

@Injectable()
export class LibraryService {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async games(userId: string) {
    const rows = await this.db
      .select({ entry: schema.libraryEntries, game: schema.games })
      .from(schema.libraryEntries)
      .innerJoin(schema.games, eq(schema.games.appid, schema.libraryEntries.appid))
      .where(eq(schema.libraryEntries.userId, userId))
      .orderBy(desc(schema.libraryEntries.playtimeMinutes));
    return rows.map(({ entry, game }) => ({
      appid: game.appid,
      name: game.name,
      playtimeMinutes: entry.playtimeMinutes,
      started: entry.started,
      genres: game.genres.map((id) => ({ id, name: genreName(id) })),
      theme: { id: game.theme, name: themeName(game.theme) },
      endless: game.endless,
    }));
  }

  /** What the app needs to decide about hatching. */
  async summary(userId: string) {
    const games = await this.games(userId);
    const weights = genreWeights(toStarted(games));
    return {
      gamesPlayed: games.length,
      gamesStarted: games.filter((g) => g.started).length,
      topGenres: weights.slice(0, 3).map((w) => ({ id: w.genre, name: genreName(w.genre) })),
      genresPlayed: weights.length,
    };
  }

  /** Started games as rule inputs. */
  async startedGames(userId: string): Promise<StartedGame[]> {
    return toStarted(await this.games(userId));
  }
}
