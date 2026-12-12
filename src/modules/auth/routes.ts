import express, { Router, type RequestHandler } from 'express';
import { unauthenticated } from '../../shared/errors.ts';
import { sendData, sendNoContent } from '../../shared/serialize.ts';
import { methodNotAllowed, parseWith, requireJson } from '../../shared/validation.ts';
import type { AuthService } from './service.ts';
import { googleLoginSchema, logoutSchema, refreshSchema } from './schema.ts';

const wrap =
  (fn: (req: express.Request, res: express.Response) => Promise<void> | void): RequestHandler =>
  async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (err) {
      next(err);
    }
  };

export function createAuthRouter(opts: {
  service: AuthService;
  /** Batas gabungan per IP untuk login/refresh/logout. */
  authLimiter: RequestHandler;
  /** Middleware untuk /auth/me. */
  protect: RequestHandler[];
}): Router {
  const { service } = opts;
  const r = Router();
  const body = [opts.authLimiter, requireJson, express.json({ limit: '32kb' })];

  r.route('/google')
    .post(
      ...body,
      wrap(async (req, res) => {
        const input = parseWith(googleLoginSchema, req.body, 'Periksa kembali data login.');
        const result = await service.loginWithGoogle({
          idToken: input.id_token,
          deviceName: input.device_name ?? null,
        });
        sendData(res, 200, result);
      }),
    )
    .all(methodNotAllowed(['POST']));

  r.route('/refresh')
    .post(
      ...body,
      wrap(async (req, res) => {
        const input = parseWith(refreshSchema, req.body, 'Periksa kembali data refresh.');
        const tokens = await service.refresh(input.refresh_token);
        sendData(res, 200, { tokens });
      }),
    )
    .all(methodNotAllowed(['POST']));

  r.route('/logout')
    .post(
      ...body,
      wrap((req, res) => {
        const input = parseWith(logoutSchema, req.body, 'Periksa kembali data logout.');
        service.logout(input.refresh_token);
        sendNoContent(res);
      }),
    )
    .all(methodNotAllowed(['POST']));

  r.route('/me')
    .get(
      ...opts.protect,
      wrap((req, res) => {
        const user = service.me(req.auth!.userId);
        if (!user) throw unauthenticated();
        sendData(res, 200, { user });
      }),
    )
    .all(methodNotAllowed(['GET']));

  return r;
}
