export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'GOOGLE_TOKEN_INVALID'
  | 'ACCESS_TOKEN_EXPIRED'
  | 'UNAUTHENTICATED'
  | 'REFRESH_TOKEN_INVALID'
  | 'ACCOUNT_DISABLED'
  | 'TASK_NOT_FOUND'
  | 'NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'RATE_LIMITED'
  | 'AUTH_PROVIDER_UNAVAILABLE'
  | 'SERVICE_UNAVAILABLE'
  | 'INTERNAL_ERROR';

export interface FieldIssue {
  field: string;
  message: string;
}

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: FieldIssue[],
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

export const validationError = (message: string, details?: FieldIssue[]) =>
  new AppError(400, 'VALIDATION_ERROR', message, details);

export const unauthenticated = () =>
  new AppError(401, 'UNAUTHENTICATED', 'Sesi tidak valid. Silakan login kembali.');

export const accessTokenExpired = () =>
  new AppError(401, 'ACCESS_TOKEN_EXPIRED', 'Access token sudah kedaluwarsa.');

export const refreshTokenInvalid = () =>
  new AppError(401, 'REFRESH_TOKEN_INVALID', 'Refresh token tidak valid. Silakan login kembali.');

export const accountDisabled = () =>
  new AppError(403, 'ACCOUNT_DISABLED', 'Akun dinonaktifkan.');

export const taskNotFound = () => new AppError(404, 'TASK_NOT_FOUND', 'Tugas tidak ditemukan.');

export const serviceUnavailable = () =>
  new AppError(503, 'SERVICE_UNAVAILABLE', 'Layanan belum siap. Coba lagi sebentar.');
