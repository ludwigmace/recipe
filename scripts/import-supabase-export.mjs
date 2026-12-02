import Database from "better-sqlite3";
import { chmodSync, mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { initializeDatabase } from "../src/lib/schema.mjs";
import { importSupabaseExport } from "../src/lib/supabase-import.mjs";

const inputPath = process.argv[2];
if (!inputPath) {
  console.error("Usage: node scripts/import-supabase-export.mjs <export.json>");
  process.exit(2);
}

const dump = JSON.parse(await readFile(path.resolve(inputPath), "utf8"));
const filename = path.resolve(
  process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "recipes.sqlite"),
);
mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
const db = new Database(filename);
chmodSync(filename, 0o600);
db.pragma("journal_mode = WAL");
db.pragma("busy_timeout = 5000");

try {
  initializeDatabase(db);
  const report = importSupabaseExport(db, dump);
  console.log(
    `Imported ${report.importedUsers} users and ${report.importedRecipes} recipes into ${filename}.`,
  );
  console.log("Imported user passwords are disabled; set each with the admin reset command.");
  if (report.duplicateSources.length) {
    console.warn(
      `${report.duplicateSources.length} duplicate source URLs were kept as separate recipes with the duplicate source link cleared:`,
    );
    for (const duplicate of report.duplicateSources) {
      console.warn(`- ${duplicate.title}: ${duplicate.sourceUrl}`);
    }
  }
} finally {
  db.close();
}
