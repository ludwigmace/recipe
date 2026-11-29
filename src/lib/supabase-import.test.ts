import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import { initializeDatabase } from "./database";
import { importSupabaseExport } from "./supabase-import.mjs";

describe("Supabase export importer", () => {
  let db: Database.Database;

  afterEach(() => db?.close());

  it("imports users and recipes into one library and makes legacy passwords require reset", () => {
    db = new Database(":memory:");
    initializeDatabase(db);
    const report = importSupabaseExport(db, {
      users: [
        { id: "user-1", username: "Mason", email: "mason@example.com" },
        { id: "user-2", username: "Mason", email: "mason2@example.com" },
      ],
      recipes: [{
        id: "recipe-1",
        createdBy: "user-1",
        title: "Pie",
        ingredients: ["potato"],
        method: ["Bake"],
        sourceUrl: "https://example.com/pie",
        badges: ["dessert"],
        preparationSteps: [{ title: "Bake", ingredients: ["potato"], method: ["Bake"] }],
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-02T00:00:00.000Z",
      }],
      availableBadges: ["dessert"],
    });

    expect(report).toEqual({
      importedUsers: 2,
      importedRecipes: 1,
      duplicateSources: [],
    });
    expect(db.prepare("SELECT username FROM users ORDER BY username").all()).toEqual([
      { username: "Mason" },
      { username: "Mason 2" },
    ]);
    expect(db.prepare("SELECT password_hash FROM users WHERE id = 'user-1'").get())
      .toEqual({ password_hash: "reset-required" });
    expect(db.prepare("SELECT title, preparation_steps FROM recipes WHERE id = 'recipe-1'").get())
      .toMatchObject({ title: "Pie" });
    expect(db.prepare("SELECT value FROM app_settings WHERE key = 'available_badges'").get())
      .toEqual({ value: '["dessert"]' });
  });

  it("preserves duplicate source recipes while clearing later duplicate links", () => {
    db = new Database(":memory:");
    initializeDatabase(db);
    const report = importSupabaseExport(db, {
      users: [{ id: "user-1", username: "Mason", email: "mason@example.com" }],
      recipes: ["First Pie", "Second Pie"].map((title, index) => ({
        id: `recipe-${index + 1}`,
        createdBy: "user-1",
        title,
        ingredients: ["potato"],
        method: ["Bake"],
        sourceUrl: "https://example.com/pie",
      })),
    });

    expect(report.duplicateSources).toEqual([{
      title: "Second Pie",
      sourceUrl: "https://example.com/pie",
    }]);
    expect(db.prepare("SELECT source_url FROM recipes ORDER BY id").all()).toEqual([
      { source_url: "https://example.com/pie" },
      { source_url: null },
    ]);
  });
});
