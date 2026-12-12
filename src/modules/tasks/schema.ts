import { z } from 'zod';

const MAX_ID = Number.MAX_SAFE_INTEGER;
const cpLength = (s: string) => [...s].length;
const hasControl = (s: string) => /\p{Cc}/u.test(s);
const hasControlExceptWhitespace = (s: string) => /[^\P{Cc}\n\r\t]/u.test(s);

export function isValidCalendarDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!;
  return day <= days;
}

const title = z
  .string({ error: 'Judul wajib diisi dan berupa teks.' })
  .transform((s) => s.trim())
  .refine((s) => cpLength(s) >= 1, 'Judul wajib diisi.')
  .refine((s) => cpLength(s) <= 200, 'Judul maksimum 200 karakter.')
  .refine((s) => !hasControl(s), 'Judul harus satu baris tanpa karakter kontrol.');

const description = z
  .string({ error: 'Deskripsi harus berupa teks.' })
  .transform((s) => s.trim())
  .refine((s) => cpLength(s) <= 5000, 'Deskripsi maksimum 5.000 karakter.')
  .refine((s) => !hasControlExceptWhitespace(s), 'Deskripsi memuat karakter kontrol yang tidak diizinkan.')
  .nullish()
  .transform((s) => s ?? '');

const courseName = z
  .string({ error: 'Mata kuliah harus berupa teks.' })
  .transform((s) => s.trim())
  .refine((s) => cpLength(s) <= 120, 'Mata kuliah maksimum 120 karakter.')
  .refine((s) => !hasControl(s), 'Mata kuliah harus satu baris tanpa karakter kontrol.')
  .nullish()
  .transform((s) => (s === undefined || s === null || s === '' ? null : s));

const dueDate = z
  .string({ error: 'Deadline harus berupa teks YYYY-MM-DD atau null.' })
  .refine(isValidCalendarDate, 'Deadline harus tanggal kalender valid YYYY-MM-DD (tahun 1900–2100).')
  .nullish()
  .transform((s) => s ?? null);

const priority = z.enum(['high', 'medium', 'low'], {
  error: 'Prioritas harus salah satu dari high, medium, low.',
});

export const createTaskSchema = z.strictObject({
  title,
  description,
  course_name: courseName,
  due_date: dueDate,
  priority,
});

export const setStatusSchema = z.strictObject({
  is_done: z.boolean({ error: 'is_done harus boolean true atau false.' }),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const STATUS_FILTERS = ['all', 'pending', 'completed'] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];

/** Parse ID path: integer positif aman JavaScript, tanpa float/eksponen/negatif. */
export function parseTaskId(raw: string): number | null {
  if (!/^[1-9]\d{0,15}$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 1 && n <= MAX_ID ? n : null;
}

const cursorPayload = z.strictObject({
  v: z.literal(1),
  last_id: z.number().int().min(1).max(MAX_ID),
  status: z.enum(STATUS_FILTERS),
});

export function encodeCursor(lastId: number, status: StatusFilter): string {
  return Buffer.from(JSON.stringify({ v: 1, last_id: lastId, status })).toString('base64url');
}

/** Mengembalikan null bila cursor rusak. */
export function decodeCursor(raw: string): { lastId: number; status: StatusFilter } | null {
  if (raw.length === 0 || Buffer.byteLength(raw, 'utf8') > 512 || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  try {
    const parsed = cursorPayload.safeParse(JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')));
    return parsed.success ? { lastId: parsed.data.last_id, status: parsed.data.status } : null;
  } catch {
    return null;
  }
}
