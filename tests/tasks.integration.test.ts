import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { isValidCalendarDate } from '../src/modules/tasks/schema.ts';
import { client, login, startHarness, type Client, type Harness, type Session } from './helpers.ts';

let h: Harness;
let c: Client;
let a: Session;
let b: Session;

beforeAll(async () => {
  h = await startHarness();
  c = client(h);
  a = await login(c, 'user-a');
  b = await login(c, 'user-b');
});
afterAll(() => h.close());

const create = (s: Session, body: Record<string, unknown>) => c.post('/tasks', body, s.access);

describe('TM-06/07 create', () => {
  test('body minimum menghasilkan 201 dengan default', async () => {
    const res = await create(a, { title: '  Membaca modul  ', priority: 'medium' });
    expect(res.status).toBe(201);
    const t = res.body.data.task;
    expect(Number.isInteger(t.id)).toBe(true);
    expect(res.headers.get('location')).toBe(`/api/v1/tasks/${t.id}`);
    expect(t).toMatchObject({
      title: 'Membaca modul',
      description: '',
      course_name: null,
      due_date: null,
      priority: 'medium',
      is_done: false,
      completed_at: null,
    });
    expect(t).not.toHaveProperty('user_id');
    expect(t.created_at).toBe('2026-11-29T12:00:00.000Z');
  });

  test('semua field dan ketiga prioritas', async () => {
    for (const p of ['high', 'medium', 'low']) {
      const res = await create(a, {
        title: 'Tugas Pemrograman Mobile',
        description: 'Baris 1\nBaris 2\tTab',
        course_name: ' Pemrograman Mobile ',
        due_date: '2026-11-30',
        priority: p,
      });
      expect(res.status).toBe(201);
      expect(res.body.data.task.priority).toBe(p);
      expect(res.body.data.task.course_name).toBe('Pemrograman Mobile');
      expect(res.body.data.task.due_date).toBe('2026-11-30');
    }
  });

  test('course_name kosong menjadi null; due_date null sah', async () => {
    const res = await create(a, { title: 'x', priority: 'low', course_name: '   ', due_date: null });
    expect(res.body.data.task.course_name).toBeNull();
    expect(res.body.data.task.due_date).toBeNull();
  });

  test('judul sama diperbolehkan (bukan idempotent)', async () => {
    const r1 = await create(a, { title: 'Sama', priority: 'low' });
    const r2 = await create(a, { title: 'Sama', priority: 'low' });
    expect(r1.body.data.task.id).not.toBe(r2.body.data.task.id);
  });
});

describe('TM-13 validasi', () => {
  const bad: [string, Record<string, unknown>, string?][] = [
    ['judul kosong', { title: '   ', priority: 'low' }, 'title'],
    ['judul hilang', { priority: 'low' }, 'title'],
    ['judul terlalu panjang', { title: 'a'.repeat(201), priority: 'low' }, 'title'],
    ['judul bernewline', { title: 'a\nb', priority: 'low' }, 'title'],
    ['judul bukan string', { title: 5, priority: 'low' }, 'title'],
    ['prioritas hilang', { title: 'x' }, 'priority'],
    ['prioritas salah', { title: 'x', priority: 'High' }, 'priority'],
    ['deskripsi terlalu panjang', { title: 'x', priority: 'low', description: 'a'.repeat(5001) }, 'description'],
    ['deskripsi control char', { title: 'x', priority: 'low', description: 'a\u0000b' }, 'description'],
    ['course terlalu panjang', { title: 'x', priority: 'low', course_name: 'a'.repeat(121) }, 'course_name'],
    ['course bernewline', { title: 'x', priority: 'low', course_name: 'a\nb' }, 'course_name'],
    ['due_date kosong', { title: 'x', priority: 'low', due_date: '' }, 'due_date'],
    ['due_date mustahil', { title: 'x', priority: 'low', due_date: '2026-02-29' }, 'due_date'],
    ['due_date format', { title: 'x', priority: 'low', due_date: '30-11-2026' }, 'due_date'],
    ['due_date tahun 1899', { title: 'x', priority: 'low', due_date: '1899-12-31' }, 'due_date'],
    ['due_date tahun 2101', { title: 'x', priority: 'low', due_date: '2101-01-01' }, 'due_date'],
    ['field user_id', { title: 'x', priority: 'low', user_id: 'z' }, 'user_id'],
    ['field is_done', { title: 'x', priority: 'low', is_done: true }, 'is_done'],
    ['field id', { title: 'x', priority: 'low', id: 1 }, 'id'],
    ['field dateLabel', { title: 'x', priority: 'low', dateLabel: 'x' }, 'dateLabel'],
    ['field completed_at', { title: 'x', priority: 'low', completed_at: null }, 'completed_at'],
  ];
  for (const [name, body, field] of bad) {
    test(name, async () => {
      const res = await create(a, body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details.some((d: { field: string }) => d.field === field)).toBe(true);
    });
  }

  test('body bukan objek / kosong', async () => {
    expect((await c.call('POST', '/tasks', { token: a.access, raw: '[]' })).status).toBe(400);
    expect((await c.call('POST', '/tasks', { token: a.access, raw: 'null' })).status).toBe(400);
    expect((await c.call('POST', '/tasks', { token: a.access, headers: { 'Content-Type': 'application/json' } })).status).toBe(400);
    expect((await c.call('POST', '/tasks', { token: a.access, raw: 'x', headers: { 'Content-Type': 'text/plain' } })).status).toBe(415);
  });

  test('batas panjang tepat diterima', async () => {
    const res = await create(a, {
      title: 'a'.repeat(200),
      description: 'b'.repeat(5000),
      course_name: 'c'.repeat(120),
      priority: 'low',
    });
    expect(res.status).toBe(201);
  });

  test('judul dihitung per code point', async () => {
    expect((await create(a, { title: '😀'.repeat(200), priority: 'low' })).status).toBe(201);
    expect((await create(a, { title: '😀'.repeat(201), priority: 'low' })).status).toBe(400);
  });

  test('query tidak valid pada list', async () => {
    for (const q of [
      '?status=done',
      '?limit=0',
      '?limit=101',
      '?limit=1.5',
      '?limit=1e1',
      '?limit=-1',
      '?foo=1',
      '?status=all&status=pending',
      '?cursor=%%%',
      '?cursor=' + 'a'.repeat(513),
      '?cursor=' + Buffer.from('{"v":1}').toString('base64url'),
      '?cursor=' + Buffer.from('not json').toString('base64url'),
    ]) {
      const res = await c.get(`/tasks${q}`, a.access);
      expect(res.status, q).toBe(400);
    }
    expect((await c.get('/dashboard?x=1', a.access)).status).toBe(400);
  });

  test('ID path tidak valid 400', async () => {
    for (const id of ['abc', '0', '-1', '1.5', '1e3', '9007199254740992', '01']) {
      expect((await c.get(`/tasks/${id}`, a.access)).status, id).toBe(400);
      expect((await c.patch(`/tasks/${id}/status`, { is_done: true }, a.access)).status, id).toBe(400);
    }
  });
});

