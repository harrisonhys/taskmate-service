import { Database } from 'bun:sqlite';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BackupConfig } from '../config/env.ts';
import { openDatabase } from '../db/connection.ts';

const NAME_RE = /^taskmate-\d{8}T\d{6}Z(-\d+)?\.sqlite(\.json)?$/;

export interface BackupResult {
  file: string;
  sha256: string;
  bytes: number;
  pruned: string[];
}

/** Snapshot konsisten WAL lewat VACUUM INTO ke file baru yang unik. */
export function runBackup(config: BackupConfig, now: Date = new Date()): BackupResult {
  mkdirSync(config.backupDir, { recursive: true, mode: 0o700 });
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

  let file = join(config.backupDir, `taskmate-${stamp}.sqlite`);
  for (let i = 1; existsSync(file); i++) {
    file = join(config.backupDir, `taskmate-${stamp}-${i}.sqlite`);
  }

  const db = openDatabase(config.databasePath);
  try {
    db.query('VACUUM INTO ?').run(file);
  } finally {
    db.close();
  }

  const check = new Database(file, { readonly: true, strict: true });
  try {
    const integrity = check.query('PRAGMA integrity_check').all() as { integrity_check: string }[];
    if (integrity.length !== 1 || integrity[0]?.integrity_check !== 'ok') {
      throw new Error(`integrity_check backup gagal: ${file}`);
    }
    if (check.query('PRAGMA foreign_key_check').all().length > 0) {
      throw new Error(`foreign_key_check backup gagal: ${file}`);
    }
  } finally {
    check.close();
  }

  const sha256 = createHash('sha256').update(readFileSync(file)).digest('hex');
  const bytes = statSync(file).size;
  writeFileSync(
    `${file}.json`,
    JSON.stringify({ created_at: now.toISOString(), file, sha256, bytes }, null, 2),
    { flag: 'wx', mode: 0o600 },
  );

  return { file, sha256, bytes, pruned: prune(config, now) };
}

/** Hapus backup bernama baku yang lebih tua dari retensi. */
function prune(config: BackupConfig, now: Date): string[] {
  const cutoff = now.getTime() - config.retentionDays * 86_400_000;
  const removed: string[] = [];
  for (const name of readdirSync(config.backupDir)) {
    if (!NAME_RE.test(name)) continue;
    const path = join(config.backupDir, name);
    if (statSync(path).mtimeMs < cutoff) {
      unlinkSync(path);
      removed.push(name);
    }
  }
  return removed;
}
