// Google sign-in. Two ways in, both ending in the same Playling token:
//
// 1. Browser flow (Expo Go, web, any build): the app opens /auth/google/start in a browser, Google sends the
//    player back to /auth/google/callback, we exchange the code with our web client secret, then send the
//    browser back to the app with a one-time code that the app swaps for a token (POST /auth/google/exchange).
// 2. Native ID token (a store build using the native Google sign-in sheet): POST /auth/google/id-token.
//    The token's signature is checked against Google's published keys and its audience against our client IDs.
import { createHash, createPublicKey, randomBytes, verify as verifySignature, type JsonWebKey } from 'node:crypto';
import { BadRequestException, Inject, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { Redis } from 'ioredis';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { REDIS } from '../redis/redis.module.js';
import { UsersRepository, type User } from './users.repository.js';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
const STATE_TTL_S = 600;
const CODE_TTL_S = 120;

export interface GoogleClaims {
  sub: string;
  email?: string;
  email_verified?: boolean | string;
  aud: string;
  iss: string;
  exp: number;
}

const b64url = (buf: Buffer) => buf.toString('base64url');
const decodePart = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

/** Checks issuer, audience, expiry and a verified email. Throws on anything off. */
export function checkClaims(claims: GoogleClaims, audiences: string[], now = Date.now()): GoogleClaims & { email: string } {
  if (!ISSUERS.has(claims.iss)) throw new UnauthorizedException('Not a Google token');
  if (!audiences.includes(claims.aud)) throw new UnauthorizedException('Token is for another app');
  if (!claims.exp || claims.exp * 1000 < now - 60_000) throw new UnauthorizedException('Token expired');
  const verified = claims.email_verified === true || claims.email_verified === 'true';
  if (!claims.email || !verified) throw new UnauthorizedException('Your Google account needs a verified email');
  return { ...claims, email: claims.email.toLowerCase() };
}

@Injectable()
export class GoogleAuth {
  private readonly log = new Logger(GoogleAuth.name);
  private certs: { keys: Array<JsonWebKey & { kid: string }>; fetchedAt: number } | null = null;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly users: UsersRepository,
  ) {}

  get enabled() {
    return !!(this.config.GOOGLE_CLIENT_ID && this.config.GOOGLE_CLIENT_SECRET);
  }
  get nativeEnabled() {
    return this.config.GOOGLE_NATIVE_CLIENT_IDS.length > 0 || !!this.config.GOOGLE_CLIENT_ID;
  }
  private get callbackUrl() {
    return `${this.config.API_PUBLIC_URL}/auth/google/callback`;
  }

  /** The Google consent page for this sign-in, with PKCE. */
  async start(returnTo: string): Promise<string> {
    if (!this.enabled) throw new BadRequestException('Google sign-in is not set up on this server');
    if (!this.config.APP_RETURN_URL_PREFIXES.some((p) => returnTo.startsWith(p))) {
      throw new BadRequestException('returnTo is not an allowed app address');
    }
    const state = b64url(randomBytes(24));
    const verifier = b64url(randomBytes(32));
    await this.redis.set(`google:state:${state}`, JSON.stringify({ returnTo, verifier }), 'EX', STATE_TTL_S);
    const q = new URLSearchParams({
      client_id: this.config.GOOGLE_CLIENT_ID!,
      redirect_uri: this.callbackUrl,
      response_type: 'code',
      scope: 'openid email',
      state,
      code_challenge: b64url(createHash('sha256').update(verifier).digest()),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    return `${AUTH_URL}?${q}`;
  }

  /** Google sent the browser back. Returns where to send it next, with a one-time code or an error. */
  async callback(state: string, code: string | undefined, error: string | undefined): Promise<{ returnTo: string | null; query: Record<string, string> }> {
    const raw = state ? await this.redis.getdel(`google:state:${state}`) : null;
    if (!raw) return { returnTo: null, query: {} };
    const { returnTo, verifier } = JSON.parse(raw) as { returnTo: string; verifier: string };
    if (error || !code) return { returnTo, query: { google: 'error', reason: error === 'access_denied' ? 'cancelled' : 'failed' } };
    try {
      const res = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: this.config.GOOGLE_CLIENT_ID!,
          client_secret: this.config.GOOGLE_CLIENT_SECRET!,
          redirect_uri: this.callbackUrl,
          grant_type: 'authorization_code',
          code_verifier: verifier,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const body = (await res.json()) as { id_token?: string; error?: string };
      if (!res.ok || !body.id_token) throw new Error(body.error ?? `token endpoint answered ${res.status}`);
      // Straight from Google's token endpoint over TLS with our secret, so the claims are trusted (OIDC 3.1.3.7).
      const claims = checkClaims(decodePart(body.id_token.split('.')[1]), [this.config.GOOGLE_CLIENT_ID!]);
      const user = await this.userFor(claims);
      const once = b64url(randomBytes(24));
      await this.redis.set(`google:code:${once}`, user.id, 'EX', CODE_TTL_S);
      return { returnTo, query: { google: 'ok', code: once } };
    } catch (e) {
      this.log.warn(`Google callback failed: ${(e as Error).message}`);
      const reason = e instanceof UnauthorizedException ? 'unverified_email' : 'failed';
      return { returnTo, query: { google: 'error', reason } };
    }
  }

  /** Swaps the one-time code from the callback for the user it belongs to. */
  async exchange(code: string): Promise<User> {
    const userId = await this.redis.getdel(`google:code:${code}`);
    const user = userId ? await this.users.findById(userId) : null;
    if (!user) throw new UnauthorizedException('This sign-in has expired. Try again.');
    return user;
  }

  /** Native sign-in: verifies a Google ID token and returns its user. */
  async fromIdToken(idToken: string): Promise<User> {
    const parts = idToken.split('.');
    if (parts.length !== 3) throw new UnauthorizedException('Not a Google token');
    const header = decodePart(parts[0]) as { kid?: string; alg?: string };
    if (header.alg !== 'RS256' || !header.kid) throw new UnauthorizedException('Not a Google token');
    const jwk = await this.key(header.kid);
    const ok = verifySignature('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(parts[2], 'base64url'));
    if (!ok) throw new UnauthorizedException('Not a Google token');
    const audiences = [...this.config.GOOGLE_NATIVE_CLIENT_IDS, ...(this.config.GOOGLE_CLIENT_ID ? [this.config.GOOGLE_CLIENT_ID] : [])];
    return this.userFor(checkClaims(decodePart(parts[1]), audiences));
  }

  private async key(kid: string): Promise<JsonWebKey> {
    const fresh = this.certs && Date.now() - this.certs.fetchedAt < 3600_000;
    let found = fresh ? this.certs!.keys.find((k) => k.kid === kid) : undefined;
    if (!found) {
      const res = await fetch(CERTS_URL, { signal: AbortSignal.timeout(15_000) });
      this.certs = { keys: ((await res.json()) as { keys: Array<JsonWebKey & { kid: string }> }).keys, fetchedAt: Date.now() };
      found = this.certs.keys.find((k) => k.kid === kid);
    }
    if (!found) throw new UnauthorizedException('Not a Google token');
    return found;
  }

  /**
   * The Playling account for a Google account: the one already linked to it, else the account with the same
   * (Google-verified) email, which gets linked, else a new account with no password.
   */
  private async userFor(claims: GoogleClaims & { email: string }): Promise<User> {
    return (await this.users.findByGoogleSub(claims.sub)) ?? (await this.users.linkOrCreateGoogle(claims.sub, claims.email));
  }
}
