import type { AppDeps } from '../../deps.ts';
import { toTaskDto } from '../tasks/mapper.ts';
import { taskRepository } from '../tasks/repository.ts';

export const RECENT_LIMIT = 5;

export class DashboardService {
  constructor(private readonly deps: AppDeps) {}

  get(userId: string) {
    const { db } = this.deps;
    // Satu read transaction: ringkasan dan daftar dari snapshot yang sama.
    const snapshot = db.transaction(() => ({
      counts: taskRepository.counts(db, userId),
      recent: taskRepository.list(db, userId, 'all', null, RECENT_LIMIT),
    }))();
    const { total, completed } = snapshot.counts;
    return {
      summary: { total, pending: total - completed, completed },
      recent_tasks: snapshot.recent.map(toTaskDto),
      recent_limit: RECENT_LIMIT,
    };
  }
}
