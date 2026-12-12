import { OAuth2Client } from 'google-auth-library';
import { AppError } from '../../shared/errors.ts';

export interface GoogleClaims {
  sub: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  pictureUrl: string | null;
}

export interface GoogleVerifier {
  /** Melempar AppError GOOGLE_TOKEN_INVALID atau AUTH_PROVIDER_UNAVAILABLE. */
  verify(idToken: string): Promise<GoogleClaims>;
}

const invalid = () => new AppError(401, 'GOOGLE_TOKEN_INVALID', 'Token Google tidak valid.');
const unavailable = () =>
  new AppError(503, 'AUTH_PROVIDER_UNAVAILABLE', 'Verifikasi Google sedang tidak tersedia. Coba lagi.');

const NETWORK_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ETIMEDOUT',
  'ECONNABORTED',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
]);

/** Gagal mengambil public key (jaringan/provider) berbeda dari token palsu. */
export function isProviderFailure(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const e = err as Error & { code?: unknown; status?: unknown; response?: { status?: number }; cause?: unknown };
  if (typeof e.code === 'string' && NETWORK_CODES.has(e.code)) return true;
  if (typeof e.status === 'number' || typeof e.response?.status === 'number') return true;
  if (/Failed to retrieve verification certificates|fetch failed|network|socket|timeout|getaddrinfo/i.test(e.message)) {
    return true;
  }
  return e.cause !== undefined && isProviderFailure(e.cause);
}

/** Verifier produksi: signature, issuer, audience, dan expiry diperiksa google-auth-library. */
export class GoogleAuthLibraryVerifier implements GoogleVerifier {
  private readonly client = new OAuth2Client();

  constructor(private readonly audience: string | string[]) {}

  async verify(idToken: string): Promise<GoogleClaims> {
    try {
      const ticket = await this.client.verifyIdToken({ idToken, audience: this.audience });
      const p = ticket.getPayload();
      if (!p || typeof p.sub !== 'string' || p.sub.trim() === '') throw invalid();
      return {
        sub: p.sub,
        email: p.email ?? null,
        emailVerified: p.email_verified === true,
        name: p.name ?? null,
        pictureUrl: p.picture ?? null,
      };
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw isProviderFailure(err) ? unavailable() : invalid();
    }
  }
}
