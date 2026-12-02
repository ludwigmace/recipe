import Database from "better-sqlite3";
import { chmodSync, mkdirSync } from "node:fs";
import path from "node:path";
import { initializeDatabase } from "./schema.mjs";

export { initializeDatabase } from "./schema.mjs";

const globalForDatabase = globalThis as typeof globalThis & {
  recipeDatabase?: Database.Database;
};

export function getDatabase(): Database.Database {
  if (globalForDatabase.recipeDatabase) return globalForDatabase.recipeDatabase;

  const filename = process.env.DATABASE_PATH
    ? path.resolve(/* turbopackIgnore: true */ process.env.DATABASE_PATH)
    : path.join(process.cwd(), "data", "recipes.sqlite");
  mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
  const db = new Database(filename);
  chmodSync(filename, 0o600);
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 5000");
  initializeDatabase(db);
  globalForDatabase.recipeDatabase = db;
  return db;
}
