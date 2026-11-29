import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().default('postgres://localhost:5432/playling'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 bytes (openssl rand -base64 32)'),
  /** Where phones and browsers reach this API. Steam sends players back here after sign-in. */
  API_PUBLIC_URL: z.string().url().default('http://localhost:3000'),
  /** Optional. Without it, linking still works but the library comes from a demo list. */
  STEAM_API_KEY: z.string().optional().transform((v) => v || undefined),
  /** Where the app may ask to be sent back after linking Steam. */
  APP_RETURN_URL_PREFIXES: z
    .string()
    .default('playling://,exp://,exps://,http://localhost:8081')
    .transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean)),
});

export type AppConfig = z.infer<typeof schema>;
export const APP_CONFIG = Symbol('APP_CONFIG');
export const loadConfig = (env: NodeJS.ProcessEnv = process.env): AppConfig => schema.parse(env);
