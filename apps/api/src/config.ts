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
  /**
   * Google sign-in: a "Web application" OAuth client. Its authorised redirect URI must be
   * <API_PUBLIC_URL>/auth/google/callback. Without these the Google button is hidden.
   */
  GOOGLE_CLIENT_ID: z.string().optional().transform((v) => v || undefined),
  GOOGLE_CLIENT_SECRET: z.string().optional().transform((v) => v || undefined),
  /** Optional: iOS and Android OAuth client IDs, for native sign-in in a store build (comma separated). */
  GOOGLE_NATIVE_CLIENT_IDS: z
    .string()
    .default('')
    .transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean)),
  /** Where the app may ask to be sent back after linking Steam or signing in with Google. */
  APP_RETURN_URL_PREFIXES: z
    .string()
    .default('playling://,exp://,exps://,http://localhost:8081')
    .transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean)),
});

export type AppConfig = z.infer<typeof schema>;
export const APP_CONFIG = Symbol('APP_CONFIG');
export const loadConfig = (env: NodeJS.ProcessEnv = process.env): AppConfig => schema.parse(env);
