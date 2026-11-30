// Sharing: public creature cards, view-only island visits, saved friends and the shared-link web page.
// Public views never include email, Steam id or game names: only the creature and its island.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Inject, Injectable, Module, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { User } from '../auth/users.repository.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { present } from '../creature/creature.service.js';
import { animPng, ANIMS } from '../creature/anim.js';
import { spritePng, type SpriteGenes, type Stage } from '../creature/sprite.js';
import { schema, type Database } from '../db/database.js';
import { GrowthModule } from '../growth/growth.controller.js';
import { GrowthService } from '../growth/growth.service.js';
import { IslandModule } from '../island/island.controller.js';
import { IslandService } from '../island/island.service.js';

const normalize = (code: string) => {
  const c = code.trim().toUpperCase();
  if (!/^[A-Z]{4}-[0-9A-Z]{4}$/.test(c)) throw new NotFoundException('No Playling with that code');
  return c;
};
const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

@Injectable()
export class SocialService {
  constructor(@InjectDrizzle() private readonly db: Database, private readonly growth: GrowthService, private readonly island: IslandService) {}

  async byCode(code: string) {
    const [row] = await this.db.select().from(schema.creatures).where(eq(schema.creatures.code, normalize(code)));
    if (!row) throw new NotFoundException('No Playling with that code');
    return row;
  }

  /** What anyone with the code may see. */
  async profile(code: string) {
    const row = await this.byCode(code);
    const g = await this.growth.view(row.userId);
    const isle = await this.island.publicView(row.userId);
    const c = present(row);
    return {
      code: c.code,
      hatchLabel: c.hatchLabel,
      hatchedAt: c.hatchedAt,
      stage: c.stage,
      genes: c.genes,
      rarity: c.rarity,
      equipped: row.equipped,
      mood: g.mood,
      traits: g.traits.slice(0, 5),
      finishes: g.evolution.finishes,
      genresPlayed: g.evolution.genresPlayed,
      itemsEarned: g.items.length,
      landmarks: g.landmarks.filter((l) => l.level > 0).map((l) => ({ theme: l.theme, landmark: l.landmark, level: l.level })),
      island: {
        size: isle.size,
        window: isle.window,
        objects: isle.objects.map(({ refund: _r, ...o }) => o),
        groundUrl: `/public/islands/${c.code}/ground.png?v=${isle.groundKey}`,
        snapshotUrl: `/public/islands/${c.code}/island.png?v=${isle.snapshotKey}`,
      },
    };
  }
}

