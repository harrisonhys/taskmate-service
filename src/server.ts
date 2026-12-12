import type { Server } from 'node:http';
import { createApp } from './app.ts';
import { loadServeConfig } from './config/env.ts';
import { openDatabase } from './db/connection.ts';
import { schemaProblems } from './db/migrate.ts';
import type { AppDeps } from './deps.ts';
import { GoogleAuthLibraryVerifier } from './modules/auth/google-verifier.ts';
import { createLogger } from './shared/logger.ts';

const SHUTDOWN_GRACE_MS = 10_000;

export async function serve(): Promise<void> {
  const config = loadServeConfig();
  const logger = createLogger(config.logLevel);
  const db = openDatabase(config.databasePath);

  const problems = schemaProblems(db);
  if (problems.length > 0) {
    db.close();
    throw new Error(`Skema database tidak siap: ${problems.join('; ')}. Jalankan "migrate" terlebih dahulu.`);
  }

  const deps: AppDeps = {
    config,
    db,
    googleVerifier: new GoogleAuthLibraryVerifier([config.googleWebClientId, ...(config.googleBrowserClientId ? [config.googleBrowserClientId] : [])]),
    clock: () => Date.now(),
    logger,
    state: { shuttingDown: false },
  };

  const app = createApp(deps);
  const server: Server = await new Promise((resolve, reject) => {
    const s = app.listen(config.port, config.host, () => resolve(s));
    s.once('error', reject);
  });
  logger.info({ event: 'server_started', host: config.host, port: config.port });

  let stopping = false;
  const shutdown = (signal: string) => {
    if (stopping) return;
    stopping = true;
    deps.state.shuttingDown = true; // readiness 503
    logger.info({ event: 'shutdown_started', signal });
    const force = setTimeout(() => {
      logger.warn({ event: 'shutdown_forced' });
      server.closeAllConnections();
    }, SHUTDOWN_GRACE_MS);
    force.unref();
    server.close(() => {
      clearTimeout(force);
      try {
        db.close();
      } catch {
        // koneksi sudah tertutup
      }
      logger.info({ event: 'shutdown_complete' });
      process.exit(0);
    });
    server.closeIdleConnections();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
