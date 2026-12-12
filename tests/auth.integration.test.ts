import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SignJWT } from 'jose';
import { client, login, startHarness, type Client, type Harness } from './helpers.ts';

let h: Harness;
let c: Client;

beforeAll(async () => {
  h = await startHarness();
  c = client(h);
});
afterAll(() => h.close());

describe('TM-01 login Google', () => {
  test('user baru lalu login ulang memakai user yang sama', async () => {
    const first = await c.post('/auth/google', { id_token: 'sub:s1', device_name: 'Pixel 8' });
    expect(first.status).toBe(200);
    expect(first.body.data.is_new_user).toBe(true);
    expect(first.body.data.tokens.token_type).toBe('Bearer');
    expect(first.body.data.tokens.expires_in).toBe(900);
    expect(first.body.data.user.email_verified).toBe(true);
    expect(first.body.data.user).not.toHaveProperty('google_sub');
    expect(first.body.request_id).toBe(first.headers.get('x-request-id'));
    expect(first.headers.get('cache-control')).toBe('no-store');

    const second = await c.post('/auth/google', { id_token: 'sub:s1' });
    expect(second.body.data.is_new_user).toBe(false);
    expect(second.body.data.user.id).toBe(first.body.data.user.id);
    expect(second.body.data.tokens.refresh_token).not.toBe(first.body.data.tokens.refresh_token);
  });

  test('validasi body login', async () => {
    expect((await c.post('/auth/google', {})).status).toBe(400);
    expect((await c.post('/auth/google', { id_token: '' })).status).toBe(400);
    expect((await c.post('/auth/google', { id_token: 'sub:a', extra: 1 })).status).toBe(400);
    expect((await c.post('/auth/google', { id_token: 'sub:a', device_name: 'x'.repeat(101) })).status).toBe(400);
  });
});

describe('TM-02 login paralel dan kegagalan provider', () => {
  test('login paralel sub sama menghasilkan satu user dan sesi terpisah', async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () => c.post('/auth/google', { id_token: 'sub:parallel' })),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(new Set(results.map((r) => r.body.data.user.id)).size).toBe(1);
    expect(results.filter((r) => r.body.data.is_new_user).length).toBe(1);
    const users = h.deps.db.query("SELECT COUNT(*) AS n FROM users WHERE google_sub = 'parallel'").get() as { n: number };
    const sessions = h.deps.db
      .query('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?')
      .get(results[0]!.body.data.user.id) as { n: number };
    expect(users.n).toBe(1);
    expect(sessions.n).toBe(8);
  });

  test('token Google palsu 401 tanpa mutasi; provider gagal 503', async () => {
    const before = h.deps.db.query('SELECT COUNT(*) AS n FROM sessions').get() as { n: number };
    const bad = await c.post('/auth/google', { id_token: 'invalid' });
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe('GOOGLE_TOKEN_INVALID');
    const down = await c.post('/auth/google', { id_token: 'down' });
    expect(down.status).toBe(503);
    expect(down.body.error.code).toBe('AUTH_PROVIDER_UNAVAILABLE');
    const after = h.deps.db.query('SELECT COUNT(*) AS n FROM sessions').get() as { n: number };
    expect(after.n).toBe(before.n);
  });

  test('akun disabled ditolak 403 tanpa sesi baru', async () => {
    const s = await login(c, 'to-disable');
    h.deps.db.query("UPDATE users SET status = 'disabled' WHERE id = ?").run(s.userId);
    const before = h.deps.db.query('SELECT COUNT(*) AS n FROM sessions').get() as { n: number };
    const res = await c.post('/auth/google', { id_token: 'sub:to-disable' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_DISABLED');
    expect((h.deps.db.query('SELECT COUNT(*) AS n FROM sessions').get() as { n: number }).n).toBe(before.n);
  });
});

