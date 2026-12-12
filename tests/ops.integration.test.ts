import { Database } from 'bun:sqlite';
import { describe, expect, test } from 'bun:test';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/db/connection.ts';
import { MigrationError, runMigrations, schemaProblems } from '../src/db/migrate.ts';
import { loadBackupConfig, loadHealthConfig, loadServeConfig, ConfigError } from '../src/config/env.ts';
import { runBackup } from '../src/ops/backup.ts';
import { cleanupSessions, revokeAllSessions } from '../src/ops/cleanup-sessions.ts';
import { client, login, startHarness } from './helpers.ts';

const tmp = () => mkdtempSync(join(tmpdir(), 'taskmate-ops-'));

describe('TM-18 migrasi', () => {
  test('migrate dua kali aman; checksum mismatch gagal jelas', () => {
    const dir = tmp();
    const db = openDatabase(join(dir, 'a.sqlite'));
    try {
      expect(schemaProblems(db).length).toBeGreaterThan(0);
      expect(runMigrations(db)).toEqual(['001_auth', '002_tasks']);
      expect(runMigrations(db)).toEqual([]);
      expect(schemaProblems(db)).toEqual([]);

      db.query("UPDATE schema_migrations SET checksum = 'bad' WHERE version = '001_auth'").run();
      expect(() => runMigrations(db)).toThrow(MigrationError);
      expect(schemaProblems(db).join()).toContain('checksum');
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('migrasi gagal di-rollback seluruhnya', () => {
    const dir = tmp();
    const db = openDatabase(join(dir, 'b.sqlite'));
    try {
      expect(() =>
        runMigrations(db, [{ version: '001_x', sql: 'CREATE TABLE ok (a); CREATE TABLE ok (a);' }]),
      ).toThrow(MigrationError);
      expect(db.query("SELECT name FROM sqlite_master WHERE name = 'ok'").get()).toBeNull();
      expect(db.query('SELECT COUNT(*) AS n FROM schema_migrations').get()).toEqual({ n: 0 });
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('health: live selalu ok; ready 503 bila skema tidak cocok atau shutdown', async () => {
    const h = await startHarness();
    try {
      const c = client(h);
      expect((await c.get('/health/live')).body).toEqual({ status: 'ok' });
      expect((await c.get('/health/ready')).body).toEqual({ status: 'ready' });

      h.deps.db.query("UPDATE schema_migrations SET checksum = 'x' WHERE version = '002_tasks'").run();
      const bad = await c.get('/health/ready');
      expect(bad.status).toBe(503);
      expect(JSON.stringify(bad.body)).not.toContain('checksum');
      h.deps.db.query('DELETE FROM schema_migrations WHERE version = ?').run('002_tasks');
      expect((await c.get('/health/ready')).status).toBe(503);

      const h2 = await startHarness();
      try {
        h2.deps.state.shuttingDown = true;
        expect((await client(h2).get('/health/ready')).status).toBe(503);
        expect((await client(h2).get('/health/live')).status).toBe(200);
      } finally {
        h2.close();
      }
    } finally {
      h.close();
    }
  });
});

describe('konfigurasi', () => {
  const valid = {
    GOOGLE_WEB_CLIENT_ID: 'id',
    JWT_SECRET: 's'.repeat(32),
    JWT_ISSUER: 'iss',
    JWT_AUDIENCE: 'aud',
  };

  test('serve gagal jelas bila secret/wajib hilang atau pendek', () => {
    expect(() => loadServeConfig({})).toThrow(ConfigError);
    expect(() => loadServeConfig({ ...valid, JWT_SECRET: 'pendek' })).toThrow(/JWT_SECRET/);
    expect(() => loadServeConfig({ ...valid, TRUST_PROXY: 'true' })).toThrow(ConfigError);
  });

  test('default sesuai spesifikasi', () => {
    const c = loadServeConfig(valid);
    expect(c).toMatchObject({
      port: 3000,
      accessTokenTtlSeconds: 900,
      refreshTokenTtlDays: 30,
      authRateLimitPerMinute: 20,
      apiRateLimitPerMinute: 120,
      apiIpRateLimitPerMinute: 300,
      trustProxy: false,
    });
    expect(loadServeConfig({ ...valid, TRUST_PROXY: '1' }).trustProxy).toBe(1);
  });

  test('healthcheck dan backup tidak butuh secret', () => {
    expect(loadHealthConfig({})).toEqual({ host: '127.0.0.1', port: 3000 });
    expect(() => loadBackupConfig({})).toThrow(/BACKUP_DIR/);
    expect(loadBackupConfig({ BACKUP_DIR: '/b' }).retentionDays).toBe(7);
  });
});

describe('TM-15 persistensi', () => {
  test('restart dengan DB dan secret sama mempertahankan akun, tugas, dan sesi', async () => {
    const dir = tmp();
    const time = { ms: Date.UTC(2026, 10, 29, 12, 0, 0) };
    try {
      const h1 = await startHarness({ dir, time });
      const s = await login(client(h1), 'persist');
      await client(h1).post('/tasks', { title: 'bertahan', priority: 'high' }, s.access);
      h1.close();

      const h2 = await startHarness({ dir, time });
      try {
        const c2 = client(h2);
        const list = await c2.get('/tasks', s.access);
        expect(list.status).toBe(200);
        expect(list.body.data.items[0].title).toBe('bertahan');
        expect((await c2.post('/auth/refresh', { refresh_token: s.refresh })).status).toBe(200);
      } finally {
        h2.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('TM-19 backup/restore dan cleanup', () => {
  test('backup konsisten, restore mengembalikan tugas, sesi dicabut', async () => {
    const dir = tmp();
    const backupDir = join(dir, 'backups');
    const h = await startHarness({ dir });
    try {
      const c = client(h);
      const s = await login(c, 'bk');
      await c.post('/tasks', { title: 'dibackup', priority: 'low' }, s.access);

      const result = runBackup({ databasePath: h.dbPath, logLevel: 'silent', backupDir, retentionDays: 7 });
      expect(existsSync(result.file)).toBe(true);
      expect(existsSync(`${result.file}.json`)).toBe(true);
      expect(result.sha256).toHaveLength(64);

      // Backup kedua pada detik yang sama tidak menimpa file pertama.
      const second = runBackup({ databasePath: h.dbPath, logLevel: 'silent', backupDir, retentionDays: 7 }, new Date());
      expect(second.file).not.toBe(result.file);

      // Data setelah backup tidak ikut.
      await c.post('/tasks', { title: 'setelah backup', priority: 'low' }, s.access);
      h.close();

      // Restore ke lokasi lain.
      const restored = join(dir, 'restored.sqlite');
      copyFileSync(result.file, restored);
      const db = openDatabase(restored);
      try {
        expect(schemaProblems(db)).toEqual([]);
        expect((db.query('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check).toBe('ok');
        expect(db.query('PRAGMA foreign_key_check').all()).toEqual([]);
        const titles = (db.query('SELECT title FROM tasks').all() as { title: string }[]).map((r) => r.title);
        expect(titles).toEqual(['dibackup']);
        expect(revokeAllSessions(db)).toBeGreaterThan(0);
        expect(db.query('SELECT COUNT(*) AS n FROM sessions WHERE revoked_at IS NULL').get()).toEqual({ n: 0 });
      } finally {
        db.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('retensi hanya menghapus file backup berpola lama', async () => {
    const dir = tmp();
    const backupDir = join(dir, 'backups');
    const h = await startHarness({ dir });
    try {
      runBackup({ databasePath: h.dbPath, logLevel: 'silent', backupDir, retentionDays: 7 }, new Date('2026-01-01T00:00:00Z'));
      writeFileSync(join(backupDir, 'catatan-operator.txt'), 'jangan hapus');
      const old = readdirSync(backupDir).map((f) => join(backupDir, f));
      const past = new Date('2026-01-01T00:00:00Z');
      for (const f of old) utimesSync(f, past, past);
      const res = runBackup({ databasePath: h.dbPath, logLevel: 'silent', backupDir, retentionDays: 7 }, new Date('2026-03-01T00:00:00Z'));
      expect(res.pruned.length).toBe(2);
      expect(existsSync(join(backupDir, 'catatan-operator.txt'))).toBe(true);
    } finally {
      h.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('cleanup hapus sesi lewat retensi, tidak menyentuh tugas/user/sesi aktif', async () => {
    const h = await startHarness();
    try {
      const c = client(h);
      const old = await login(c, 'cl-old');
      await c.post('/tasks', { title: 'aman', priority: 'low' }, old.access);
      const t0 = h.time.ms;
      h.time.ms += 40 * 86400_000; // sesi pertama kedaluwarsa 10 hari lalu
      const fresh = await login(c, 'cl-fresh');

      const removed = cleanupSessions(h.deps.db, h.time.ms);
      expect(removed).toBe(1);
      expect(h.deps.db.query('SELECT COUNT(*) AS n FROM refresh_tokens').get()).toEqual({ n: 1 });
      expect(h.deps.db.query('SELECT COUNT(*) AS n FROM tasks').get()).toEqual({ n: 1 });
      expect(h.deps.db.query('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 2 });
      expect((await c.get('/auth/me', fresh.access)).status).toBe(200);
      h.time.ms = t0;
    } finally {
      h.close();
    }
  });
});

describe('TM-17 SQLITE_BUSY', () => {
  test('lock dari koneksi lain dipetakan ke 503 tanpa loop', async () => {
    const h = await startHarness();
    try {
      const c = client(h);
      const s = await login(c, 'busy');
      h.deps.db.exec('PRAGMA busy_timeout = 100');
      const other = new Database(h.dbPath, { strict: true });
      other.exec('BEGIN IMMEDIATE');
      try {
        const res = await c.post('/tasks', { title: 'x', priority: 'low' }, s.access);
        expect(res.status).toBe(503);
        expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
      } finally {
        other.exec('ROLLBACK');
        other.close();
      }
      expect((await c.post('/tasks', { title: 'x', priority: 'low' }, s.access)).status).toBe(201);
    } finally {
      h.close();
    }
  });
});

describe('dokumentasi /docs', () => {
  test('menyajikan Swagger UI, init, dan spesifikasi dengan CSP khusus', async () => {
    const h = await startHarness();
    try {
      const base = h.baseUrl.replace('/api/v1', '');
      const page = await fetch(`${base}/docs`);
      expect(page.status).toBe(200);
      expect(await page.text()).toContain('swagger-ui-bundle.js');
      expect(page.headers.get('content-security-policy')).toContain('cdn.jsdelivr.net');
      expect((await fetch(`${base}/docs/init.js`)).status).toBe(200);
      const spec = await fetch(`${base}/docs/openapi.yaml`);
      expect(await spec.text()).toContain('openapi: 3.0.3');
      // API tetap memakai CSP ketat bawaan
      const api = await fetch(`${h.baseUrl}/health/live`);
      expect(api.headers.get('content-security-policy')).not.toContain('jsdelivr');
    } finally {
      h.close();
    }
  });

  test('DOCS_ENABLED=false menutup /docs', async () => {
    const h = await startHarness({ config: { docsEnabled: false } });
    try {
      expect((await fetch(`${h.baseUrl.replace('/api/v1', '')}/docs`)).status).toBe(404);
    } finally {
      h.close();
    }
  });
});
