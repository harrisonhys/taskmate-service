import type { Response } from 'express';

export const isoFromEpoch = (seconds: number): string => new Date(seconds * 1000).toISOString();

export const isoFromEpochOrNull = (seconds: number | null): string | null =>
  seconds === null ? null : isoFromEpoch(seconds);

export function sendData(res: Response, status: number, data: unknown): void {
  res.status(status).json({ data, request_id: res.req.requestId });
}

export function sendNoContent(res: Response): void {
  res.status(204).end();
}
