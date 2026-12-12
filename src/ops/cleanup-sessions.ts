import type { Database } from 'bun:sqlite';
import { authRepository } from '../modules/auth/repository.ts';

const RETENTION_SECONDS = 7 * 86_400;
const BATCH = 500;

/** Hapus sesi kedaluwarsa > 7 hari (token ikut terhapus). Task/user tidak disentuh. */
export function cleanupSessions(db: Database, nowMs: number = Date.now()): number {
  const cutoff = Math.floor(nowMs / 1000) - RETENTION_SECONDS;
  let total = 0;
  for (;;) {
    const n = authRepository.deleteExpiredSessionsBatch(db, cutoff, BATCH);
    total += n;
    if (n < BATCH) return total;
  }
}

/** Dipakai setelah restore: semua sesi aktif dicabut sebelum traffic dibuka. */
export function revokeAllSessions(db: Database, nowMs: number = Date.now()): number {
  return authRepository.revokeAllActiveSessions(db, Math.floor(nowMs / 1000));
}
