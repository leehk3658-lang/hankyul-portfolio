CREATE TABLE keys (id TEXT PRIMARY KEY, account TEXT NOT NULL, pub TEXT NOT NULL, counter INTEGER NOT NULL, label TEXT NOT NULL, created TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX keys_account ON keys(account);
--> statement-breakpoint
CREATE TABLE flows (id TEXT PRIMARY KEY, kind TEXT NOT NULL, account TEXT, challenge TEXT NOT NULL, expires INTEGER NOT NULL, session TEXT);
--> statement-breakpoint
CREATE TABLE sessions (id TEXT PRIMARY KEY, account TEXT NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE notes (account TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(account,title));
