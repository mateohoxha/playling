import { Controller, Get, Module, NotFoundException, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { User } from '../auth/users.repository.js';
import { LibraryService } from '../steam/library.service.js';
import { SteamModule } from '../steam/steam.module.js';
import { SteamService } from '../steam/steam.service.js';
import { CreatureService } from './creature.service.js';

@Controller()
export class CreatureController {
  constructor(
    private readonly creatures: CreatureService,
    private readonly steam: SteamService,
    private readonly library: LibraryService,
  ) {}

  /** Everything the home screen needs in one call. */
  @Get('me')
  async me(@CurrentUser() user: User) {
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
  hatch(@CurrentUser() user: User) {
    return this.creatures.hatch(user.id);
  }
}

@Module({
  imports: [SteamModule],
  controllers: [CreatureController],
  providers: [CreatureService],
})
export class CreatureModule {}
