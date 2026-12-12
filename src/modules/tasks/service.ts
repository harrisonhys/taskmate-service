import type { AppDeps } from '../../deps.ts';
import { nowSeconds } from '../../deps.ts';
import { taskNotFound, validationError } from '../../shared/errors.ts';
import { toTaskDto, type TaskDto } from './mapper.ts';
import { taskRepository as repo } from './repository.ts';
import { decodeCursor, encodeCursor, type CreateTaskInput, type StatusFilter } from './schema.ts';

export class TaskService {
  constructor(private readonly deps: AppDeps) {}

  create(userId: string, input: CreateTaskInput): TaskDto {
    const { db, logger } = this.deps;
    const now = nowSeconds(this.deps);
    const task = db
      .transaction(() => {
        const id = repo.insert(db, {
          userId,
          title: input.title,
          description: input.description,
          courseName: input.course_name,
          dueDate: input.due_date,
          priority: input.priority,
          now,
        });
        return repo.findOwned(db, userId, id)!;
      })
      .immediate();
    logger.info({ event: 'task_created', user_id: userId, task_id: task.id });
    return toTaskDto(task);
  }

  get(userId: string, id: number): TaskDto {
    const row = repo.findOwned(this.deps.db, userId, id);
    if (!row) throw taskNotFound();
    return toTaskDto(row);
  }

  list(userId: string, status: StatusFilter, limit: number, cursor: string | null) {
    let afterId: number | null = null;
    if (cursor !== null) {
      const decoded = decodeCursor(cursor);
      if (!decoded || decoded.status !== status) {
        throw validationError('Parameter query tidak valid.', [
          { field: 'cursor', message: 'Cursor tidak valid atau tidak cocok dengan filter.' },
        ]);
      }
      afterId = decoded.lastId;
    }
    const rows = repo.list(this.deps.db, userId, status, afterId, limit + 1);
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    return {
      items: page.map(toTaskDto),
      pagination: {
        limit,
        has_more: hasMore,
        next_cursor: hasMore && last ? encodeCursor(last.id, status) : null,
      },
    };
  }

  setStatus(userId: string, id: number, done: boolean): TaskDto {
    const { db, logger } = this.deps;
    const now = nowSeconds(this.deps);
    const result = db
      .transaction(() => {
        const current = repo.findOwned(db, userId, id);
        if (!current) return null;
        const changed = (current.is_done === 1) !== done;
        if (changed) repo.setDone(db, userId, id, done, now);
        return { task: repo.findOwned(db, userId, id)!, changed };
      })
      .immediate();
    if (!result) throw taskNotFound();
    if (result.changed) logger.info({ event: 'task_status_changed', user_id: userId, task_id: id });
    return toTaskDto(result.task);
  }
}
