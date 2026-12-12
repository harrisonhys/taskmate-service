import express, { Router, type ErrorRequestHandler, type RequestHandler } from 'express';
import helmet from 'helmet';
import type { AppDeps } from './deps.ts';
import { isBusyError } from './db/connection.ts';
import { schemaProblems } from './db/migrate.ts';
import { createAuthMiddleware } from './modules/auth/middleware.ts';
import { createAuthRouter } from './modules/auth/routes.ts';
import { AuthService } from './modules/auth/service.ts';
import { createDocsRouter } from './modules/docs/routes.ts';
import { createDashboardRouter } from './modules/dashboard/routes.ts';
import { DashboardService } from './modules/dashboard/service.ts';
import { createTaskRouter } from './modules/tasks/routes.ts';
import { TaskService } from './modules/tasks/service.ts';
import { AppError } from './shared/errors.ts';
import { createWebRouter } from './modules/web/routes.ts';
import { createRateLimiter, ipKey } from './shared/rate-limit.ts';
import { requestId } from './shared/request-id.ts';
import { methodNotAllowed } from './shared/validation.ts';

const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};

/** Access log: route template, tanpa URL mentah, body, atau header Authorization. */
function accessLog(deps: AppDeps): RequestHandler {
  return (req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      // baseUrl sudah di-reset saat 'finish'; prefix diambil dari allowlist segmen statis.
      const segment = req.originalUrl.split('?')[0]?.split('/')[3];
      const prefix = segment === 'health' || segment === 'auth' ? `/api/v1/${segment}` : '/api/v1';
      const route = req.route?.path ? `${prefix}${req.route.path}` : 'unmatched';
      deps.logger.info({
        event: 'request',
        method: req.method,
        route,
        status: res.statusCode,
        latency_ms: Number((process.hrtime.bigint() - start) / 1_000_000n),
        request_id: req.requestId,
        user_id: req.auth?.userId,
        session_id: req.auth?.sessionId,
      });
    });
    next();
  };
}

function healthRouter(deps: AppDeps): Router {
  const r = Router();
  r.route('/live')
    .get((_req, res) => void res.status(200).json({ status: 'ok' }))
    .all(methodNotAllowed(['GET']));
  r.route('/ready')
    .get((_req, res) => {
      let ready = false;
      if (!deps.state.shuttingDown) {
        try {
          deps.db.query('SELECT 1').get();
          ready = schemaProblems(deps.db).length === 0;
        } catch {
          ready = false;
        }
      }
      res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'unavailable' });
    })
    .all(methodNotAllowed(['GET']));
  return r;
}

const notFound: RequestHandler = (_req, _res, next) =>
  next(new AppError(404, 'NOT_FOUND', 'Endpoint tidak ditemukan.'));

function errorHandler(deps: AppDeps): ErrorRequestHandler {
  return (err, req, res, _next) => {
    let status = 500;
    let code: AppError['code'] = 'INTERNAL_ERROR';
    let message = 'Terjadi kesalahan pada server.';
    let details: AppError['details'];

    if (err instanceof AppError) {
      status = err.status;
      code = err.code;
      message = err.message;
      details = err.details;
      for (const [k, v] of Object.entries(err.headers)) res.setHeader(k, v);
    } else if (isBusyError(err)) {
      status = 503;
      code = 'SERVICE_UNAVAILABLE';
      message = 'Layanan sedang sibuk. Coba lagi sebentar.';
      deps.logger.error({ event: 'sqlite_busy', request_id: req.requestId });
    } else if (typeof err === 'object' && err !== null && 'type' in err) {
      // Error dari body parser.
      switch ((err as { type: string }).type) {
        case 'entity.too.large':
          status = 413;
          code = 'PAYLOAD_TOO_LARGE';
          message = 'Body request melebihi 32 KiB.';
          break;
        case 'entity.parse.failed':
        case 'request.aborted':
        case 'request.size.invalid':
          status = 400;
          code = 'VALIDATION_ERROR';
          message = 'Body JSON tidak valid.';
          break;
        case 'encoding.unsupported':
        case 'charset.unsupported':
          status = 415;
          code = 'UNSUPPORTED_MEDIA_TYPE';
          message = 'Encoding body tidak didukung.';
          break;
        default:
          break;
      }
    }

    if (status === 500) {
      deps.logger.error({
        event: 'request_error',
        request_id: req.requestId,
        error_name: err instanceof Error ? err.name : 'unknown',
      });
    }
    if (res.headersSent) {
      res.end();
      return;
    }
    res.status(status).json({
      error: { code, message, ...(details ? { details } : {}) },
      request_id: req.requestId,
    });
  };
}

/** Membangun aplikasi tanpa listen agar dapat diuji. */
export function createApp(deps: AppDeps): express.Express {
  const { config, clock } = deps;
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', false);
  app.set('trust proxy', config.trustProxy);

  app.use(requestId, helmet(), noStore, accessLog(deps));

  const api = Router();
  api.use('/health', healthRouter(deps));

  const authService = new AuthService(deps);
  const authenticate = createAuthMiddleware(deps, authService.tokens);
  const ipLimiter = createRateLimiter({ limit: config.apiIpRateLimitPerMinute, key: ipKey('api'), now: clock });
  const userLimiter = createRateLimiter({
    limit: config.apiRateLimitPerMinute,
    key: (req) => (req.auth ? `user:${req.auth.userId}` : undefined),
    now: clock,
  });
  const protect = [ipLimiter, authenticate, userLimiter];
  const authLimiter = createRateLimiter({
    limit: config.authRateLimitPerMinute,
    key: ipKey('auth'),
    now: clock,
  });

  api.use('/auth', createAuthRouter({ service: authService, authLimiter, protect }));
  api.use(['/tasks', '/dashboard'], ...protect);
  api.use(createTaskRouter(new TaskService(deps)));
  api.use(createDashboardRouter(new DashboardService(deps)));

  app.use(createWebRouter(config.googleBrowserClientId ?? config.googleWebClientId));
  if (config.docsEnabled) app.use(createDocsRouter());
  app.use('/api/v1', api);
  app.use(notFound);
  app.use(errorHandler(deps));
  return app;
}
