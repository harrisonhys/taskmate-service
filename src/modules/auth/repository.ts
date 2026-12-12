import type { Database } from 'bun:sqlite';

export interface UserRow {
  id: string;
  google_sub: string;
  email: string | null;
  email_verified: number;
  name: string | null;
  picture_url: string | null;
  status: 'active' | 'disabled';
  created_at: number;
  updated_at: number;
  last_login_at: number;
}

export interface SessionRow {
  id: string;
  user_id: string;
  device_name: string | null;
  created_at: number;
  expires_at: number;
  revoked_at: number | null;
  revocation_reason: string | null;
}

export interface RefreshLookup {
  token_id: string;
  token_expires_at: number;
  consumed_at: number | null;
  session_id: string;
  user_id: string;
  session_expires_at: number;
  revoked_at: number | null;
  user_status: 'active' | 'disabled';
}

export type RevocationReason = 'logout' | 'refresh_reuse';

export const authRepository = {
  findUserBySub(db: Database, sub: string): UserRow | null {
    return db.query('SELECT * FROM users WHERE google_sub = ?').get(sub) as UserRow | null;
  },

  findUserById(db: Database, id: string): UserRow | null {
    return db.query('SELECT * FROM users WHERE id = ?').get(id) as UserRow | null;
  },

  insertUser(
    db: Database,
    u: { id: string; sub: string; email: string | null; emailVerified: boolean; name: string | null; pictureUrl: string | null; now: number },
  ): void {
    db.query(
      `INSERT INTO users (id, google_sub, email, email_verified, name, picture_url, status, created_at, updated_at, last_login_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
    ).run(u.id, u.sub, u.email, u.emailVerified ? 1 : 0, u.name, u.pictureUrl, u.now, u.now, u.now);
  },

  updateUserProfile(
    db: Database,
    u: { id: string; email: string | null; emailVerified: boolean; name: string | null; pictureUrl: string | null; now: number },
  ): void {
    db.query(
      `UPDATE users SET email = ?, email_verified = ?, name = ?, picture_url = ?, updated_at = ?, last_login_at = ? WHERE id = ?`,
    ).run(u.email, u.emailVerified ? 1 : 0, u.name, u.pictureUrl, u.now, u.now, u.id);
  },

  insertSession(
    db: Database,
    s: { id: string; userId: string; deviceName: string | null; now: number; expiresAt: number },
  ): void {
    db.query(
      `INSERT INTO sessions (id, user_id, device_name, created_at, expires_at) VALUES (?, ?, ?, ?, ?)`,
    ).run(s.id, s.userId, s.deviceName, s.now, s.expiresAt);
  },

  findSession(db: Database, id: string): SessionRow | null {
    return db.query('SELECT * FROM sessions WHERE id = ?').get(id) as SessionRow | null;
  },

  /** Mengembalikan true bila sesi baru saja dicabut. */
  revokeSession(db: Database, id: string, reason: RevocationReason, now: number): boolean {
    const r = db
      .query('UPDATE sessions SET revoked_at = ?, revocation_reason = ? WHERE id = ? AND revoked_at IS NULL')
      .run(now, reason, id);
    return r.changes === 1;
  },

  insertRefreshToken(
    db: Database,
    t: { id: string; sessionId: string; hash: string; now: number; expiresAt: number },
  ): void {
    db.query(
      `INSERT INTO refresh_tokens (id, session_id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)`,
    ).run(t.id, t.sessionId, t.hash, t.now, t.expiresAt);
  },

  findRefreshByHash(db: Database, hash: string): RefreshLookup | null {
    return db
      .query(
        `SELECT rt.id AS token_id, rt.expires_at AS token_expires_at, rt.consumed_at,
                s.id AS session_id, s.user_id, s.expires_at AS session_expires_at, s.revoked_at,
                u.status AS user_status
         FROM refresh_tokens rt
         JOIN sessions s ON s.id = rt.session_id
         JOIN users u ON u.id = s.user_id
         WHERE rt.token_hash = ?`,
      )
      .get(hash) as RefreshLookup | null;
  },

  /** Konsumsi kondisional; true bila tepat satu baris berubah. */
  consumeRefreshToken(db: Database, id: string, now: number): boolean {
    return (
      db.query('UPDATE refresh_tokens SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL').run(now, id)
        .changes === 1
    );
  },

  revokeAllActiveSessions(db: Database, now: number): number {
    return db
      .query("UPDATE sessions SET revoked_at = ?, revocation_reason = 'logout' WHERE revoked_at IS NULL")
      .run(now).changes;
  },

  /** Hapus sesi yang kedaluwarsa sebelum cutoff; token ikut terhapus lewat cascade. */
  deleteExpiredSessionsBatch(db: Database, cutoff: number, batch: number): number {
    // RETURNING agar hitungan hanya sesi (changes juga menghitung baris cascade).
    return db
      .query('DELETE FROM sessions WHERE id IN (SELECT id FROM sessions WHERE expires_at < ? LIMIT ?) RETURNING id')
      .all(cutoff, batch).length;
  },
};
