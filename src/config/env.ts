import { z } from 'zod';

type Env = Record<string, string | undefined>;

export class ConfigError extends Error {}

const blankToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

const int = (min: number, max: number, def: number) =>
  z.preprocess(blankToUndefined, z.coerce.number().int().min(min).max(max).default(def));

const str = z.preprocess(blankToUndefined, z.string());

const baseShape = {
  NODE_ENV: z.preprocess(blankToUndefined, z.enum(['development', 'production', 'test']).default('development')),
  DATABASE_PATH: z.preprocess(blankToUndefined, z.string().default('./data/taskmate.sqlite')),
  LOG_LEVEL: z.preprocess(
    blankToUndefined,
    z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  ),
};

const serveSchema = z.object({
  ...baseShape,
  HOST: z.preprocess(blankToUndefined, z.string().default('127.0.0.1')),
  PORT: int(0, 65535, 3000),
  GOOGLE_WEB_CLIENT_ID: str.pipe(z.string().min(1)),
  GOOGLE_BROWSER_CLIENT_ID: z.preprocess(blankToUndefined, z.string().min(1).optional()),
  JWT_SECRET: str.pipe(
    z.string().refine((s) => new TextEncoder().encode(s).length >= 32, 'minimal 32 byte'),
  ),
  JWT_ISSUER: str.pipe(z.string().min(1)),
  JWT_AUDIENCE: str.pipe(z.string().min(1)),
  ACCESS_TOKEN_TTL_SECONDS: int(60, 86400, 900),
  REFRESH_TOKEN_TTL_DAYS: int(1, 365, 30),
  AUTH_RATE_LIMIT_PER_MINUTE: int(1, 100000, 20),
  API_RATE_LIMIT_PER_MINUTE: int(1, 100000, 120),
  API_IP_RATE_LIMIT_PER_MINUTE: int(1, 100000, 300),
  TRUST_PROXY: z.preprocess(blankToUndefined, z.string().optional()),
  DOCS_ENABLED: z.preprocess(blankToUndefined, z.enum(['true', 'false']).default('true')),
});

const databaseSchema = z.object(baseShape);

const backupSchema = z.object({
  ...baseShape,
  BACKUP_DIR: str.pipe(z.string().min(1)),
  BACKUP_RETENTION_DAYS: int(1, 3650, 7),
});

const healthSchema = z.object({
  HOST: z.preprocess(blankToUndefined, z.string().default('127.0.0.1')),
  PORT: int(1, 65535, 3000),
});

function parse<T extends z.ZodType>(schema: T, env: Env): z.infer<T> {
  const result = schema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues
      .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('; ');
    throw new ConfigError(`Konfigurasi tidak valid: ${problems}`);
  }
  return result.data;
}

function parseTrustProxy(value: string | undefined): boolean | number | string[] {
  if (value === undefined) return false;
  const v = value.trim().toLowerCase();
  if (v === 'false' || v === '0') return false;
  if (v === 'true') {
    throw new ConfigError('TRUST_PROXY=true tidak diizinkan; isi jumlah hop atau daftar IP/CIDR proxy.');
  }
  if (/^\d+$/.test(v)) return Number(v);
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export interface ServeConfig {
  nodeEnv: 'development' | 'production' | 'test';
  host: string;
  port: number;
  databasePath: string;
  googleWebClientId: string;
  googleBrowserClientId?: string;
  jwtSecret: string;
  jwtIssuer: string;
  jwtAudience: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  authRateLimitPerMinute: number;
  apiRateLimitPerMinute: number;
  apiIpRateLimitPerMinute: number;
  trustProxy: boolean | number | string[];
  docsEnabled: boolean;
  logLevel: string;
}

export function loadServeConfig(env: Env = process.env): ServeConfig {
  const e = parse(serveSchema, env);
  return {
    nodeEnv: e.NODE_ENV,
    host: e.HOST,
    port: e.PORT,
    databasePath: e.DATABASE_PATH,
    googleWebClientId: e.GOOGLE_WEB_CLIENT_ID,
    googleBrowserClientId: e.GOOGLE_BROWSER_CLIENT_ID,
    jwtSecret: e.JWT_SECRET,
    jwtIssuer: e.JWT_ISSUER,
    jwtAudience: e.JWT_AUDIENCE,
    accessTokenTtlSeconds: e.ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlDays: e.REFRESH_TOKEN_TTL_DAYS,
    authRateLimitPerMinute: e.AUTH_RATE_LIMIT_PER_MINUTE,
    apiRateLimitPerMinute: e.API_RATE_LIMIT_PER_MINUTE,
    apiIpRateLimitPerMinute: e.API_IP_RATE_LIMIT_PER_MINUTE,
    trustProxy: parseTrustProxy(e.TRUST_PROXY),
    docsEnabled: e.DOCS_ENABLED === 'true',
    logLevel: e.LOG_LEVEL,
  };
}

export interface DatabaseConfig {
  databasePath: string;
  logLevel: string;
}

export function loadDatabaseConfig(env: Env = process.env): DatabaseConfig {
  const e = parse(databaseSchema, env);
  return { databasePath: e.DATABASE_PATH, logLevel: e.LOG_LEVEL };
}

export interface BackupConfig extends DatabaseConfig {
  backupDir: string;
  retentionDays: number;
}

export function loadBackupConfig(env: Env = process.env): BackupConfig {
  const e = parse(backupSchema, env);
  return {
    databasePath: e.DATABASE_PATH,
    logLevel: e.LOG_LEVEL,
    backupDir: e.BACKUP_DIR,
    retentionDays: e.BACKUP_RETENTION_DAYS,
  };
}

export function loadHealthConfig(env: Env = process.env): { host: string; port: number } {
  const e = parse(healthSchema, env);
  return { host: e.HOST, port: e.PORT };
}
