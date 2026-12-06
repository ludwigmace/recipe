import { beforeEach, describe, expect, it, vi } from "vitest";

const sessionMocks = vi.hoisted(() => ({
  currentUser: vi.fn(),
  endSession: vi.fn(),
  startSession: vi.fn(),
}));
const workflowMocks = vi.hoisted(() => ({
  getDatabase: vi.fn(),
  createSqliteRecipeStore: vi.fn(),
  createRecipeLibrary: vi.fn(),
  createIngredientAssigner: vi.fn(),
}));
const cacheMocks = vi.hoisted(() => ({ revalidatePath: vi.fn() }));

vi.mock("@/lib/session", () => sessionMocks);
vi.mock("next/cache", () => cacheMocks);
vi.mock("@/lib/database", () => ({ getDatabase: workflowMocks.getDatabase }));
vi.mock("@/lib/sqlite-recipe-store", () => ({
  createSqliteRecipeStore: workflowMocks.createSqliteRecipeStore,
}));
vi.mock("@/lib/recipe-library", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/recipe-library")>(),
  createRecipeLibrary: workflowMocks.createRecipeLibrary,
}));
vi.mock("@/lib/llm-recipe-extractor", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/llm-recipe-extractor")>(),
  createLlmPreparationStepIngredientAssigner: workflowMocks.createIngredientAssigner,
}));

import {
  editRecipeAction,
  generatePreparationStepIngredientsAction,
  previewIngredientParsesAction,
  saveIngredientParsesAction,
  savePreparationStepIngredientsAction,
  saveRecipeAction,
} from "./actions";

describe("recipe mutations require a signed-in user", () => {
  beforeEach(() => {
    sessionMocks.currentUser.mockReset().mockResolvedValue(null);
    workflowMocks.getDatabase.mockReset().mockReturnValue({});
    workflowMocks.createSqliteRecipeStore.mockReset().mockReturnValue({});
    workflowMocks.createRecipeLibrary.mockReset();
    workflowMocks.createIngredientAssigner.mockReset();
  });

  it("rejects saving recipes anonymously", async () => {
    const result = await saveRecipeAction({}, new FormData());
    expect(result).toEqual({ error: "Sign in before saving a recipe." });
  });

  it("rejects editing recipes anonymously", async () => {
    const result = await editRecipeAction({}, new FormData());
    expect(result).toEqual({ error: "Sign in before editing a recipe." });
  });

  it("requires sign-in to preview and save ingredient parses", async () => {
    const preview = await previewIngredientParsesAction({ recipeId: "recipe-1" });
    expect(preview).toEqual({ error: "Sign in before parsing recipe ingredients." });
    const save = await saveIngredientParsesAction({}, new FormData());
    expect(save).toEqual({ error: "Sign in before saving parsed ingredients." });
  });

  it("previews without saving and persists only through explicit confirmation", async () => {
    const suggestions = [{
      id: "ingredient-1",
      sourceText: "2 cups onions",
      amount: 2,
      amountMax: null,
      amountText: null,
      unit: "cups",
      ingredientPhrase: "finely chopped onions",
      status: "needs-review",
    }];
    const library = {
      previewIngredientParses: vi.fn().mockResolvedValue(suggestions),
      saveIngredientParses: vi.fn().mockResolvedValue({ id: "recipe-1" }),
    };
    sessionMocks.currentUser.mockResolvedValue({ id: "user-1" });
    workflowMocks.createRecipeLibrary.mockReturnValue(library);

    await expect(
      previewIngredientParsesAction({ recipeId: "recipe-1" }),
    ).resolves.toEqual({ ingredients: suggestions });
    expect(library.saveIngredientParses).not.toHaveBeenCalled();

    const formData = new FormData();
    formData.set("recipeId", "recipe-1");
    formData.set("ingredients", JSON.stringify(suggestions.map((item) => ({
      ...item,
      status: "confirmed",
    }))));
    await expect(saveIngredientParsesAction({}, formData)).resolves.toEqual({
      message: "Ingredient parses saved.",
    });
    expect(library.saveIngredientParses).toHaveBeenCalledWith({
      recipeId: "recipe-1",
      ingredients: [{ ...suggestions[0], status: "confirmed" }],
      reparseIds: [],
    });
  });

  it("forwards a single ingredient selection for inline reparsing", async () => {
    const library = {
      previewIngredientParses: vi.fn().mockResolvedValue([]),
    };
    sessionMocks.currentUser.mockResolvedValue({ id: "user-1" });
    workflowMocks.createRecipeLibrary.mockReturnValue(library);

    await previewIngredientParsesAction({
      recipeId: "recipe-1",
      onlyIds: ["ingredient-2"],
      reparseIds: ["ingredient-2"],
    });

    expect(library.previewIngredientParses).toHaveBeenCalledWith({
      recipeId: "recipe-1",
      onlyIds: ["ingredient-2"],
      reparseIds: ["ingredient-2"],
    });
  });

  it("returns per-step ingredient suggestions without saving them", async () => {
    const recipe = {
      id: "recipe-1",
      title: "Tomato soup",
      ingredients: ["2 cups tomatoes"],
      method: ["Simmer the tomatoes."],
      preparationSteps: [{
        title: "Cook",
        ingredients: [],
        method: ["Simmer the tomatoes."],
      }],
    };
    const suggestions = [{
      text: "2 cups tomatoes",
      sourceText: "2 cups tomatoes",
      needsReview: false,
      reviewed: false,
    }];
    const library = {
      findById: vi.fn().mockResolvedValue(recipe),
      setPreparationStepIngredients: vi.fn(),
    };
    sessionMocks.currentUser.mockResolvedValue({ id: "user-1" });
    workflowMocks.createRecipeLibrary.mockReturnValue(library);
    workflowMocks.createIngredientAssigner.mockReturnValue(
      vi.fn().mockResolvedValue(suggestions),
    );

    await expect(
      generatePreparationStepIngredientsAction({ recipeId: "recipe-1", stepIndex: 0 }),
    ).resolves.toEqual({ ingredients: suggestions });
    expect(library.setPreparationStepIngredients).not.toHaveBeenCalled();
  });

  it("persists assignments only through the explicit save action", async () => {
    const library = {
      setPreparationStepIngredients: vi.fn().mockResolvedValue({ id: "recipe-1" }),
    };
    const ingredientAssignments = [{
      text: "1 cup broth",
      sourceText: "1 cup broth",
      needsReview: false,
      reviewed: false,
    }];
    sessionMocks.currentUser.mockResolvedValue({ id: "user-1" });
    workflowMocks.createRecipeLibrary.mockReturnValue(library);
    const formData = new FormData();
    formData.set("recipeId", "recipe-1");
    formData.set("stepIndex", "1");
    formData.set("ingredientAssignments", JSON.stringify(ingredientAssignments));

    await expect(savePreparationStepIngredientsAction({}, formData)).resolves.toEqual({
      message: "Ingredient assignments saved.",
    });
    expect(library.setPreparationStepIngredients).toHaveBeenCalledWith({
      recipeId: "recipe-1",
      stepIndex: 1,
      ingredients: ingredientAssignments,
    });
    expect(cacheMocks.revalidatePath).toHaveBeenCalledWith("/recipes/recipe-1");
  });
});
