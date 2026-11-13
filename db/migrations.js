const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

export const SCHEMA_V1 = `
  CREATE TABLE users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    email         TEXT NOT NULL UNIQUE,
    display_name  TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL CHECK (role IN ('user','admin')),
    disabled      INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT NOT NULL DEFAULT (${NOW}),
    updated_at    TEXT NOT NULL DEFAULT (${NOW})
  );

  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    csrf_token TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (${NOW}),
    expires_at TEXT NOT NULL
  );
  CREATE INDEX idx_sessions_user ON sessions(user_id);

  CREATE TABLE settings (
    key        TEXT PRIMARY KEY,
    value      TEXT NOT NULL,
    updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    updated_at TEXT NOT NULL DEFAULT (${NOW})
  );

  CREATE TABLE invites (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT NOT NULL UNIQUE,
    role       TEXT NOT NULL CHECK (role IN ('user','admin')),
    label      TEXT,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (${NOW}),
    expires_at TEXT NOT NULL,
    used_at    TEXT,
    used_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
    revoked_at TEXT,
    token_enc  TEXT
  );

  CREATE TABLE reset_tokens (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (${NOW}),
    expires_at TEXT NOT NULL,
    used_at    TEXT
  );
  CREATE INDEX idx_reset_tokens_user ON reset_tokens(user_id);

  CREATE TABLE rate_limit_windows (
    key        TEXT PRIMARY KEY,
    count      INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX idx_rate_limit_expires ON rate_limit_windows(expires_at);

  CREATE TABLE activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    area TEXT NOT NULL,
    kind TEXT NOT NULL,
    actor_type TEXT NOT NULL CHECK (actor_type IN ('user', 'visitor', 'system')),
    actor_id INTEGER,
    actor_name TEXT,
    subject_user_id INTEGER,
    subject_name TEXT,
    details TEXT,
    ip TEXT,
    user_agent TEXT
  );
  CREATE INDEX idx_activity_actor ON activity (actor_id, id);
  CREATE INDEX idx_activity_subject ON activity (subject_user_id, id);
  CREATE INDEX idx_activity_area ON activity (area, id);
  CREATE INDEX idx_activity_at ON activity (at);
`;

export const MIGRATIONS = [
  {
    version: 1,
    up: (db) => db.exec(SCHEMA_V1),
  },
];

export function migrate(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version    INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (${NOW})
  )`);
  const from = db.prepare('SELECT COALESCE(MAX(version), 0) AS v FROM schema_migrations').get().v;
  const latest = MIGRATIONS.at(-1).version;
  if (from > latest) {
    throw new Error(
      `Database schema version ${from} is newer than this app supports (${latest}). Use a database made by this app.`,
    );
  }
  let to = from;
  for (const m of MIGRATIONS) {
    if (m.version <= from) continue;
    db.transaction(() => {
      m.up(db);
      db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(m.version);
    })();
    to = m.version;
  }
  return { from, to };
}
