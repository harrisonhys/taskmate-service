import { describe, expect, test } from 'bun:test';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Smoke test proses nyata (CLI -> migrate -> serve -> health -> SIGTERM).
 * Untuk menguji binary hasil build, set TASKMATE_BIN=/path/ke/taskmate.
 * Untuk image: lihat README (docker run), bukan test ini.
 */
const bin = process.env['TASKMATE_BIN'];
const cmd = bin ? [bin] : ['bun', join(import.meta.dir, '../src/cli.ts')];

const run = (args: string[], env: Record<string, string>) =>
  spawnSync(cmd[0]!, [...cmd.slice(1), ...args], { env: { ...process.env, ...env }, encoding: 'utf8' });

describe('TM-20 smoke test proses', () => {
  test('serve menolak skema belum dimigrasi; migrate lalu serve, ready, SIGTERM exit 0', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'taskmate-smoke-'));
    const port = String(30000 + Math.floor(Math.random() * 10000));
    const env = {
      DATABASE_PATH: join(dir, 'db', 'taskmate.sqlite'),
      PORT: port,
      HOST: '127.0.0.1',
      GOOGLE_WEB_CLIENT_ID: 'x',
      JWT_SECRET: 's'.repeat(40),
      JWT_ISSUER: 'i',
      JWT_AUDIENCE: 'a',
      LOG_LEVEL: 'silent',
    };
    try {
      const early = run(['serve'], env);
      expect(early.status).toBe(1);
      expect(early.stderr).toContain('migrate');

      const mig = run(['migrate'], env);
      expect(mig.status).toBe(0);
      expect(run(['migrate'], env).stdout).toContain('up-to-date');

      const child = spawn(cmd[0]!, [...cmd.slice(1), 'serve'], { env: { ...process.env, ...env } });
      const exited = new Promise<number | null>((r) => child.once('exit', (code) => r(code)));
      let ready = false;
      for (let i = 0; i < 50 && !ready; i++) {
        await Bun.sleep(100);
        try {
          ready = (await fetch(`http://127.0.0.1:${port}/api/v1/health/ready`)).status === 200;
        } catch {
          // belum listen
        }
      }
      expect(ready).toBe(true);
      expect(run(['healthcheck'], { PORT: port, HOST: '127.0.0.1' }).status).toBe(0);

      child.kill('SIGTERM');
      expect(await exited).toBe(0);
      expect(run(['healthcheck'], { PORT: port, HOST: '127.0.0.1' }).status).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 20000);
});
