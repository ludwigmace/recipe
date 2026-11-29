import Database from "better-sqlite3";
import { chmod, mkdir } from "node:fs/promises";
import path from "node:path";

const source = path.resolve(
  process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "recipes.sqlite"),
);
const destination = process.argv[2]
  ? path.resolve(process.argv[2])
  : `${source}.${new Date().toISOString().replaceAll(":", "-")}.bak`;

await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
const db = new Database(source);
try {
  await db.backup(destination);
  await chmod(destination, 0o600);
  console.log(`Database backup written to ${destination}`);
} finally {
  db.close();
}
