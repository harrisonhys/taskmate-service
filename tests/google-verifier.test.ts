import { describe, expect, test } from 'bun:test';
import { GoogleAuthLibraryVerifier, isProviderFailure } from '../src/modules/auth/google-verifier.ts';

const stub = (impl: () => Promise<unknown>) => {
  const v = new GoogleAuthLibraryVerifier('aud');
  (v as unknown as { client: unknown }).client = { verifyIdToken: impl };
  return v;
};

describe('GoogleAuthLibraryVerifier', () => {
  test('klaim terverifikasi dipetakan; email_verified default false', async () => {
    const v = stub(async () => ({
      getPayload: () => ({ sub: 'abc', email: 'a@b.c', name: 'A', picture: 'https://x/y.png' }),
    }));
    expect(await v.verify('t')).toEqual({
      sub: 'abc',
      email: 'a@b.c',
      emailVerified: false,
      name: 'A',
      pictureUrl: 'https://x/y.png',
    });
  });

  test('sub kosong atau payload hilang ditolak sebagai token tidak valid', async () => {
    for (const payload of [undefined, { sub: '' }, { sub: '  ' }, {}]) {
      const v = stub(async () => ({ getPayload: () => payload }));
      await expect(v.verify('t')).rejects.toMatchObject({ status: 401, code: 'GOOGLE_TOKEN_INVALID' });
    }
  });

  test('signature/audience/expiry salah = 401', async () => {
    for (const msg of ['Invalid token signature', 'Wrong recipient, payload audience != requiredAudience', 'Token used too late', 'No pem found for envelope']) {
      const v = stub(async () => {
        throw new Error(msg);
      });
      await expect(v.verify('t')).rejects.toMatchObject({ status: 401 });
    }
  });

  test('gangguan jaringan/provider = 503, bukan token palsu', async () => {
    const net = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
    const http5xx = Object.assign(new Error('boom'), { response: { status: 502 } });
    const wrapped = new Error('Failed to retrieve verification certificates: x');
    for (const err of [net, http5xx, wrapped, new Error('outer', { cause: net })]) {
      const v = stub(async () => {
        throw err;
      });
      await expect(v.verify('t')).rejects.toMatchObject({ status: 503, code: 'AUTH_PROVIDER_UNAVAILABLE' });
    }
    expect(isProviderFailure(new Error('Invalid token signature'))).toBe(false);
  });
});
