import { Router } from 'express';
import { sendData } from '../../shared/serialize.ts';
import { methodNotAllowed, readQuery } from '../../shared/validation.ts';
import type { DashboardService } from './service.ts';

export function createDashboardRouter(service: DashboardService): Router {
  const r = Router();
  r.route('/dashboard')
    .get((req, res, next) => {
      try {
        readQuery(req, []);
        sendData(res, 200, service.get(req.auth!.userId));
      } catch (err) {
        next(err);
      }
    })
    .all(methodNotAllowed(['GET']));
  return r;
}