@Controller()
export class SocialController {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly social: SocialService,
    private readonly island: IslandService,
  ) {}

  @Public()
  @Get('public/creatures/:code')
  profile(@Param('code') code: string) {
    return this.social.profile(code);
  }

  /** The creature's idle sprite sheet with all its parts, in its palette (see src/creature/sprite.ts). */
  @Public()
  @Get('public/creatures/:code/sprite.png')
  async sprite(@Param('code') code: string, @Query('stage') stage?: string, @Query('mood') mood?: string, @Query('anim') anim?: string) {
    const row = await this.social.byCode(code);
    const st = (['hatchling', 'juvenile', 'adult'] as const).find((s) => s === stage) ?? (row.stage === 'egg' ? 'hatchling' : (row.stage as Stage));
    const md = (['happy', 'asleep'] as const).find((m) => m === mood) ?? 'normal';
    // ?anim=walk|hop|sleep: an 8-frame row on a cell a quarter bigger (see src/creature/anim.ts).
    const an = ANIMS.find((a) => a === anim);
    const genes = row.genes as unknown as SpriteGenes;
    return new Response(new Uint8Array(an ? animPng(genes, st, an, row.equipped ?? {}) : spritePng(genes, st, md)), {
      headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=604800, immutable' },
    });
  }

  @Public()
  @Get('public/islands/:code/ground.png')
  async ground(@Param('code') code: string) {
    const row = await this.social.byCode(code);
    return png(await this.island.groundPng(row.userId));
  }

  @Public()
  @Get('public/islands/:code/island.png')
  async snapshot(@Param('code') code: string) {
    const row = await this.social.byCode(code);
    return png(await this.island.snapshotPng(row.userId));
  }

  /** The page a shared link or QR opens: the card, the island, and a button into the app. */
  @Public()
  @Get('c/:code')
  async page(@Param('code') code: string, @Query('open') open?: string) {
    let p: Awaited<ReturnType<SocialService['profile']>>;
    try {
      p = await this.social.profile(code);
    } catch {
      return html('Playling not found', `<h2>No Playling with that code</h2>`, 404);
    }
    // The app may pass its own address (Expo Go during testing); only allowed app schemes are used.
    const appUrl = open && this.config.APP_RETURN_URL_PREFIXES.some((pre) => open.startsWith(pre)) ? open : `playling://friend/${p.code}`;
    const stage = p.stage[0].toUpperCase() + p.stage.slice(1);
    const traits = p.traits.filter((t) => t.points > 0).slice(0, 3).map((t) => `<li>${esc(t.name)} <b>tier ${t.tier}</b></li>`).join('');
    const lms = p.landmarks.map((l) => `<li>${esc(l.landmark)} <b>L${l.level}</b></li>`).join('') || '<li>None yet</li>';
    return html(
      `${p.code} on Playling`,
      `<div class="card">
        <div class="row"><h1>${esc(p.code)}</h1><span>${esc(p.hatchLabel)}</span></div>
        <div class="hero"><div class="sprite" style="background-image:url('/public/creatures/${encodeURIComponent(p.code)}/sprite.png?stage=${p.stage}&mood=normal&v=7');--frames:${p.genes.body.id === 'fourlegged' ? 8 : 4}"></div></div>
        <p class="tier">${esc(p.rarity.tierName)} · rarer than ${p.rarity.rarerThanPercent}% of Playlings</p>
        <p>${stage} · ${esc(p.genes.palette.name)} ${esc(p.genes.body.name.toLowerCase())} · ${p.finishes} games finished</p>
        <img class="isle" src="${p.island.snapshotUrl}" alt="${esc(p.code)}'s island">
        <div class="cols"><div class="slot"><h3>Top traits</h3><ul>${traits || '<li>Still growing</li>'}</ul></div><div class="slot"><h3>Landmarks</h3><ul>${lms}</ul></div></div>
        <a class="btn" href="${esc(appUrl)}">Open in Playling</a>
        <p class="muted">Compare creatures or visit this island in the app. Code: ${esc(p.code)}</p>
      </div>`,
    );
  }

  @Get('friends')
  async list(@CurrentUser() user: User) {
    const rows = await this.db
      .select({ creature: schema.creatures, addedAt: schema.friends.addedAt })
      .from(schema.friends)
      .innerJoin(schema.creatures, eq(schema.creatures.id, schema.friends.creatureId))
      .where(eq(schema.friends.userId, user.id))
      .orderBy(desc(schema.friends.addedAt));
    return rows.map(({ creature, addedAt }) => {
      const c = present(creature);
      return { code: c.code, hatchLabel: c.hatchLabel, stage: c.stage, genes: c.genes, rarity: { tier: c.rarity.tier, tierName: c.rarity.tierName }, equipped: creature.equipped, addedAt };
    });
  }

  @Post('friends')
  async add(@CurrentUser() user: User, @Body({ schema: z.object({ code: z.string().max(20) }) }) body: { code: string }) {
    const row = await this.social.byCode(body.code);
    if (row.userId === user.id) throw new BadRequestException("That's your own Playling");
    await this.db.insert(schema.friends).values({ userId: user.id, creatureId: row.id }).onConflictDoNothing();
    return { code: row.code };
  }

  @Delete('friends/:code')
  async remove(@CurrentUser() user: User, @Param('code') code: string) {
    const row = await this.social.byCode(code);
    const deleted = await this.db.delete(schema.friends).where(and(eq(schema.friends.userId, user.id), eq(schema.friends.creatureId, row.id))).returning();
    if (!deleted.length) throw new ConflictException('Not in your friends');
    return { removed: row.code };
  }
}

