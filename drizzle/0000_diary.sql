CREATE TABLE plans (id TEXT PRIMARY KEY, title TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL, priority TEXT NOT NULL, criteria TEXT NOT NULL, estimate INTEGER NOT NULL, from_review TEXT REFERENCES reviews(plan_id), deleted INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE plan_history (revision INTEGER PRIMARY KEY AUTOINCREMENT, plan_id TEXT NOT NULL REFERENCES plans(id), title TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL, priority TEXT NOT NULL, criteria TEXT NOT NULL, estimate INTEGER NOT NULL, changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE TABLE tasks (id TEXT PRIMARY KEY, plan_id TEXT NOT NULL REFERENCES plans(id), title TEXT NOT NULL, due TEXT NOT NULL, priority TEXT NOT NULL, tag TEXT NOT NULL, estimate INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE completions (task_id TEXT PRIMARY KEY REFERENCES tasks(id), completed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE TABLE runs (id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id), started TEXT NOT NULL, ended TEXT NOT NULL, minutes INTEGER NOT NULL, blocker TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE reviews (plan_id TEXT PRIMARY KEY REFERENCES plans(id), improvement TEXT NOT NULL);
