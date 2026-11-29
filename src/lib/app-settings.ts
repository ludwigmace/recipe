import type Database from "better-sqlite3";

export function getAvailableBadges(db: Database.Database): string[] {
  const row = db.prepare(
    "SELECT value FROM app_settings WHERE key = 'available_badges'",
  ).get() as { value: string } | undefined;
  return row ? JSON.parse(row.value) as string[] : [];
}

export function setAvailableBadges(db: Database.Database, badges: string[]): void {
  db.prepare(
    `INSERT INTO app_settings(key, value) VALUES ('available_badges', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(JSON.stringify(badges));
}