describe('TM-14 tanggal', () => {
  test('kalender nyata', () => {
    expect(isValidCalendarDate('2028-02-29')).toBe(true);
    expect(isValidCalendarDate('2026-02-29')).toBe(false);
    expect(isValidCalendarDate('2100-02-29')).toBe(false);
    expect(isValidCalendarDate('2000-02-29')).toBe(true);
    expect(isValidCalendarDate('2026-04-31')).toBe(false);
    expect(isValidCalendarDate('2026-13-01')).toBe(false);
    expect(isValidCalendarDate('2026-00-10')).toBe(false);
    expect(isValidCalendarDate('1900-01-01')).toBe(true);
    expect(isValidCalendarDate('2100-12-31')).toBe(true);
  });

  test('2028-02-29 dan tanggal masa lalu disimpan apa adanya', async () => {
    const leap = await create(b, { title: 'kabisat', priority: 'low', due_date: '2028-02-29' });
    expect(leap.body.data.task.due_date).toBe('2028-02-29');
    const past = await create(b, { title: 'lampau', priority: 'low', due_date: '1999-01-01' });
    expect(past.status).toBe(201);
    expect((await create(b, { title: 'x', priority: 'low', due_date: '2026-02-29' })).status).toBe(400);
  });
});

describe('TM-08 status', () => {
  test('transisi dan idempotensi timestamp', async () => {
    const id = (await create(a, { title: 'status', priority: 'high' })).body.data.task.id;

    h.time.ms += 60_000;
    const done = await c.patch(`/tasks/${id}/status`, { is_done: true }, a.access);
    expect(done.status).toBe(200);
    const t1 = done.body.data.task;
    expect(t1.is_done).toBe(true);
    expect(t1.completed_at).toBe('2026-11-29T12:01:00.000Z');
    expect(t1.updated_at).toBe('2026-11-29T12:01:00.000Z');

    h.time.ms += 60_000;
    const again = await c.patch(`/tasks/${id}/status`, { is_done: true }, a.access);
    expect(again.body.data.task.completed_at).toBe(t1.completed_at);
    expect(again.body.data.task.updated_at).toBe(t1.updated_at);

    h.time.ms += 60_000;
    const undo = await c.patch(`/tasks/${id}/status`, { is_done: false }, a.access);
    expect(undo.body.data.task.is_done).toBe(false);
    expect(undo.body.data.task.completed_at).toBeNull();
    expect(undo.body.data.task.updated_at).toBe('2026-11-29T12:03:00.000Z');

    h.time.ms += 60_000;
    const noop = await c.patch(`/tasks/${id}/status`, { is_done: false }, a.access);
    expect(noop.body.data.task.updated_at).toBe(undo.body.data.task.updated_at);
    h.time.ms -= 240_000; // kembali ke waktu awal
  });

  test('body status harus boolean asli dan satu field', async () => {
    const id = (await create(a, { title: 's2', priority: 'low' })).body.data.task.id;
    for (const body of [{ is_done: 'true' }, { is_done: 1 }, { is_done: null }, {}, { is_done: true, x: 1 }]) {
      expect((await c.patch(`/tasks/${id}/status`, body, a.access)).status).toBe(400);
    }
    expect((await c.call('PATCH', `/tasks/${id}/status`, { token: a.access, headers: { 'Content-Type': 'application/json' } })).status).toBe(400);
  });
});

