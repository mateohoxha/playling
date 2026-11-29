import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { eq } from 'drizzle-orm';
import { isUniqueViolation, schema, type Database } from '../db/database.js';
import { dna as dnaData, GENE_NAMES, type Genes } from '../rules/data.js';
import { dnaKey, randomSeed, rollGenes } from '../rules/dna.js';
import { rarityOf } from '../rules/rarity.js';
import { creatureCode, formatHatchNumber, isBlocked } from '../rules/serial.js';
import { topGenres } from '../rules/library.js';
import { LibraryService } from '../steam/library.service.js';
import { SteamService } from '../steam/steam.service.js';

const MAX_DNA_REROLLS = 5;
const MAX_CODE_ATTEMPTS = 20;

type CreatureRow = typeof schema.creatures.$inferSelect;

/** Why the player can't hatch yet, or null when they can. */
export type HatchBlock = 'no_steam' | 'not_synced' | 'private_profile' | 'no_started_game' | 'already_hatched';

@Injectable()
export class CreatureService {
  private readonly log = new Logger(CreatureService.name);
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly steam: SteamService,
    private readonly library: LibraryService,
  ) {}

  async find(userId: string) {
    const [row] = await this.db.select().from(schema.creatures).where(eq(schema.creatures.userId, userId));
    return row ? present(row) : null;
  }

  /** The Hatchling rule, Steam path: linked, readable, and at least one started game. */
  async hatchBlock(userId: string): Promise<HatchBlock | null> {
    if (await this.find(userId)) return 'already_hatched';
    // Console path: 3 games added by hand also hatch the egg.
    const manual = await this.db.select({ id: schema.manualGames.id }).from(schema.manualGames).where(eq(schema.manualGames.userId, userId));
    if (manual.length >= 3) return null;
    const account = await this.steam.account(userId);
    if (!account) return 'no_steam';
    if (!account.lastSyncedAt) return 'not_synced';
    if (account.visibility === 'private') return 'private_profile';
    if (!(await this.library.startedGames(userId)).length) return 'no_started_game';
    return null;
  }

  async hatch(userId: string) {
    const block = await this.hatchBlock(userId);
    if (block) throw new ConflictException({ message: 'Not ready to hatch', reason: block });
    const manual = await this.db.select().from(schema.manualGames).where(eq(schema.manualGames.userId, userId));
    const nudge = topGenres([
      ...(await this.library.startedGames(userId)),
      ...manual.map((m) => ({ playtimeMinutes: m.hours * 60, genres: m.genres })),
    ]);

    for (let reroll = 0; reroll <= MAX_DNA_REROLLS; reroll++) {
      const seed = randomSeed();
      const genes = rollGenes(seed, nudge);
      for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
        const code = creatureCode(seed, attempt);
        if (isBlocked(code)) continue;
        try {
          const [row] = await this.db
            .insert(schema.creatures)
            .values({ userId, seed: seed.toString(), genes, dnaKey: dnaKey(genes), code, nudgeGenres: nudge })
            .returning();
          this.log.log(`Hatched ${code} for ${userId}`);
          return present(row);
        } catch (e) {
          if (isUniqueViolation(e, 'user_id')) throw new ConflictException({ message: 'Already hatched', reason: 'already_hatched' });
          if (isUniqueViolation(e, 'code')) continue; // next code for the same seed
          if (isUniqueViolation(e, 'dna_key')) break; // same genes as a living creature: new seed
          throw e;
        }
      }
    }
    // Only possible once a large share of combinations is taken; the docs say add palettes then.
    throw new ConflictException({ message: 'No unique DNA found, try again', reason: 'dna_exhausted' });
  }
}

const optionName = (gene: string, id: string) => dnaData.genes[gene]?.options.find((o) => o.id === id)?.name ?? id;

export function present(row: CreatureRow) {
  const genes = row.genes as Genes;
  const rarity = rarityOf(genes);
  return {
    id: row.id,
    code: row.code,
    hatchNumber: row.hatchNumber,
    hatchLabel: formatHatchNumber(row.hatchNumber),
    stage: row.stage,
    stageSeen: row.stageSeen,
    equipped: row.equipped,
    genes: Object.fromEntries(
      GENE_NAMES.map((gene) => [gene, genes[gene]] as const).map(([gene, id]) => [
        gene,
        { id, name: optionName(gene, id), drawn: !!dnaData.genes[gene]?.options.find((o) => o.id === id)?.drawn },
      ]),
    ),
    rarity,
    hatchedAt: row.hatchedAt,
  };
}