const png = (buf: Buffer) =>
  new Response(new Uint8Array(buf), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400, immutable' } });

// The HD UI kit (tools/build-ui.mjs writes art/source/ui-web), inlined so the page needs no static server.
const uiDir = join(import.meta.dirname, '../../../../art/source/ui-web');
const ui = (() => {
  try {
    const uri = (n: string) => `data:image/png;base64,${readFileSync(join(uiDir, `${n}.png`)).toString('base64')}`;
    const caps = JSON.parse(readFileSync(join(uiDir, 'caps.json'), 'utf8')) as Record<string, [number, number, number, number]>;
    // border-image wants top right bottom left; caps are [left, right, bottom, top].
    const border = (n: string) => { const [l, r, b, t] = caps[n]; return `border-style:solid;border-width:${t}px ${r}px ${b}px ${l}px;border-image:url(${uri(n)}) ${t} ${r} ${b} ${l} fill stretch;image-rendering:pixelated`; };
    return { panel: border('panel_wood'), slot: border('slot'), button: border('button_gold'), wood: uri('wood_tile') };
  } catch {
    return null;
  }
})();

const html = (title: string, body: string, status = 200) =>
  new Response(
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta property="og:title" content="${esc(title)}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Pixelify+Sans:wght@400;700&family=Nunito:wght@600;800&display=swap" rel="stylesheet">
<style>
body{font-family:Nunito,ui-rounded,system-ui;font-weight:600;color:#F4FCFC;margin:0;padding:24px;display:flex;justify-content:center;align-items:flex-start;min-height:100vh;box-sizing:border-box;
  background:radial-gradient(ellipse at 50% 0%,rgba(122,95,160,.45),transparent 60%),linear-gradient(#2B2140,#1F1724 55%,#16202E)}
body:before{content:"";position:fixed;inset:0;pointer-events:none;opacity:.7;background-image:
  radial-gradient(2px 2px at 12% 18%,#BFAEB3 50%,transparent 51%),radial-gradient(2px 2px at 72% 9%,#BFAEB3 50%,transparent 51%),
  radial-gradient(3px 3px at 88% 30%,#F6D67A 50%,transparent 51%),radial-gradient(2px 2px at 30% 40%,#BFAEB3 50%,transparent 51%),
  radial-gradient(2px 2px at 55% 22%,#BFAEB3 50%,transparent 51%),radial-gradient(3px 3px at 8% 55%,#F6D67A 50%,transparent 51%)}
.card{max-width:440px;width:100%;box-sizing:border-box;position:relative;${ui ? ui.panel : 'background:#8A5634;border:5px solid #4E2D1D;padding:20px'}}
${ui ? `.card{background:url(${ui.wood}) repeat;background-size:96px 48px;background-clip:padding-box;image-rendering:pixelated}` : ''}
h3,.btn{font-family:'Pixelify Sans',system-ui;font-weight:700}
h1{margin:0;color:#F1D6A3;letter-spacing:1px;font-weight:800;font-size:26px}.row{display:flex;flex-wrap:wrap;gap:4px 12px;justify-content:space-between;align-items:baseline}.card *{min-width:0}
.hero{display:flex;justify-content:center;margin:6px 0}
.sprite{width:192px;height:192px;background-repeat:no-repeat;background-size:calc(var(--frames) * 192px) 192px;image-rendering:pixelated;animation:idle 1s steps(var(--frames)) infinite}
@keyframes idle{to{background-position:calc(var(--frames) * -192px) 0}}
.tier{color:#F6D67A;font-weight:800}.isle{width:100%;image-rendering:pixelated;border:3px solid #4E2D1D;margin:8px 0}
.cols{display:flex;gap:10px}.cols>div{flex:1}${ui ? `.slot{${ui.slot};color:#F1D6A3}` : ''}h3{margin:0 0 4px;color:#F1D6A3}ul{margin:0;padding-left:18px}
.btn{display:block;text-align:center;color:#4E2D1D;font-size:20px;text-decoration:none;margin-top:16px;${ui ? ui.button : 'background:#E8B04A;padding:14px;border:3px solid #9C6A1E'}}
.btn:active{transform:translateY(2px)}
.muted{color:#F1D6A3;opacity:.85;font-size:13px}
</style></head><body>${body}</body></html>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8' } },
  );

@Module({
  imports: [GrowthModule, IslandModule],
  controllers: [SocialController],
  providers: [SocialService],
})
export class SocialModule {}