describe('TM-10 list dan filter', () => {
  test('pagination tanpa duplikasi, urutan id DESC, filter, empty', async () => {
    const u = await login(c, 'pager');
    const empty = await c.get('/tasks', u.access);
    expect(empty.status).toBe(200);
    expect(empty.body.data).toEqual({
      items: [],
      pagination: { limit: 20, has_more: false, next_cursor: null },
    });

    const ids: number[] = [];
    for (let i = 0; i < 7; i++) {
      ids.push((await create(u, { title: `T${i}`, priority: 'low' })).body.data.task.id);
    }
    // selesaikan ganjil
    for (const i of [1, 3, 5]) await c.patch(`/tasks/${ids[i]}/status`, { is_done: true }, u.access);

    const seen: number[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const res: any = await c.get(`/tasks?limit=3${cursor ? `&cursor=${cursor}` : ''}`, u.access);
      expect(res.status).toBe(200);
      seen.push(...res.body.data.items.map((t: { id: number }) => t.id));
      cursor = res.body.data.pagination.next_cursor;
      pages++;
      expect(res.body.data.pagination.has_more).toBe(cursor !== null);
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen).toEqual([...ids].reverse());

    const pending = await c.get('/tasks?status=pending', u.access);
    expect(pending.body.data.items.map((t: { id: number }) => t.id)).toEqual([ids[6], ids[4], ids[2], ids[0]]);
    const completed = await c.get('/tasks?status=completed', u.access);
    expect(completed.body.data.items.map((t: { id: number }) => t.id)).toEqual([ids[5], ids[3], ids[1]]);

    // cursor milik filter lain ditolak
    const page: any = await c.get('/tasks?limit=2&status=pending', u.access);
    const cur = page.body.data.pagination.next_cursor;
    expect((await c.get(`/tasks?limit=2&status=completed&cursor=${cur}`, u.access)).status).toBe(400);
    expect((await c.get(`/tasks?limit=2&cursor=${cur}`, u.access)).status).toBe(400);
    expect((await c.get(`/tasks?limit=2&status=pending&cursor=${cur}`, u.access)).status).toBe(200);
  });

  test('limit tepat sama dengan jumlah data: has_more false', async () => {
    const u = await login(c, 'exact');
    for (let i = 0; i < 3; i++) await create(u, { title: 'e', priority: 'low' });
    const res = await c.get('/tasks?limit=3', u.access);
    expect(res.body.data.pagination).toEqual({ limit: 3, has_more: false, next_cursor: null });
  });
});

describe('TM-12 isolasi pengguna', () => {
  test('user B tidak melihat atau mengubah tugas A', async () => {
    const t = (await create(a, { title: 'rahasia', priority: 'high' })).body.data.task;
    const list = await c.get('/tasks?limit=100', b.access);
    expect(list.body.data.items.some((x: { id: number }) => x.id === t.id)).toBe(false);

    const detail = await c.get(`/tasks/${t.id}`, b.access);
    expect(detail.status).toBe(404);
    expect(detail.body.error.code).toBe('TASK_NOT_FOUND');
    const patch = await c.patch(`/tasks/${t.id}/status`, { is_done: true }, b.access);
    expect(patch.status).toBe(404);
    // pesan sama dengan ID yang benar-benar tidak ada
    const missing = await c.get('/tasks/999999999', b.access);
    expect(missing.body.error).toEqual(detail.body.error);

    const still = await c.get(`/tasks/${t.id}`, a.access);
    expect(still.body.data.task.is_done).toBe(false);
  });

  test('dashboard hanya menghitung milik sendiri', async () => {
    const x = await login(c, 'dash-x');
    const y = await login(c, 'dash-y');
    await create(x, { title: 'x1', priority: 'low' });
    const res = await c.get('/dashboard', y.access);
    expect(res.body.data.summary).toEqual({ total: 0, pending: 0, completed: 0 });
  });
});

describe('TM-17 transaksi', () => {
  test('constraint DB menolak data tidak konsisten', () => {
    expect(() =>
      h.deps.db
        .query(
          "INSERT INTO tasks (user_id, title, priority, is_done, completed_at, created_at, updated_at) VALUES (?, 't', 'low', 1, NULL, 1, 1)",
        )
        .run(a.userId),
    ).toThrow();
    expect(() =>
      h.deps.db
        .query("INSERT INTO tasks (user_id, title, priority, created_at, updated_at) VALUES ('tidak-ada', 't', 'low', 1, 1)")
        .run(),
    ).toThrow();
  });
});
