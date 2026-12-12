import pino, { type Logger } from 'pino';

/** Logger JSON tanpa transport worker. Field sensitif diredaksi. */
export function createLogger(level: string): Logger {
  return pino({
    level,
    base: undefined,
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: [
        'req.headers.authorization',
        'headers.authorization',
        'authorization',
        'id_token',
        'refresh_token',
        'access_token',
        'token',
        'body',
        'email',
        'name',
        'picture_url',
        'title',
        'description',
        'cursor',
      ],
      censor: '[REDACTED]',
    },
  });
}
