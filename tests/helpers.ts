import { mkdtempSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pino from 'pino';
import { createApp } from '../src/app.ts';
import type { ServeConfig } from '../src/config/env.ts';
import { openDatabase } from '../src/db/connection.ts';
import { runMigrations } from '../src/db/migrate.ts';
import type { AppDeps } from '../src/deps.ts';
import type { GoogleClaims, GoogleVerifier } from '../src/modules/auth/google-verifier.ts';
import { AppError } from '../src/shared/errors.ts';

export const baseConfig = (databasePath: string, over: Partial<ServeConfig> = {}): ServeConfig => ({
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 0,
  databasePath,
  googleWebClientId: 'test-client-id',
  jwtSecret: 'x'.repeat(48),
  jwtIssuer: 'taskmate-test',
  jwtAudience: 'taskmate-test-api',
  accessTokenTtlSeconds: 900,
  refreshTokenTtlDays: 30,
  authRateLimitPerMinute: 1000,
  apiRateLimitPerMinute: 1000,
  apiIpRateLimitPerMinute: 1000,
  trustProxy: false,
  docsEnabled: true,
  logLevel: 'silent',
  ...over,
});

/** Token palsu: "sub:<sub>[:<email>]", "invalid", atau "down". */
export class FakeVerifier implements GoogleVerifier {
  calls = 0;
  async verify(idToken: string): Promise<GoogleClaims> {
    this.calls++;
    if (idToken === 'down') {
      throw new AppError(503, 'AUTH_PROVIDER_UNAVAILABLE', 'down');
    }
    const [kind, sub, email] = idToken.split(':');
    if (kind !== 'sub' || !sub) throw new AppError(401, 'GOOGLE_TOKEN_INVALID', 'invalid');
    return {
      sub,
      email: email ?? `${sub}@example.com`,
      emailVerified: true,
      name: `User ${sub}`,
      pictureUrl: null,
    };
  }
}

export interface Harness {
  deps: AppDeps;
  server: Server;
  baseUrl: string;
  dir: string;
  dbPath: string;
  verifier: FakeVerifier;
  time: { ms: number };
  close(): void;
}

export async function startHarness(opts: { config?: Partial<ServeConfig>; dir?: string; time?: { ms: number } } = {}): Promise<Harness> {
  const dir = opts.dir ?? mkdtempSync(join(tmpdir(), 'taskmate-test-'));
  const dbPath = join(dir, 'taskmate.sqlite');
  const db = openDatabase(dbPath);
  runMigrations(db);
  const verifier = new FakeVerifier();
  const time = opts.time ?? { ms: Date.UTC(2026, 10, 29, 12, 0, 0) };
  const deps: AppDeps = {
    config: baseConfig(dbPath, opts.config),
    db,
    googleVerifier: verifier,
    clock: () => time.ms,
    logger: pino({ level: 'silent' }),
    state: { shuttingDown: false },
  };
  const app = createApp(deps);
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = (server.address() as { port: number }).port;
  return {
    deps,
    server,
    baseUrl: `http://127.0.0.1:${port}/api/v1`,
    dir,
    dbPath,
    verifier,
    time,
    close() {
      server.closeAllConnections();
      server.close();
      try {
        db.close();
      } catch {
        // sudah tertutup
      }
      if (!opts.dir) rmSync(dir, { recursive: true, force: true });
    },
  };
}

export interface Res {
  status: number;
  headers: Headers;
  body: any;
}

export function client(h: Harness) {
  async function call(
    method: string,
    path: string,
    opts: { body?: unknown; raw?: string; token?: string; headers?: Record<string, string> } = {},
  ): Promise<Res> {
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
    let body: string | undefined;
    if (opts.raw !== undefined) body = opts.raw;
    else if (opts.body !== undefined) body = JSON.stringify(opts.body);
    if (body !== undefined && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${h.baseUrl}${path}`, { method, headers, body });
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : undefined };
  }
  return {
    call,
    get: (p: string, token?: string) => call('GET', p, { token }),
    post: (p: string, body: unknown, token?: string) => call('POST', p, { body, token }),
    patch: (p: string, body: unknown, token?: string) => call('PATCH', p, { body, token }),
  };
}

export type Client = ReturnType<typeof client>;

export interface Session {
  userId: string;
  access: string;
  refresh: string;
}

export async function login(c: Client, sub: string, device?: string): Promise<Session> {
  const res = await c.post('/auth/google', { id_token: `sub:${sub}`, device_name: device });
  if (res.status !== 200) throw new Error(`login gagal: ${res.status} ${JSON.stringify(res.body)}`);
  return {
    userId: res.body.data.user.id,
    access: res.body.data.tokens.access_token,
    refresh: res.body.data.tokens.refresh_token,
  };
}
