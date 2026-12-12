import express, { Router, type RequestHandler } from 'express';
import { validationError } from '../../shared/errors.ts';
import { sendData } from '../../shared/serialize.ts';
import { methodNotAllowed, parseWith, readQuery, requireJson } from '../../shared/validation.ts';
import type { TaskService } from './service.ts';
import { STATUS_FILTERS, createTaskSchema, parseTaskId, setStatusSchema, type StatusFilter } from './schema.ts';

const wrap =
  (fn: (req: express.Request, res: express.Response) => void): RequestHandler =>
  (req, res, next) => {
    try {
      fn(req, res);
    } catch (err) {
      next(err);
    }
  };

function idParam(raw: string | string[] | undefined): number {
  const id = typeof raw === 'string' ? parseTaskId(raw) : null;
  if (id === null) {
    throw validationError('ID tugas tidak valid.', [
      { field: 'id', message: 'ID harus integer positif.' },
    ]);
  }
  return id;
}

export function createTaskRouter(service: TaskService): Router {
  const r = Router();
  const jsonBody = [requireJson, express.json({ limit: '32kb' })];

  r.route('/tasks')
    .get(
      wrap((req, res) => {
        const q = readQuery(req, ['status', 'limit', 'cursor']);
        const issues = [];
        const status = (q['status'] ?? 'all') as StatusFilter;
        if (!STATUS_FILTERS.includes(status)) {
          issues.push({ field: 'status', message: 'Status harus all, pending, atau completed.' });
        }
        let limit = 20;
        if (q['limit'] !== undefined) {
          if (!/^\d{1,3}$/.test(q['limit']) || Number(q['limit']) < 1 || Number(q['limit']) > 100) {
            issues.push({ field: 'limit', message: 'Limit harus integer 1–100.' });
          } else {
            limit = Number(q['limit']);
          }
        }
        if (issues.length > 0) throw validationError('Parameter query tidak valid.', issues);
        sendData(res, 200, service.list(req.auth!.userId, status, limit, q['cursor'] ?? null));
      }),
    )
    .post(
      ...jsonBody,
      wrap((req, res) => {
        const input = parseWith(createTaskSchema, req.body, 'Periksa kembali data tugas.');
        const task = service.create(req.auth!.userId, input);
        res.setHeader('Location', `/api/v1/tasks/${task.id}`);
        sendData(res, 201, { task });
      }),
    )
    .all(methodNotAllowed(['GET', 'POST']));

  r.route('/tasks/:id/status')
    .patch(
      ...jsonBody,
      wrap((req, res) => {
        const id = idParam(req.params['id']);
        const input = parseWith(setStatusSchema, req.body, 'Periksa kembali data status.');
        sendData(res, 200, { task: service.setStatus(req.auth!.userId, id, input.is_done) });
      }),
    )
    .all(methodNotAllowed(['PATCH']));

  r.route('/tasks/:id')
    .get(
      wrap((req, res) => {
        sendData(res, 200, { task: service.get(req.auth!.userId, idParam(req.params['id'])) });
      }),
    )
    .all(methodNotAllowed(['GET']));

  return r;
}
