import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { z } from 'zod';
import type { User } from '../auth/users.repository.js';
import { LibraryService } from './library.service.js';
import { SteamService } from './steam.service.js';

const page = (title: string, text: string, status = 200) =>
  new Response(
    `<!doctype html><meta name="viewport" content="width=device-width"><title>${title}</title>` +
      `<body style="font-family:system-ui;background:#1F1724;color:#F4FCFC;display:grid;place-items:center;height:100vh;margin:0;text-align:center">` +
      `<div><h2>${title}</h2><p>${text}</p></div>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8' } },
  );

const withQuery = (url: string, q: Record<string, string>) => `${url}${url.includes('?') ? '&' : '?'}${new URLSearchParams(q)}`;

@Controller('steam')
export class SteamController {
  constructor(private readonly steam: SteamService, private readonly library: LibraryService) {}

  @Post('link')
  @HttpCode(200)
  beginLink(@CurrentUser() user: User, @Body({ schema: z.object({ returnTo: z.string().min(1).max(500) }) }) body: { returnTo: string }) {
    return this.steam.beginLink(user.id, body.returnTo);
  }

  @Public()
  @Get('link/start')
  async start(@Query('state') state: string) {
    const url = state ? await this.steam.steamSignInUrl(state) : null;
    if (!url) return page('This link has expired', 'Go back to Playling and tap Link Steam again.', 410);
    return Response.redirect(url, 302);
  }

  @Public()
  @Get('link/callback')
  async callback(@Query() query: Record<string, string>) {
    const { state, ...params } = query;
    const outcome = await this.steam.completeLink(state ?? '', params);
    if (!outcome.returnTo) return page('This link has expired', 'Go back to Playling and tap Link Steam again.', 410);
    const q: Record<string, string> = outcome.ok ? { steam: 'linked' } : { steam: 'error', reason: outcome.reason };
    return Response.redirect(withQuery(outcome.returnTo, q), 302);
  }

  @Post('sync')
  @HttpCode(200)
  async sync(@CurrentUser() user: User) {
    await this.steam.sync(user.id);
    return this.library.summary(user.id);
  }

  @Get('library')
  games(@CurrentUser() user: User) {
    return this.library.games(user.id);
  }
}
