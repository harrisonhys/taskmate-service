import authSql from './001_auth.sql' with { type: 'text' };
import tasksSql from './002_tasks.sql' with { type: 'text' };

export interface Migration {
  version: string;
  sql: string;
}

export const migrations: Migration[] = [
  { version: '001_auth', sql: authSql },
  { version: '002_tasks', sql: tasksSql },
];