describe('TM-03 akses terlindungi', () => {
  test('token hilang/rusak ditolak', async () => {
    expect((await c.get('/auth/me')).status).toBe(401);
    expect((await c.get('/auth/me', 'garbage')).status).toBe(401);
    expect((await c.get('/tasks')).body.error.code).toBe('UNAUTHENTICATED');
    expect((await c.get('/dashboard', 'garbage')).status).toBe(401);
  });

  test('/auth/me mengembalikan profil', async () => {
    const s = await login(c, 'me-user');
    const me = await c.get('/auth/me', s.access);
    expect(me.status).toBe(200);
    expect(me.body.data.user.id).toBe(s.userId);
  });

  test('access token kedaluwarsa menghasilkan ACCESS_TOKEN_EXPIRED', async () => {
    const s = await login(c, 'expiry');
    h.time.ms += 901_000;
    try {
      const res = await c.get('/auth/me', s.access);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('ACCESS_TOKEN_EXPIRED');
    } finally {
      h.time.ms -= 901_000;
    }
  });

  test('signature/issuer/audience salah adalah UNAUTHENTICATED, bukan expired', async () => {
    const s = await login(c, 'forge');
    const now = Math.floor(h.time.ms / 1000);
    const forge = (secret: string, iss: string, aud: string) =>
      new SignJWT({ sid: 'x' })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(s.userId)
        .setJti('j')
        .setIssuer(iss)
        .setAudience(aud)
        .setIssuedAt(now - 5000)
        .setExpirationTime(now - 4000)
        .sign(new TextEncoder().encode(secret));
    const secret = 'x'.repeat(48);
    for (const t of [
      await forge('y'.repeat(48), 'taskmate-test', 'taskmate-test-api'),
      await forge(secret, 'other', 'taskmate-test-api'),
      await forge(secret, 'taskmate-test', 'other'),
    ]) {
      const res = await c.get('/auth/me', t);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    }
  });

  test('sid milik user lain, sesi expired, dan user disabled ditolak', async () => {
    const a = await login(c, 'owner-a');
    const b = await login(c, 'owner-b');
    const now = Math.floor(h.time.ms / 1000);
    const mismatch = await new SignJWT({ sid: (await sessionIdOf(b.access)) })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(a.userId)
      .setJti('j')
      .setIssuer('taskmate-test')
      .setAudience('taskmate-test-api')
      .setIssuedAt(now)
      .setExpirationTime(now + 600)
      .sign(new TextEncoder().encode('x'.repeat(48)));
    expect((await c.get('/tasks', mismatch)).status).toBe(401);

    h.time.ms += 31 * 86400_000;
    // token baru agar tidak kedaluwarsa; sesi sudah lewat batas absolut
    const stale = await new SignJWT({ sid: await sessionIdOf(a.access) })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(a.userId)
      .setJti('j')
      .setIssuer('taskmate-test')
      .setAudience('taskmate-test-api')
      .setIssuedAt(Math.floor(h.time.ms / 1000))
      .setExpirationTime(Math.floor(h.time.ms / 1000) + 600)
      .sign(new TextEncoder().encode('x'.repeat(48)));
    expect((await c.get('/tasks', stale)).body.error.code).toBe('UNAUTHENTICATED');
    h.time.ms -= 31 * 86400_000;

    h.deps.db.query("UPDATE users SET status = 'disabled' WHERE id = ?").run(b.userId);
    const res = await c.get('/dashboard', b.access);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_DISABLED');
  });
});

async function sessionIdOf(jwt: string): Promise<string> {
  const payload = JSON.parse(Buffer.from(jwt.split('.')[1]!, 'base64url').toString());
  return payload.sid;
}

describe('TM-04 refresh rotation', () => {
  test('refresh berotasi dan batas absolut tidak sliding', async () => {
    const login1 = await c.post('/auth/google', { id_token: 'sub:rot' });
    const t1 = login1.body.data.tokens;
    h.time.ms += 3600_000;
    const r = await c.post('/auth/refresh', { refresh_token: t1.refresh_token });
    expect(r.status).toBe(200);
    expect(r.body.data.tokens.refresh_token).not.toBe(t1.refresh_token);
    expect(r.body.data.tokens.refresh_expires_at).toBe(t1.refresh_expires_at);
    expect(r.body.data).not.toHaveProperty('is_new_user');
    const me = await c.get('/auth/me', r.body.data.tokens.access_token);
    expect(me.status).toBe(200);
  });

  test('reuse mencabut sesi dan commit-nya bertahan', async () => {
    const s = await login(c, 'reuse');
    const first = await c.post('/auth/refresh', { refresh_token: s.refresh });
    expect(first.status).toBe(200);
    const reuse = await c.post('/auth/refresh', { refresh_token: s.refresh });
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe('REFRESH_TOKEN_INVALID');
    // token pengganti dan access token sesi tersebut ikut tidak berlaku
    expect((await c.post('/auth/refresh', { refresh_token: first.body.data.tokens.refresh_token })).status).toBe(401);
    expect((await c.get('/auth/me', first.body.data.tokens.access_token)).status).toBe(401);
    const row = h.deps.db
      .query('SELECT revocation_reason AS r FROM sessions WHERE user_id = ?')
      .get(s.userId) as { r: string };
    expect(row.r).toBe('refresh_reuse');
  });

  test('refresh paralel: paling banyak satu sukses', async () => {
    const s = await login(c, 'race');
    const results = await Promise.all(
      Array.from({ length: 6 }, () => c.post('/auth/refresh', { refresh_token: s.refresh })),
    );
    expect(results.filter((r) => r.status === 200).length).toBeLessThanOrEqual(1);
    expect(results.filter((r) => r.status === 401).length).toBeGreaterThanOrEqual(5);
  });

  test('token tidak dikenal, expired, atau format salah', async () => {
    expect((await c.post('/auth/refresh', { refresh_token: 'AAAA' })).body.error.code).toBe('REFRESH_TOKEN_INVALID');
    expect((await c.post('/auth/refresh', { refresh_token: 'bad token!' })).status).toBe(400);
    expect((await c.post('/auth/refresh', { refresh_token: 'a'.repeat(513) })).status).toBe(400);
    const s = await login(c, 'exp-refresh');
    h.time.ms += 31 * 86400_000;
    const res = await c.post('/auth/refresh', { refresh_token: s.refresh });
    h.time.ms -= 31 * 86400_000;
    expect(res.body.error.code).toBe('REFRESH_TOKEN_INVALID');
  });

  test('akun disabled mendapat 403 saat refresh', async () => {
    const s = await login(c, 'refresh-disabled');
    h.deps.db.query("UPDATE users SET status = 'disabled' WHERE id = ?").run(s.userId);
    const res = await c.post('/auth/refresh', { refresh_token: s.refresh });
    expect(res.status).toBe(403);
  });

  test('hanya hash yang disimpan', async () => {
    const s = await login(c, 'hash-only');
    const rows = h.deps.db.query('SELECT token_hash FROM refresh_tokens').all() as { token_hash: string }[];
    expect(rows.some((r) => r.token_hash === s.refresh)).toBe(false);
    expect(rows.every((r) => r.token_hash.length === 64)).toBe(true);
  });
});

