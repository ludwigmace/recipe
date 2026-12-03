const migrations = [
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL COLLATE NOCASE UNIQUE,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX sessions_expiry_idx ON sessions(expires_at);

  CREATE TABLE recipes (
    id TEXT PRIMARY KEY,
    created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
    ingredients TEXT NOT NULL,
    method TEXT NOT NULL,
    source_url TEXT,
    badges TEXT NOT NULL DEFAULT '[]',
    preparation_steps TEXT,
    archived_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX recipes_source_url_unique_idx
    ON recipes(source_url) WHERE source_url IS NOT NULL;
  CREATE INDEX recipes_title_active_idx
    ON recipes(lower(title)) WHERE archived_at IS NULL;

  CREATE TABLE app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE login_attempts (
    username TEXT PRIMARY KEY COLLATE NOCASE,
    failed_attempts INTEGER NOT NULL,
    window_started_at INTEGER NOT NULL,
    locked_until INTEGER
  );

  INSERT INTO app_settings(key, value) VALUES ('available_badges', '[]');
  `,
  `
  ALTER TABLE recipes ADD COLUMN ingredient_details TEXT;
  `,
];

export function initializeDatabase(db) {
  db.pragma("foreign_keys = ON");
  db.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)",
  );
  const appliedVersions = new Set(
    db.prepare("SELECT version FROM schema_migrations").all().map(({ version }) => version),
  );
  const apply = db.transaction(() => {
    migrations.forEach((migration, index) => {
      const version = index + 1;
      if (appliedVersions.has(version)) return;
      db.exec(migration);
      db.prepare(
        "INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)",
      ).run(version, new Date().toISOString());
    });
  });
  apply();
}
