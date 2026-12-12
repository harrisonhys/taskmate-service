import { randomUUID } from 'node:crypto';
import type { AppDeps } from '../../deps.ts';
import { nowSeconds } from '../../deps.ts';
import { accountDisabled, refreshTokenInvalid } from '../../shared/errors.ts';
import { isoFromEpoch } from '../../shared/serialize.ts';
import { authRepository as repo, type UserRow } from './repository.ts';
import { TokenService, hashRefreshToken, newRefreshToken } from './token-service.ts';

export interface UserDto {
  id: string;
  email: string | null;
  email_verified: boolean;
  name: string | null;
  picture_url: string | null;
  created_at: string;
}

export interface TokensDto {
  token_type: 'Bearer';
  access_token: string;
  expires_in: number;
  refresh_token: string;
  refresh_expires_at: string;
}

export const toUserDto = (u: UserRow): UserDto => ({
  id: u.id,
  email: u.email,
  email_verified: u.email_verified === 1,
  name: u.name,
  picture_url: u.picture_url,
  created_at: isoFromEpoch(u.created_at),
});

type RefreshOutcome =
  | { kind: 'ok'; userId: string; sessionId: string; refreshToken: string; expiresAt: number }
  | { kind: 'invalid' }
  | { kind: 'reused' }
  | { kind: 'disabled' };

export class AuthService {
  readonly tokens: TokenService;

  constructor(private readonly deps: AppDeps) {
    const c = deps.config;
    this.tokens = new TokenService(c.jwtSecret, c.jwtIssuer, c.jwtAudience, c.accessTokenTtlSeconds);
  }

  private async buildTokens(
    userId: string,
    sessionId: string,
    refreshToken: string,
    refreshExpiresAt: number,
  ): Promise<TokensDto> {
    const accessToken = await this.tokens.signAccess({ userId, sessionId }, this.deps.clock());
    return {
      token_type: 'Bearer',
      access_token: accessToken,
      expires_in: this.tokens.accessTtlSeconds,
      refresh_token: refreshToken,
      refresh_expires_at: isoFromEpoch(refreshExpiresAt),
    };
  }

  async loginWithGoogle(input: { idToken: string; deviceName: string | null }) {
    const { db, logger } = this.deps;
    // Verifikasi (jaringan) selesai sebelum transaksi write.
    let claims;
    try {
      claims = await this.deps.googleVerifier.verify(input.idToken);
    } catch (err) {
      logger.warn({ event: 'login_failure' });
      throw err;
    }

    const now = nowSeconds(this.deps);
    const sessionId = randomUUID();
    const refreshToken = newRefreshToken();
    const expiresAt = now + this.deps.config.refreshTokenTtlDays * 86400;

    const tx = db.transaction(() => {
      let user = repo.findUserBySub(db, claims.sub);
      let isNew = false;
      if (user) {
        if (user.status === 'disabled') return { disabled: true as const };
        repo.updateUserProfile(db, { id: user.id, email: claims.email, emailVerified: claims.emailVerified, name: claims.name, pictureUrl: claims.pictureUrl, now });
      } else {
        const id = randomUUID();
        repo.insertUser(db, { id, sub: claims.sub, email: claims.email, emailVerified: claims.emailVerified, name: claims.name, pictureUrl: claims.pictureUrl, now });
        isNew = true;
      }
      user = repo.findUserBySub(db, claims.sub)!;
      repo.insertSession(db, { id: sessionId, userId: user.id, deviceName: input.deviceName, now, expiresAt });
      repo.insertRefreshToken(db, {
        id: randomUUID(),
        sessionId,
        hash: hashRefreshToken(refreshToken),
        now,
        expiresAt,
      });
      return { disabled: false as const, user, isNew };
    });
    const result = tx.immediate();
    if (result.disabled) {
      logger.warn({ event: 'login_failure', reason: 'disabled' });
      throw accountDisabled();
    }

    const tokens = await this.buildTokens(result.user.id, sessionId, refreshToken, expiresAt);
    logger.info({ event: 'login_success', user_id: result.user.id, session_id: sessionId, is_new_user: result.isNew });
    return { user: toUserDto(result.user), tokens, is_new_user: result.isNew };
  }

  async refresh(refreshToken: string): Promise<TokensDto> {
    const { db, logger } = this.deps;
    const now = nowSeconds(this.deps);
    const hash = hashRefreshToken(refreshToken);
    const next = newRefreshToken();

    const tx = db.transaction((): RefreshOutcome => {
      const row = repo.findRefreshByHash(db, hash);
      if (!row) return { kind: 'invalid' };
      if (row.revoked_at !== null || row.session_expires_at <= now) return { kind: 'invalid' };
      if (row.user_status === 'disabled') return { kind: 'disabled' };
      if (row.token_expires_at <= now) return { kind: 'invalid' };
      if (row.consumed_at !== null) {
        repo.revokeSession(db, row.session_id, 'refresh_reuse', now);
        return { kind: 'reused' };
      }
      if (!repo.consumeRefreshToken(db, row.token_id, now)) {
        // Tidak seharusnya terjadi dalam transaksi write; perlakukan sebagai reuse.
        repo.revokeSession(db, row.session_id, 'refresh_reuse', now);
        return { kind: 'reused' };
      }
      repo.insertRefreshToken(db, {
        id: randomUUID(),
        sessionId: row.session_id,
        hash: hashRefreshToken(next),
        now,
        expiresAt: row.session_expires_at, // batas absolut, tidak sliding
      });
      return {
        kind: 'ok',
        userId: row.user_id,
        sessionId: row.session_id,
        refreshToken: next,
        expiresAt: row.session_expires_at,
      };
    });
    // Commit (termasuk pencabutan karena reuse) terjadi sebelum error dikirim.
    const outcome = tx.immediate();

    switch (outcome.kind) {
      case 'disabled':
        throw accountDisabled();
      case 'reused':
        logger.warn({ event: 'refresh_reuse' });
        throw refreshTokenInvalid();
      case 'invalid':
        throw refreshTokenInvalid();
      case 'ok': {
        const tokens = await this.buildTokens(
          outcome.userId,
          outcome.sessionId,
          outcome.refreshToken,
          outcome.expiresAt,
        );
        logger.info({ event: 'refresh_success', user_id: outcome.userId, session_id: outcome.sessionId });
        return tokens;
      }
    }
  }

  /** Idempotent: token tidak dikenal tidak menghasilkan error. */
  logout(refreshToken: string): void {
    const { db, logger } = this.deps;
    const now = nowSeconds(this.deps);
    const hash = hashRefreshToken(refreshToken);
    db.transaction(() => {
      const row = repo.findRefreshByHash(db, hash);
      if (row && repo.revokeSession(db, row.session_id, 'logout', now)) {
        logger.info({ event: 'logout', user_id: row.user_id, session_id: row.session_id });
      }
    }).immediate();
  }

  me(userId: string): UserDto | null {
    const u = repo.findUserById(this.deps.db, userId);
    return u ? toUserDto(u) : null;
  }
}