describe('TM-05 logout', () => {
  test('idempotent, mencabut sesi saat ini saja, tidak menghapus tugas', async () => {
    const dev1 = await login(c, 'multi', 'Perangkat 1');
    const dev2 = await login(c, 'multi', 'Perangkat 2');
    await c.post('/tasks', { title: 'Tetap ada', priority: 'low' }, dev1.access);

    const out = await c.call('POST', '/auth/logout', { body: { refresh_token: dev1.refresh } });
    expect(out.status).toBe(204);
    expect(out.body).toBeUndefined();
    expect(out.headers.get('x-request-id')).toBeTruthy();

    expect((await c.get('/auth/me', dev1.access)).status).toBe(401);
    expect((await c.post('/auth/refresh', { refresh_token: dev1.refresh })).status).toBe(401);
    expect((await c.get('/auth/me', dev2.access)).status).toBe(200);

    expect((await c.call('POST', '/auth/logout', { body: { refresh_token: dev1.refresh } })).status).toBe(204);
    expect((await c.call('POST', '/auth/logout', { body: { refresh_token: 'Tidak-Dikenal_123' } })).status).toBe(204);
    expect((await c.call('POST', '/auth/logout', { body: {} })).status).toBe(400);

    const list = await c.get('/tasks', dev2.access);
    expect(list.body.data.items.length).toBe(1);
  });
});

describe('TM-16 batas request', () => {
  test('413, 415, 400 JSON rusak, 404, 405', async () => {
    const big = await c.call('POST', '/auth/google', { raw: JSON.stringify({ id_token: 'a'.repeat(40_000) }) });
    expect(big.status).toBe(413);
    expect(big.body.error.code).toBe('PAYLOAD_TOO_LARGE');

    const media = await c.call('POST', '/auth/google', { raw: 'id_token=x', headers: { 'Content-Type': 'text/plain' } });
    expect(media.status).toBe(415);

    const malformed = await c.call('POST', '/auth/google', { raw: '{bad' });
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe('VALIDATION_ERROR');

    const nf = await c.get('/nope');
    expect(nf.status).toBe(404);
    expect(nf.body.error.code).toBe('NOT_FOUND');

    const na = await c.call('GET', '/auth/google');
    expect(na.status).toBe(405);
    expect(na.headers.get('allow')).toBe('POST');
    const s = await login(c, 'method-user');
    expect((await c.call('DELETE', '/tasks', { token: s.access })).status).toBe(405);
    expect((await c.call('PUT', '/tasks/1/status', { token: s.access })).headers.get('allow')).toBe('PATCH');
  });

  test('database tidak memuat token mentah', async () => {
    const s = await login(c, 'no-raw');
    const dump = JSON.stringify([
      h.deps.db.query('SELECT * FROM refresh_tokens').all(),
      h.deps.db.query('SELECT * FROM sessions').all(),
      h.deps.db.query('SELECT * FROM users').all(),
    ]);
    expect(dump.includes(s.refresh)).toBe(false);
    expect(dump.includes(s.access)).toBe(false);
  });

  test('rate limit auth 429 dengan Retry-After', async () => {
    const lim = await startHarness({ config: { authRateLimitPerMinute: 3 } });
    try {
      const lc = client(lim);
      for (let i = 0; i < 3; i++) expect((await lc.post('/auth/google', { id_token: 'invalid' })).status).toBe(401);
      const res = await lc.post('/auth/google', { id_token: 'invalid' });
      expect(res.status).toBe(429);
      expect(res.body.error.code).toBe('RATE_LIMITED');
      expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
      // health tidak ikut dibatasi
      expect((await lc.get('/health/live')).status).toBe(200);
    } finally {
      lim.close();
    }
  });

  test('rate limit per user pada endpoint domain', async () => {
    const lim = await startHarness({ config: { apiRateLimitPerMinute: 2 } });
    try {
      const lc = client(lim);
      const s = await login(lc, 'limited');
      expect((await lc.get('/tasks', s.access)).status).toBe(200);
      expect((await lc.get('/tasks', s.access)).status).toBe(200);
      expect((await lc.get('/tasks', s.access)).status).toBe(429);
    } finally {
      lim.close();
    }
  });
});
