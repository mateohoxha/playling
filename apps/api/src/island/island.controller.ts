import { Body, Controller, Delete, Get, HttpCode, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { InjectDrizzle } from '@nestjs/drizzle';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { User } from '../auth/users.repository.js';
import { schema, type Database } from '../db/database.js';
import { GrowthModule } from '../growth/growth.controller.js';
import { IslandService } from './island.service.js';

const pos = { x: z.number().int().min(0).max(23), y: z.number().int().min(0).max(23) };
const placeSchema = z.object({ kind: z.enum(['decoration', 'landmark']).default('decoration'), ref: z.string().min(1).max(40), ...pos });
const moveSchema = z.object(pos);
const uuid = (id: string) => {
  if (!z.uuid().safeParse(id).success) throw new NotFoundException();
  return id;
};

@Controller('island')
export class IslandController {
  constructor(@InjectDrizzle() private readonly db: Database, private readonly island: IslandService) {}

  private async code(userId: string) {
    const [c] = await this.db.select({ code: schema.creatures.code }).from(schema.creatures).where(eq(schema.creatures.userId, userId));
    if (!c) throw new NotFoundException('Hatch your Playling first');
    return c.code;
  }

  @Get()
  async view(@CurrentUser() user: User) {
    return this.island.view(user.id, await this.code(user.id));
  }

  @Post('objects')
  async place(@CurrentUser() user: User, @Body({ schema: placeSchema }) body: z.infer<typeof placeSchema>) {
    await this.code(user.id);
    if (body.kind === 'landmark') await this.island.placeLandmark(user.id, body.ref, body.x, body.y);
    else await this.island.place(user.id, body.ref, body.x, body.y);
    return this.view(user);
  }

  @Patch('objects/:id')
  async move(@CurrentUser() user: User, @Param('id') id: string, @Body({ schema: moveSchema }) body: z.infer<typeof moveSchema>) {
    await this.island.move(user.id, uuid(id), body.x, body.y);
    return this.view(user);
  }

  @Delete('objects/:id')
  async remove(@CurrentUser() user: User, @Param('id') id: string) {
    await this.island.remove(user.id, uuid(id));
    return this.view(user);
  }

  @Post('wildcards')
  @HttpCode(200)
  async wildcard(@CurrentUser() user: User, @Body({ schema: z.object({ theme: z.string() }) }) body: { theme: string }) {
    await this.island.assignWildcard(user.id, body.theme);
    return this.view(user);
  }
}

@Module({
  imports: [GrowthModule],
  controllers: [IslandController],
  providers: [IslandService],
  exports: [IslandService],
})
export class IslandModule {}
