import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, eq, isNull } from 'drizzle-orm';
import { isUniqueViolation, schema, type Database } from '../db/database.js';

export interface User {
  id: string;
  email: string;
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: User;
    refreshTokens: false;
  }
}

const publicColumns = { id: schema.users.id, email: schema.users.email };

@Injectable()
export class UsersRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async create(email: string, passwordHash: string): Promise<User> {
    try {
      const [user] = await this.db.insert(schema.users).values({ email, passwordHash }).returning(publicColumns);
      return user;
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('That email already has an account');
      throw error;
    }
  }

  async findById(id: string): Promise<User | null> {
    const [user] = await this.db.select(publicColumns).from(schema.users).where(eq(schema.users.id, id));
    return user ?? null;
  }

  /** passwordHash is null for Google-only accounts, which then can't sign in with a password. */
  async findCredentials(email: string): Promise<{ user: User; passwordHash: string | null } | null> {
    const [row] = await this.db.select().from(schema.users).where(eq(schema.users.email, email));
    return row ? { user: { id: row.id, email: row.email }, passwordHash: row.passwordHash } : null;
  }

  async findByGoogleSub(sub: string): Promise<User | null> {
    const [user] = await this.db.select(publicColumns).from(schema.users).where(eq(schema.users.googleSub, sub));
    return user ?? null;
  }

  /** Links a Google account to the account with its verified email, or creates a password-less account. */
  async linkOrCreateGoogle(sub: string, email: string): Promise<User> {
    const [linked] = await this.db
      .update(schema.users)
      .set({ googleSub: sub })
      .where(and(eq(schema.users.email, email), isNull(schema.users.googleSub)))
      .returning(publicColumns);
    if (linked) return linked;
    try {
      const [user] = await this.db.insert(schema.users).values({ email, googleSub: sub }).returning(publicColumns);
      return user;
    } catch (error) {
      // Lost a race with another sign-in for the same Google account, or the email is linked to another Google account.
      if (isUniqueViolation(error)) {
        const again = await this.findByGoogleSub(sub);
        if (again) return again;
        throw new ConflictException('That email is already linked to a different Google account');
      }
      throw error;
    }
  }

  async updatePasswordHash(id: string, passwordHash: string) {
    await this.db.update(schema.users).set({ passwordHash }).where(eq(schema.users.id, id));
  }
}
