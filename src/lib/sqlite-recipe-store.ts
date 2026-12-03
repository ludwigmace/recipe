import type Database from "better-sqlite3";
import type { IngredientDetails, Recipe, RecipeStore } from "./recipe-library";

interface RecipeRow {
  id: string;
  created_by: string;
  title: string;
  ingredients: string;
  method: string;
  source_url: string | null;
  badges: string;
  preparation_steps: string | null;
  ingredient_details: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

function fromRow(row: RecipeRow): Recipe {
  const ingredients = JSON.parse(row.ingredients) as string[];
  const ingredientDetails = row.ingredient_details
    ? JSON.parse(row.ingredient_details) as IngredientDetails[]
    : ingredients.map((sourceText, index) => ({
        id: `legacy-${row.id}-${index}`,
        sourceText,
        amount: null,
        amountMax: null,
        amountText: null,
        unit: null,
        ingredientPhrase: sourceText,
        status: "not-parsed" as const,
      }));
  return {
    id: row.id,
    actorId: row.created_by,
    title: row.title,
    ingredients,
    ingredientDetails,
    method: JSON.parse(row.method) as string[],
    sourceUrl: row.source_url,
    badges: JSON.parse(row.badges) as string[],
    preparationSteps: row.preparation_steps
      ? JSON.parse(row.preparation_steps) as Recipe["preparationSteps"]
      : null,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createSqliteRecipeStore(db: Database.Database): RecipeStore {
  return {
    async findBySource(sourceUrl) {
      const row = db.prepare(
        "SELECT * FROM recipes WHERE source_url = ?",
      ).get(sourceUrl) as RecipeRow | undefined;
      return row ? fromRow(row) : null;
    },

    async findById(recipeId) {
      const row = db.prepare(
        "SELECT * FROM recipes WHERE id = ?",
      ).get(recipeId) as RecipeRow | undefined;
      return row ? fromRow(row) : null;
    },

    async search(query) {
      const escaped = query.replace(/[\\%_]/g, "\\$&");
      const rows = db.prepare(
        `SELECT * FROM recipes
         WHERE archived_at IS NULL AND lower(title) LIKE lower(?) ESCAPE '\\'
         ORDER BY title COLLATE NOCASE ASC`,
      ).all(`%${escaped}%`) as RecipeRow[];
      return rows.map(fromRow);
    },

    async listArchived() {
      const rows = db.prepare(
        "SELECT * FROM recipes WHERE archived_at IS NOT NULL ORDER BY updated_at DESC",
      ).all() as RecipeRow[];
      return rows.map(fromRow);
    },

    async insert(recipe) {
      db.prepare(
        `INSERT INTO recipes (
           id, created_by, title, ingredients, method, source_url, badges,
            preparation_steps, ingredient_details, archived_at, created_at, updated_at
         ) VALUES (
           @id, @created_by, @title, @ingredients, @method, @source_url, @badges,
            @preparation_steps, @ingredient_details, @archived_at, @created_at, @updated_at
         )`,
      ).run({
        id: recipe.id,
        created_by: recipe.actorId,
        title: recipe.title,
        ingredients: JSON.stringify(recipe.ingredients),
        method: JSON.stringify(recipe.method),
        source_url: recipe.sourceUrl,
        badges: JSON.stringify(recipe.badges),
        preparation_steps: recipe.preparationSteps
          ? JSON.stringify(recipe.preparationSteps)
          : null,
        ingredient_details: JSON.stringify(recipe.ingredientDetails),
        archived_at: recipe.archivedAt,
        created_at: recipe.createdAt,
        updated_at: recipe.updatedAt,
      });
      return recipe;
    },

    async update(recipeId, changes) {
      const currentRow = db.prepare(
        "SELECT * FROM recipes WHERE id = ?",
      ).get(recipeId) as RecipeRow | undefined;
      if (!currentRow) return null;
      const current = fromRow(currentRow);
      const updated = { ...current, ...changes };
      db.prepare(
        `UPDATE recipes SET
           title = @title,
           ingredients = @ingredients,
           method = @method,
           badges = @badges,
           preparation_steps = @preparation_steps,
           ingredient_details = @ingredient_details,
           archived_at = @archived_at,
           updated_at = @updated_at
         WHERE id = @id`,
      ).run({
        id: recipeId,
        title: updated.title,
        ingredients: JSON.stringify(updated.ingredients),
        method: JSON.stringify(updated.method),
        badges: JSON.stringify(updated.badges),
        preparation_steps: updated.preparationSteps
          ? JSON.stringify(updated.preparationSteps)
          : null,
        ingredient_details: JSON.stringify(updated.ingredientDetails),
        archived_at: updated.archivedAt,
        updated_at: updated.updatedAt,
      });
      return updated;
    },
  };
}
