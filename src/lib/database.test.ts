import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import { initializeDatabase } from "./database";
import { createSqliteRecipeStore } from "./sqlite-recipe-store";

describe("SQLite recipe store", () => {
  let db: Database.Database;

  afterEach(() => {
    db?.close();
  });

  function store() {
    db = new Database(":memory:");
    initializeDatabase(db);
    db.prepare(
      "INSERT INTO users(id, username, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
    ).run("user-1", "Mason", "mason@example.com", "test-hash", "2026-01-01T00:00:00.000Z");
    return createSqliteRecipeStore(db);
  }

  it("round-trips recipes, including structured preparation steps", async () => {
    const recipes = store();
    const inserted = await recipes.insert({
      id: "recipe-1",
      actorId: "user-1",
      title: "Olive Oil Cake",
      ingredients: ["2 tbsp olive oil, divided"],
      method: ["Heat oil"],
      sourceUrl: "https://example.com/cake",
      badges: ["dessert"],
      preparationSteps: [{
        title: "Heat the oil",
        ingredients: [{
          text: "1 tbsp olive oil",
          sourceText: "2 tbsp olive oil, divided",
          needsReview: false,
          reviewed: false,
        }],
        method: ["Heat 1 tbsp oil."],
      }],
      archivedAt: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    expect(inserted).toMatchObject({
      id: "recipe-1",
      actorId: "user-1",
      title: "Olive Oil Cake",
      preparationSteps: [{
        ingredients: [{
          text: "1 tbsp olive oil",
          sourceText: "2 tbsp olive oil, divided",
        }],
      }],
    });
    await expect(recipes.findById("recipe-1")).resolves.toEqual(inserted);
  });

  it("searches active recipes and returns archived recipes separately", async () => {
    const recipes = store();
    const base = {
      actorId: "user-1",
      ingredients: ["tomatoes"],
      method: ["Simmer"],
      sourceUrl: null,
      badges: [],
      preparationSteps: null,
      archivedAt: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    await recipes.insert({ ...base, id: "active", title: "Tomato Soup" });
    await recipes.insert({
      ...base,
      id: "archived",
      title: "Tomato Sauce",
      archivedAt: "2026-02-01T00:00:00.000Z",
    });

    await expect(recipes.search("tomato")).resolves.toHaveLength(1);
    await expect(recipes.listArchived()).resolves.toMatchObject([
      { id: "archived", title: "Tomato Sauce" },
    ]);
  });

  it("enforces unique non-empty recipe sources", async () => {
    const recipes = store();
    const recipe = {
      id: "recipe-1",
      actorId: "user-1",
      title: "Cake",
      ingredients: ["flour"],
      method: ["Bake"],
      sourceUrl: "https://example.com/cake",
      badges: [],
      preparationSteps: null,
      archivedAt: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    await recipes.insert(recipe);
    await expect(recipes.insert({ ...recipe, id: "recipe-2" })).rejects.toThrow();
    await recipes.insert({ ...recipe, id: "recipe-3", sourceUrl: null });
    await recipes.insert({ ...recipe, id: "recipe-4", sourceUrl: null });
  });
});
