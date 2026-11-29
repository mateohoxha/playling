import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthenticationModule } from '@nestjs/authentication';
import { DrizzleModule } from '@nestjs/drizzle';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { join } from 'node:path';
import { AuthModule } from './auth/auth.js';
import { APP_CONFIG, loadConfig, type AppConfig } from './config.js';
import { CreatureModule } from './creature/creature.controller.js';
import { GrowthModule } from './growth/growth.controller.js';
import { IslandModule } from './island/island.controller.js';
import { RedisModule } from './redis/redis.module.js';
import { SocialModule } from './social/social.controller.js';
import { SteamModule } from './steam/steam.module.js';

@Global()
@Module({ providers: [{ provide: APP_CONFIG, useFactory: () => loadConfig() }], exports: [APP_CONFIG] })
class ConfigModule {}

@Module({
  imports: [
    ConfigModule,
    DrizzleModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: async (config: AppConfig) => {
        const db = drizzle({ connection: config.DATABASE_URL });
        await migrate(db, { migrationsFolder: join(import.meta.dirname, '../drizzle') });
        return { db };
      },
    }),
    RedisModule,
    AuthenticationModule.forRootAsync({
      inject: [APP_CONFIG],
      // Bearer tokens only for the prototype; refresh tokens come with a persistent store.
      useFactory: (config: AppConfig) => ({ accessToken: { key: config.JWT_SECRET, ttl: '30d' }, refreshToken: false }),
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    AuthModule,
    SteamModule,
    CreatureModule,
    GrowthModule,
    IslandModule,
    SocialModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
