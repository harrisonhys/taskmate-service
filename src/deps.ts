import type { Database } from 'bun:sqlite';
import type { Logger } from 'pino';
import type { ServeConfig } from './config/env.ts';
import type { GoogleVerifier } from './modules/auth/google-verifier.ts';

export interface AppDeps {
  config: ServeConfig;
  db: Database;
  googleVerifier: GoogleVerifier;
  /** Waktu sekarang dalam milidetik; dapat diinjeksi pada test. */
  clock: () => number;
  logger: Logger;
  /** Dibaca oleh readiness check; diubah oleh server saat shutdown. */
  state: { shuttingDown: boolean };
}

export const nowSeconds = (deps: Pick<AppDeps, 'clock'>): number => Math.floor(deps.clock() / 1000);
