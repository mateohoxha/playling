import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { eq } from 'drizzle-orm';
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

  async findCredentials(email: string): Promise<{ user: User; passwordHash: string } | null> {
    const [row] = await this.db.select().from(schema.users).where(eq(schema.users.email, email));
    return row ? { user: { id: row.id, email: row.email }, passwordHash: row.passwordHash } : null;
  }

  async updatePasswordHash(id: string, passwordHash: string) {
    await this.db.update(schema.users).set({ passwordHash }).where(eq(schema.users.id, id));
  }
}
