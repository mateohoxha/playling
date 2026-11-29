import { Body, Controller, Get, HttpCode, Injectable, Module, Post, Query, UnauthorizedException } from '@nestjs/common';
import {
  AuthenticationRegistry,
  JwtBearerProvider,
  PasswordHasher,
  Public,
  TokenService,
  type JwtClaims,
} from '@nestjs/authentication';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { GoogleAuth } from './google.js';
import { UsersRepository, type User } from './users.repository.js';

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(200),
});
const registerSchema = credentialsSchema.extend({ password: z.string().min(8, 'Use at least 8 characters').max(200) });
type Credentials = z.infer<typeof credentialsSchema>;

@Injectable()
export class CredentialsService {
  constructor(private readonly users: UsersRepository, private readonly hasher: PasswordHasher) {}

  async register(email: string, password: string) {
    return this.users.create(email, await this.hasher.hash(password));
  }

  /** The user, or null when the email or password is wrong (same timing either way). */
  async verify(email: string, password: string) {
    const found = await this.users.findCredentials(email);
    const valid = await this.hasher.verify(password, found?.passwordHash ?? undefined);
    if (!valid || !found?.passwordHash) return null;
    if (this.hasher.needsRehash(found.passwordHash)) {
      await this.users.updatePasswordHash(found.user.id, await this.hasher.hash(password));
    }
    return found.user;
  }
}

@Injectable()
export class BearerAuth extends JwtBearerProvider<User> {
  constructor(private readonly users: UsersRepository, registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this, { order: 1 });
  }
  validate({ sub }: JwtClaims) {
    return sub ? this.users.findById(sub) : null;
  }
}

@Public()
@Throttle({ default: { limit: 10, ttl: 60_000 } })
@Controller('auth')
export class AuthController {
  constructor(private readonly credentials: CredentialsService, private readonly tokens: TokenService) {}

  @Post('register')
  async register(@Body({ schema: registerSchema }) body: Credentials) {
    const user = await this.credentials.register(body.email, body.password);
    return this.tokens.issue(user.id, { method: 'password' });
  }

  @Post('sign-in')
  @HttpCode(200)
  async signIn(@Body({ schema: credentialsSchema }) body: Credentials) {
    const user = await this.credentials.verify(body.email, body.password);
    if (!user) throw new UnauthorizedException('Wrong email or password');
    return this.tokens.issue(user.id, { method: 'password' });
  }
}

const page = (title: string, text: string, status = 200) =>
  new Response(
    `<!doctype html><meta name="viewport" content="width=device-width"><title>${title}</title>` +
      `<body style="font-family:system-ui;background:#1F1724;color:#F4FCFC;display:grid;place-items:center;height:100vh;margin:0;text-align:center">` +
      `<div><h2>${title}</h2><p>${text}</p></div>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8' } },
  );
const withQuery = (url: string, q: Record<string, string>) => `${url}${url.includes('?') ? '&' : '?'}${new URLSearchParams(q)}`;

@Public()
@Throttle({ default: { limit: 20, ttl: 60_000 } })
@Controller('auth')
export class GoogleController {
  constructor(private readonly google: GoogleAuth, private readonly tokens: TokenService) {}

  /** Which sign-in methods this server offers, so the app only shows buttons that work. */
  @Get('providers')
  providers() {
    return { password: true, google: this.google.enabled, googleNative: this.google.nativeEnabled };
  }

  @Get('google/start')
  async start(@Query('returnTo') returnTo: string) {
    if (!returnTo) return page('Something went wrong', 'Go back to Playling and try again.', 400);
    return Response.redirect(await this.google.start(returnTo), 302);
  }

  @Get('google/callback')
  async callback(@Query('state') state: string, @Query('code') code?: string, @Query('error') error?: string) {
    const { returnTo, query } = await this.google.callback(state ?? '', code, error);
    if (!returnTo) return page('This sign-in has expired', 'Go back to Playling and tap Continue with Google again.', 410);
    return Response.redirect(withQuery(returnTo, query), 302);
  }

  @Post('google/exchange')
  @HttpCode(200)
  async exchange(@Body({ schema: z.object({ code: z.string().min(10).max(100) }) }) body: { code: string }) {
    const user = await this.google.exchange(body.code);
    return this.tokens.issue(user.id, { method: 'google' });
  }

  @Post('google/id-token')
  @HttpCode(200)
  async idToken(@Body({ schema: z.object({ idToken: z.string().min(20).max(4096) }) }) body: { idToken: string }) {
    const user = await this.google.fromIdToken(body.idToken);
    return this.tokens.issue(user.id, { method: 'google' });
  }
}

@Module({
  controllers: [AuthController, GoogleController],
  providers: [UsersRepository, CredentialsService, BearerAuth, GoogleAuth],
  exports: [UsersRepository],
})
export class AuthModule {}
