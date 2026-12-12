import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { client, login, startHarness, type Client, type Harness } from './helpers.ts';

let h: Harness;
let c: Client;

beforeAll(async () => {
  h = await startHarness();
  c = client(h);
});
afterAll(() => h.close());

describe('TM-11 dashboard', () => {
  test('pengguna baru: semua nol dan array kosong', async () => {
    const u = await login(c, 'dash-empty');
    const res = await c.get('/dashboard', u.access);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      summary: { total: 0, pending: 0, completed: 0 },
      recent_tasks: [],
      recent_limit: 5,
    });
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  test('dua tugas: recent berisi keduanya', async () => {
    const u = await login(c, 'dash-two');
    await c.post('/tasks', { title: 'satu', priority: 'low' }, u.access);
    await c.post('/tasks', { title: 'dua', priority: 'high' }, u.access);
    const res = await c.get('/dashboard', u.access);
    expect(res.body.data.summary.total).toBe(2);
    expect(res.body.data.recent_tasks.map((t: { title: string }) => t.title)).toEqual(['dua', 'satu']);
  });

  test('dataset campuran: hitungan seluruh tugas, recent maksimal lima', async () => {
    const u = await login(c, 'dash-mixed');
    const ids: number[] = [];
    for (let i = 0; i < 8; i++) {
      ids.push((await c.post('/tasks', { title: `t${i}`, priority: 'medium' }, u.access)).body.data.task.id);
    }
    for (const i of [0, 1, 2]) await c.patch(`/tasks/${ids[i]}/status`, { is_done: true }, u.access);
    const res = await c.get('/dashboard', u.access);
    expect(res.body.data.summary).toEqual({ total: 8, pending: 5, completed: 3 });
    expect(res.body.data.recent_tasks.map((t: { id: number }) => t.id)).toEqual(ids.slice(3).reverse());
  });

  test('POST ke dashboard 405', async () => {
    const u = await login(c, 'dash-405');
    const res = await c.post('/dashboard', {}, u.access);
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('GET');
  });
});
