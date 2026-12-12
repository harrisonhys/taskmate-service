import { z } from 'zod';

const hasControlChars = (s: string) => /\p{Cc}/u.test(s);

export const googleLoginSchema = z.strictObject({
  id_token: z
    .string({ error: 'id_token wajib berupa string.' })
    .min(1, 'id_token wajib diisi.')
    .refine((s) => Buffer.byteLength(s, 'utf8') <= 16 * 1024, 'id_token maksimum 16 KiB.'),
  device_name: z
    .string({ error: 'device_name harus berupa string.' })
    .max(100, 'device_name maksimum 100 karakter.')
    .refine((s) => !hasControlChars(s), 'device_name tidak boleh memuat karakter kontrol.')
    .nullish(),
});

const refreshToken = z
  .string({ error: 'refresh_token wajib berupa string.' })
  .min(1, 'refresh_token wajib diisi.')
  .refine((s) => Buffer.byteLength(s, 'utf8') <= 512, 'refresh_token maksimum 512 byte.')
  .regex(/^[A-Za-z0-9_-]+$/, 'refresh_token harus berupa string URL-safe.');

export const refreshSchema = z.strictObject({ refresh_token: refreshToken });
export const logoutSchema = refreshSchema;
