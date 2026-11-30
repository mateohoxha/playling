import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { User } from '../auth/users.repository.js';
import { schema, type Database } from '../db/database.js';
import { allItems, genres, themes } from '../rules/data.js';
import { slotsFor, wornId, type StageId } from '../rules/growth.js';
import { LibraryService } from '../steam/library.service.js';
import { SteamModule } from '../steam/steam.module.js';
import { SteamService } from '../steam/steam.service.js';
import { GrowthService } from './growth.service.js';

const genreIds = genres.map((g) => g.id) as [string, ...string[]];
const themeIds = ['wildcard', ...themes.map((t) => t.id)] as [string, ...string[]];

const manualSchema = z.object({
  name: z.string().trim().min(1).max(120),
  genres: z.array(z.enum(genreIds)).min(1).max(2),
  theme: z.enum(themeIds),
  hours: z.coerce.number().int().min(0).max(5000).default(0),
  finished: z.boolean().default(false),
});
const manualPatchSchema = z.object({
  hours: z.coerce.number().int().min(0).max(5000).optional(),
  finished: z.boolean().optional(),
});
const equipSchema = z.object({ slot: z.enum(['hat', 'held', 'back']), itemId: z.string().nullable() });

@Controller()
export class GrowthController {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly growth: GrowthService,
    private readonly steam: SteamService,
    private readonly library: LibraryService,
  ) {}

  /** Reads the Steam library, then records what the player earned. `earned`: the materials this sync added, per game. */
  @Post('steam/sync')
  @HttpCode(200)
  async sync(@CurrentUser() user: User) {
    const result = await this.steam.sync(user.id);
    const { earned } = await this.growth.recompute(user.id, result);
    return { ...(await this.library.summary(user.id)), earned };
  }

  @Get('games')
  games(@CurrentUser() user: User) {
    return this.growth.library(user.id);
  }

  /** "I finished it" on a Steam game. Never rejected: too little playtime saves it as pending. */
  @Post('games/:appid/finish')
  @HttpCode(200)
  async claim(@CurrentUser() user: User, @Param('appid') appid: string) {
    const game = (await this.growth.library(user.id)).find((g) => g.appid === appid && !g.manual);
    if (!game) throw new NotFoundException('That game is not in your library');
    if (game.endless) throw new BadRequestException('Endless games grow with milestones instead');
    await this.db.insert(schema.finishClaims).values({ userId: user.id, appid }).onConflictDoNothing();
    await this.growth.recompute(user.id);
    return (await this.growth.library(user.id)).find((g) => g.appid === appid);
  }

  @Post('games/manual')
  async addManual(@CurrentUser() user: User, @Body({ schema: manualSchema }) body: z.infer<typeof manualSchema>) {
    const [row] = await this.db.insert(schema.manualGames).values({ userId: user.id, ...body }).returning();
    await this.growth.recompute(user.id, undefined, { appid: `m:${row.id}`, minutes: body.hours * 60, genres: body.genres });
    return (await this.growth.library(user.id)).find((g) => g.appid === `m:${row.id}`);
  }

  @Patch('games/manual/:id')
  async updateManual(@CurrentUser() user: User, @Param('id') id: string, @Body({ schema: manualPatchSchema }) body: z.infer<typeof manualPatchSchema>) {
    if (!z.uuid().safeParse(id).success) throw new NotFoundException();
    const [row] = await this.db.select().from(schema.manualGames).where(and(eq(schema.manualGames.id, id), eq(schema.manualGames.userId, user.id)));
    if (!row) throw new NotFoundException();
    // Hours only go up and a finish can't be undone: nothing earned is ever taken away.
    const hours = Math.max(row.hours, body.hours ?? row.hours);
    const finished = row.finished || !!body.finished;
    await this.db.update(schema.manualGames).set({ hours, finished }).where(eq(schema.manualGames.id, id));
    await this.growth.recompute(user.id, undefined, { appid: `m:${id}`, minutes: (hours - row.hours) * 60, genres: row.genres });
    return (await this.growth.library(user.id)).find((g) => g.appid === `m:${id}`);
  }

  @Get('creature/growth')
  view(@CurrentUser() user: User) {
    return this.growth.view(user.id);
  }

  /** Wear an earned item, or take one off (itemId null). Hatchling 1 slot, Juvenile 2, Adult 3. */
  @Post('creature/equip')
  @HttpCode(200)
  async equip(@CurrentUser() user: User, @Body({ schema: equipSchema }) body: z.infer<typeof equipSchema>) {
    const [c] = await this.db.select().from(schema.creatures).where(eq(schema.creatures.userId, user.id));
    if (!c) throw new NotFoundException('No creature yet');
    const equipped = { ...c.equipped };
    if (body.itemId === null) delete equipped[body.slot];
    else {
      const item = allItems.find((i) => i.id === body.itemId);
      if (!item) throw new BadRequestException('Unknown item');
      if (item.slot !== body.slot) throw new BadRequestException(`${item.name} goes in the ${item.slot} slot`);
      const view = await this.growth.view(user.id);
      const earned = view.items.find((i) => i.id === item.id);
      if (!earned) throw new BadRequestException("You haven't earned that item yet");
      equipped[body.slot] = wornId(earned);
      const slots = slotsFor(c.stage as StageId);
      if (Object.keys(equipped).length > slots) {
        throw new ConflictException({ message: `A ${c.stage} can wear ${slots} item${slots === 1 ? '' : 's'}. Take one off first.`, reason: 'no_free_slot' });
      }
    }
    await this.db.update(schema.creatures).set({ equipped }).where(eq(schema.creatures.id, c.id));
    return { equipped };
  }

  /** The app showed the evolution celebration. */
  @Post('creature/evolution/seen')
  @HttpCode(200)
  async evolutionSeen(@CurrentUser() user: User) {
    const [c] = await this.db.select().from(schema.creatures).where(eq(schema.creatures.userId, user.id));
    if (!c) throw new NotFoundException('No creature yet');
    await this.db.update(schema.creatures).set({ stageSeen: c.stage }).where(eq(schema.creatures.id, c.id));
    return { stageSeen: c.stage };
  }
}

@Module({
  imports: [SteamModule],
  controllers: [GrowthController],
  providers: [GrowthService],
  exports: [GrowthService],
})
export class GrowthModule {}
