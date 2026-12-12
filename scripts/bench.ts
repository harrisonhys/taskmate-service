/**
 * Benchmark TM-21: 1.000 tugas/user, 20 request bersamaan.
 * Jalankan: bun scripts/bench.ts   (memakai verifier palsu; bukan pengukuran Google)
 */
import { client, login, startHarness } from '../tests/helpers.ts';

const CONCURRENCY = 20;
const REQUESTS = 400;
const TASKS = 1000;

const h = await startHarness({ config: { apiRateLimitPerMinute: 1_000_000, apiIpRateLimitPerMinute: 1_000_000, authRateLimitPerMinute: 1_000_000 } });
const c = client(h);
const s = await login(c, 'bench');
const ids: number[] = [];
for (let i = 0; i < TASKS; i++) {
  ids.push((await c.post('/tasks', { title: `Tugas ${i}`, description: 'x'.repeat(200), priority: 'medium' }, s.access)).body.data.task.id);
}

async function measure(name: string, fn: (i: number) => Promise<number>) {
  const lat: number[] = [];
  let errors = 0;
  let next = 0;
  const t0 = performance.now();
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < REQUESTS) {
        const i = next++;
        const t = performance.now();
        const status = await fn(i);
        lat.push(performance.now() - t);
        if (status >= 400) errors++;
      }
    }),
  );
  const wall = (performance.now() - t0) / 1000;
  lat.sort((a, b) => a - b);
  const q = (p: number) => lat[Math.min(lat.length - 1, Math.floor(p * lat.length))]!.toFixed(1);
  console.log(`${name.padEnd(22)} rps=${(REQUESTS / wall).toFixed(0).padStart(5)}  p50=${q(0.5)}ms  p95=${q(0.95)}ms  p99=${q(0.99)}ms  errors=${errors}`);
}

console.log(`Bun ${Bun.version}, ${process.platform}/${process.arch}, ${TASKS} tugas, concurrency ${CONCURRENCY}, ${REQUESTS} req/skenario`);
await measure('GET /auth/me', async () => (await c.get('/auth/me', s.access)).status);
await measure('GET /dashboard', async () => (await c.get('/dashboard', s.access)).status);
await measure('GET /tasks?limit=20', async () => (await c.get('/tasks?limit=20', s.access)).status);
await measure('GET /tasks pending', async () => (await c.get('/tasks?status=pending&limit=100', s.access)).status);
await measure('PATCH status', async (i) => (await c.patch(`/tasks/${ids[i % ids.length]}/status`, { is_done: i % 2 === 0 }, s.access)).status);
await measure('POST /tasks', async (i) => (await c.post('/tasks', { title: `b${i}`, priority: 'low' }, s.access)).status);
h.close();
