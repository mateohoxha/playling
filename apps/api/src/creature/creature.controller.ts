import { Controller, Get, Module, NotFoundException, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { User } from '../auth/users.repository.js';
import { LibraryService } from '../steam/library.service.js';
import { SteamModule } from '../steam/steam.module.js';
import { SteamService } from '../steam/steam.service.js';
import { GrowthModule } from '../growth/growth.controller.js';
import { GrowthService } from '../growth/growth.service.js';
import { CreatureService } from './creature.service.js';

@Controller()
export class CreatureController {
  constructor(
    private readonly creatures: CreatureService,
    private readonly steam: SteamService,
    private readonly library: LibraryService,
    private readonly growth: GrowthService,
  ) {}

  /** Everything the home screen needs in one call. */
  @Get('me')
  async me(@CurrentUser() user: User) {
    // Cheap and idempotent: catches up the event log and the creature's stage.
    await this.growth.recompute(user.id);
    const [account, creature, hatchBlock, library] = await Promise.all([
      this.steam.account(user.id),
      this.creatures.find(user.id),
      this.creatures.hatchBlock(user.id),
      this.library.summary(user.id),
    ]);
    return {
      user,
      steam: account && {
        steamId: account.steamId,
        personaName: account.personaName,
        avatarUrl: account.avatarUrl,
        visibility: account.visibility,
        demoLibrary: account.demoLibrary,
        lastSyncedAt: account.lastSyncedAt,
      },
      library,
      creature,
      growth: creature ? await this.growth.view(user.id) : null,
      stage: creature ? creature.stage : 'egg',
      canHatch: hatchBlock === null,
      hatchBlock,
    };
  }

  @Get('creature')
  async get(@CurrentUser() user: User) {
    const c = await this.creatures.find(user.id);
    if (!c) throw new NotFoundException('No creature yet');
    return c;
  }

  @Post('creature/hatch')
  async hatch(@CurrentUser() user: User) {
    const c = await this.creatures.hatch(user.id);
    await this.growth.recompute(user.id); // history finishes can make it a Juvenile right away
    return (await this.creatures.find(user.id)) ?? c;
  }
}

@Module({
  imports: [SteamModule, GrowthModule],
  controllers: [CreatureController],
  providers: [CreatureService],
  exports: [CreatureService],
})
export class CreatureModule {}
