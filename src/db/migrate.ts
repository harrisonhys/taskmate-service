import type { Database } from 'bun:sqlite';
import { createHash } from 'node:crypto';
import { migrations as registry, type Migration } from './migrations/index.ts';

export class MigrationError extends Error {}

const checksum = (sql: string) => createHash('sha256').update(sql).digest('hex');

interface AppliedRow {
  version: string;
  checksum: string;
}

function ensureMigrationTable(db: Database): void {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY NOT NULL,
    checksum TEXT NOT NULL,
    applied_at INTEGER NOT NULL
  )`);
}

function readApplied(db: Database): AppliedRow[] {
  return db
    .query('SELECT version, checksum FROM schema_migrations ORDER BY version')
    .all() as AppliedRow[];
}

/** Mengembalikan daftar masalah; kosong berarti skema sesuai registry. */
export function schemaProblems(db: Database, migrations: Migration[] = registry): string[] {
  const exists = db
    .query("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'")
    .get();
  if (!exists) return ['schema_migrations belum ada; jalankan migrate'];
  const applied = new Map(readApplied(db).map((r) => [r.version, r.checksum]));
  const problems: string[] = [];
  for (const m of migrations) {
    const got = applied.get(m.version);
    if (got === undefined) problems.push(`migrasi ${m.version} belum diterapkan`);
    else if (got !== checksum(m.sql)) problems.push(`checksum migrasi ${m.version} tidak cocok`);
  }
  const known = new Set(migrations.map((m) => m.version));
  for (const v of applied.keys()) {
    if (!known.has(v)) problems.push(`versi skema ${v} tidak dikenal oleh aplikasi ini`);
  }
  return problems;
}

export function runMigrations(db: Database, migrations: Migration[] = registry): string[] {
  ensureMigrationTable(db);
  const applied = new Map(readApplied(db).map((r) => [r.version, r.checksum]));

  // Verifikasi dahulu agar mismatch gagal sebelum perubahan apa pun.
  for (const m of migrations) {
    const got = applied.get(m.version);
    if (got !== undefined && got !== checksum(m.sql)) {
      throw new MigrationError(
        `Checksum migrasi ${m.version} tidak cocok. Migrasi yang sudah diterapkan tidak boleh diubah.`,
      );
    }
  }

  const newlyApplied: string[] = [];
  for (const m of migrations) {
    if (applied.has(m.version)) continue;
    const apply = db.transaction(() => {
      db.exec(m.sql);
      db.query('INSERT INTO schema_migrations (version, checksum, applied_at) VALUES (?, ?, ?)').run(
        m.version,
        checksum(m.sql),
        Math.floor(Date.now() / 1000),
      );
    });
    try {
      apply.immediate();
    } catch (err) {
      throw new MigrationError(
        `Migrasi ${m.version} gagal: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    newlyApplied.push(m.version);
  }
  return newlyApplied;
}
