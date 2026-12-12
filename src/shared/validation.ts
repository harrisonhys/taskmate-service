import type { Request, RequestHandler } from 'express';
import { z } from 'zod';
import { AppError, validationError, type FieldIssue } from './errors.ts';

export function toIssues(error: z.ZodError): FieldIssue[] {
  const issues: FieldIssue[] = [];
  for (const issue of error.issues) {
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) {
        issues.push({ field: [...issue.path, key].join('.'), message: 'Field tidak dikenal atau tidak boleh diisi.' });
      }
    } else {
      issues.push({ field: issue.path.join('.') || '(body)', message: issue.message });
    }
  }
  return issues;
}

export function parseWith<T extends z.ZodType>(schema: T, value: unknown, message: string): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw validationError(message, toIssues(result.error));
  return result.data;
}

/** Body endpoint harus application/json. */
export const requireJson: RequestHandler = (req, _res, next) => {
  if (!req.is('application/json')) {
    return next(new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type harus application/json.'));
  }
  next();
};

/** Query: tolak parameter tidak dikenal dan duplikat; kembalikan map string. */
export function readQuery(req: Request, allowed: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  const issues: FieldIssue[] = [];
  for (const [key, value] of Object.entries(req.query)) {
    if (!allowed.includes(key)) {
      issues.push({ field: key, message: 'Parameter query tidak dikenal.' });
    } else if (typeof value !== 'string') {
      issues.push({ field: key, message: 'Parameter tidak boleh diulang atau berbentuk objek.' });
    } else {
      out[key] = value;
    }
  }
  if (issues.length > 0) throw validationError('Parameter query tidak valid.', issues);
  return out;
}

export function methodNotAllowed(allow: string[]): RequestHandler {
  return (_req, _res, next) =>
    next(
      new AppError(405, 'METHOD_NOT_ALLOWED', 'Method tidak didukung untuk endpoint ini.', undefined, {
        Allow: allow.join(', '),
      }),
    );
}
