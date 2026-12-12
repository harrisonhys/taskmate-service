import type { RequestHandler } from 'express';
import type { AppDeps } from '../../deps.ts';
import { nowSeconds } from '../../deps.ts';
import { accountDisabled, unauthenticated } from '../../shared/errors.ts';
import { authRepository } from './repository.ts';
import type { TokenService } from './token-service.ts';

/** Verifikasi JWT lalu cek sesi dan user di database pada setiap request. */
export function createAuthMiddleware(deps: AppDeps, tokens: TokenService): RequestHandler {
  return async (req, _res, next) => {
    try {
      const header = req.headers.authorization;
      const match = header ? /^Bearer ([^\s]+)$/.exec(header) : null;
      if (!match?.[1]) throw unauthenticated();

      const claims = await tokens.verifyAccess(match[1], deps.clock());

      const session = authRepository.findSession(deps.db, claims.sessionId);
      const now = nowSeconds(deps);
      if (!session || session.user_id !== claims.userId || session.revoked_at !== null || session.expires_at <= now) {
        throw unauthenticated();
      }
      const user = authRepository.findUserById(deps.db, claims.userId);
      if (!user) throw unauthenticated();
      if (user.status === 'disabled') throw accountDisabled();

      req.auth = { userId: claims.userId, sessionId: claims.sessionId };
      next();
    } catch (err) {
      next(err);
    }
  };
}
