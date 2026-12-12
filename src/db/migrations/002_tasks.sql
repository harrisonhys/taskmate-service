CREATE TABLE tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT
    CHECK (id BETWEEN 1 AND 9007199254740991),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 5000),
  course_name TEXT CHECK (
    course_name IS NULL OR length(trim(course_name)) BETWEEN 1 AND 120
  ),
  due_date TEXT CHECK (
    due_date IS NULL OR
    (length(due_date) = 10 AND
      due_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
  ),
  priority TEXT NOT NULL CHECK (priority IN ('high', 'medium', 'low')),
  is_done INTEGER NOT NULL DEFAULT 0 CHECK (is_done IN (0, 1)),
  completed_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK ((is_done = 0 AND completed_at IS NULL) OR
         (is_done = 1 AND completed_at IS NOT NULL))
);
CREATE INDEX idx_tasks_user_id ON tasks(user_id, id DESC);
CREATE INDEX idx_tasks_user_status_id ON tasks(user_id, is_done, id DESC);
