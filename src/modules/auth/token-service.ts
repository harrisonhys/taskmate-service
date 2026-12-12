import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify, errors } from 'jose';
import { accessTokenExpired, unauthenticated } from '../../shared/errors.ts';

export interface AccessClaims {
  userId: string;
  sessionId: string;
}

export class TokenService {
  private readonly key: Uint8Array;

  constructor(
    secret: string,
    private readonly issuer: string,
    private readonly audience: string,
    readonly accessTtlSeconds: number,
  ) {
    this.key = new TextEncoder().encode(secret);
  }

  async signAccess(claims: AccessClaims, nowMs: number): Promise<string> {
    const iat = Math.floor(nowMs / 1000);
    return new SignJWT({ sid: claims.sessionId })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(claims.userId)
      .setJti(randomUUID())
      .setIssuer(this.issuer)
      .setAudience(this.audience)
      .setIssuedAt(iat)
      .setExpirationTime(iat + this.accessTtlSeconds)
      .sign(this.key);
  }

  /** Melempar ACCESS_TOKEN_EXPIRED hanya bila signature/issuer/audience valid. */
  async verifyAccess(token: string, nowMs: number): Promise<AccessClaims> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: ['HS256'],
        issuer: this.issuer,
        audience: this.audience,
        currentDate: new Date(nowMs),
        requiredClaims: ['sub', 'sid', 'jti', 'iat', 'exp'],
      });
      const sid = payload['sid'];
      if (typeof payload.sub !== 'string' || typeof sid !== 'string') throw unauthenticated();
      return { userId: payload.sub, sessionId: sid };
    } catch (err) {
      if (err instanceof errors.JWTExpired) throw accessTokenExpired();
      throw unauthenticated();
    }
  }
}

/** 32 byte acak, base64url. */
export const newRefreshToken = (): string => randomBytes(32).toString('base64url');

export const hashRefreshToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');
