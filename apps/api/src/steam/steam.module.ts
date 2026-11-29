import { Module } from '@nestjs/common';
import { CatalogService } from './catalog.service.js';
import { LibraryService } from './library.service.js';
import { SteamApi } from './steam-api.js';
import { SteamController } from './steam.controller.js';
import { SteamOpenId } from './steam-openid.js';
import { SteamService } from './steam.service.js';

@Module({
  controllers: [SteamController],
  providers: [SteamApi, SteamOpenId, CatalogService, SteamService, LibraryService],
  exports: [SteamService, LibraryService, SteamApi],
})
export class SteamModule {}
