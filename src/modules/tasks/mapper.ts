import { isoFromEpoch, isoFromEpochOrNull } from '../../shared/serialize.ts';
import type { TaskRow } from './repository.ts';

export interface TaskDto {
  id: number;
  title: string;
  description: string;
  course_name: string | null;
  due_date: string | null;
  priority: 'high' | 'medium' | 'low';
  is_done: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export const toTaskDto = (r: TaskRow): TaskDto => ({
  id: r.id,
  title: r.title,
  description: r.description,
  course_name: r.course_name,
  due_date: r.due_date,
  priority: r.priority,
  is_done: r.is_done === 1,
  completed_at: isoFromEpochOrNull(r.completed_at),
  created_at: isoFromEpoch(r.created_at),
  updated_at: isoFromEpoch(r.updated_at),
});
