import type { Database } from 'bun:sqlite';
import type { StatusFilter } from './schema.ts';

export interface TaskRow {
  id: number;
  title: string;
  description: string;
  course_name: string | null;
  due_date: string | null;
  priority: 'high' | 'medium' | 'low';
  is_done: number;
  completed_at: number | null;
  created_at: number;
  updated_at: number;
}

const COLUMNS =
  'id, title, description, course_name, due_date, priority, is_done, completed_at, created_at, updated_at';

// Template query statis; tidak ada nama kolom/urutan dari input.
const LIST_SQL = {
  all: `SELECT ${COLUMNS} FROM tasks WHERE user_id = ? ORDER BY id DESC LIMIT ?`,
  pending: `SELECT ${COLUMNS} FROM tasks WHERE user_id = ? AND is_done = 0 ORDER BY id DESC LIMIT ?`,
  completed: `SELECT ${COLUMNS} FROM tasks WHERE user_id = ? AND is_done = 1 ORDER BY id DESC LIMIT ?`,
} as const;

const LIST_AFTER_SQL = {
  all: `SELECT ${COLUMNS} FROM tasks WHERE user_id = ? AND id < ? ORDER BY id DESC LIMIT ?`,
  pending: `SELECT ${COLUMNS} FROM tasks WHERE user_id = ? AND is_done = 0 AND id < ? ORDER BY id DESC LIMIT ?`,
  completed: `SELECT ${COLUMNS} FROM tasks WHERE user_id = ? AND is_done = 1 AND id < ? ORDER BY id DESC LIMIT ?`,
} as const;

export const taskRepository = {
  insert(
    db: Database,
    t: {
      userId: string;
      title: string;
      description: string;
      courseName: string | null;
      dueDate: string | null;
      priority: string;
      now: number;
    },
  ): number {
    const r = db
      .query(
        `INSERT INTO tasks (user_id, title, description, course_name, due_date, priority, is_done, completed_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)`,
      )
      .run(t.userId, t.title, t.description, t.courseName, t.dueDate, t.priority, t.now, t.now);
    return Number(r.lastInsertRowid);
  },

  findOwned(db: Database, userId: string, id: number): TaskRow | null {
    return db
      .query(`SELECT ${COLUMNS} FROM tasks WHERE id = ? AND user_id = ?`)
      .get(id, userId) as TaskRow | null;
  },

  list(db: Database, userId: string, status: StatusFilter, afterId: number | null, limit: number): TaskRow[] {
    if (afterId === null) return db.query(LIST_SQL[status]).all(userId, limit) as TaskRow[];
    return db.query(LIST_AFTER_SQL[status]).all(userId, afterId, limit) as TaskRow[];
  },

  setDone(db: Database, userId: string, id: number, done: boolean, now: number): void {
    db.query(
      `UPDATE tasks SET is_done = ?, completed_at = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
    ).run(done ? 1 : 0, done ? now : null, now, id, userId);
  },

  counts(db: Database, userId: string): { total: number; completed: number } {
    return db
      .query(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(CASE WHEN is_done = 1 THEN 1 ELSE 0 END), 0) AS completed
         FROM tasks WHERE user_id = ?`,
      )
      .get(userId) as { total: number; completed: number };
  },
};
