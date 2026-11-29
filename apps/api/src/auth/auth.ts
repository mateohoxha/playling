import { Body, Controller, HttpCode, Injectable, Module, Post, UnauthorizedException } from '@nestjs/common';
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
    const valid = await this.hasher.verify(password, found?.passwordHash);
    if (!valid || !found) return null;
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

@Module({
  controllers: [AuthController],
  providers: [UsersRepository, CredentialsService, BearerAuth],
  exports: [UsersRepository],
})
export class AuthModule {}
