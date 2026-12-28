import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load root .env if present (does not overwrite existing process.env variables)
const rootEnvPath = path.resolve(__dirname, '../../../.env');
const localEnvPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(localEnvPath)) {
  dotenv.config({ path: localEnvPath });
}
if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}

const DEV_FALLBACK_JWT_SECRET = 'cloudledger-dev-only-jwt-secret-min-32-chars!!';
const EXAMPLE_PLACEHOLDER_JWT_SECRET = 'replace-with-a-secure-64-char-random-secret';

const booleanStringSchema = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((val) => {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') {
      const normalized = val.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1') return true;
      if (normalized === 'false' || normalized === '0' || normalized === '') return false;
    }
    return false;
  });

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGODB_URI: z.string().trim().optional(),
  JWT_SECRET: z.string().optional(),
  JWT_EXPIRES_IN: z.string().trim().min(1).default('7d'),
  ALLOWED_ORIGINS: z.string().default('http://localhost:5173,http://localhost:5000'),
  TRUST_PROXY: booleanStringSchema,
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
});

export interface AppEnv {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  MONGODB_URI: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  ALLOWED_ORIGINS: string[];
  TRUST_PROXY: boolean;
  LOG_LEVEL: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
}

export function parseEnv(input: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = rawEnvSchema.safeParse(input);
  if (!parsed.success) {
    const flattened = z.flattenError(parsed.error);
    throw new Error(`Invalid environment configuration: ${JSON.stringify(flattened.fieldErrors)}`);
  }

  const data = parsed.data;
  const isProd = data.NODE_ENV === 'production';

  const mongoUri = data.MONGODB_URI && data.MONGODB_URI.length > 0
    ? data.MONGODB_URI
    : isProd
      ? ''
      : 'mongodb://127.0.0.1:27017/cloudledger';

  if (!mongoUri) {
    throw new Error('MONGODB_URI is required in production');
  }

  let jwtSecret = data.JWT_SECRET?.trim() ?? '';
  if (isProd) {
    if (
      jwtSecret.length < 32 ||
      jwtSecret === DEV_FALLBACK_JWT_SECRET ||
      jwtSecret === EXAMPLE_PLACEHOLDER_JWT_SECRET
    ) {
      throw new Error(
        'JWT_SECRET must be a strong non-default secret of at least 32 characters in production',
      );
    }
  } else if (jwtSecret.length < 32) {
    if (data.NODE_ENV === 'development') {
      console.warn(
        '[CloudLedger] JWT_SECRET missing or < 32 chars; using insecure development fallback secret.',
      );
    }
    jwtSecret = DEV_FALLBACK_JWT_SECRET;
  }

  const allowedOrigins = data.ALLOWED_ORIGINS.split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0);

  return {
    NODE_ENV: data.NODE_ENV,
    PORT: data.PORT,
    MONGODB_URI: mongoUri,
    JWT_SECRET: jwtSecret,
    JWT_EXPIRES_IN: data.JWT_EXPIRES_IN,
    ALLOWED_ORIGINS: allowedOrigins,
    TRUST_PROXY: data.TRUST_PROXY,
    LOG_LEVEL: data.LOG_LEVEL,
  };
}

export const env: AppEnv = parseEnv(process.env);
