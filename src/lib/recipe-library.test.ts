import { describe, expect, it } from "vitest";
import {
  createRecipeLibrary,
  type Recipe,
  type RecipeStore,
} from "./recipe-library";

function createMemoryStore(): RecipeStore {
  const recipes = new Map<string, Recipe>();

  return {
    async findBySource(sourceUrl) {
      return (
        [...recipes.values()].find(
          (recipe) => recipe.sourceUrl === sourceUrl,
        ) ?? null
      );
    },
    async findById(recipeId) {
      return recipes.get(recipeId) ?? null;
    },
    async search(query) {
      return [...recipes.values()].filter(
        (recipe) =>
          recipe.archivedAt === null &&
          recipe.title.toLowerCase().includes(query.toLowerCase()),
      );
    },
    async listArchived() {
      return [...recipes.values()].filter(
        (recipe) => recipe.archivedAt !== null,
      );
    },
    async insert(recipe) {
      if (
        recipe.sourceUrl !== null &&
        [...recipes.values()].some(
          (existing) => existing.sourceUrl === recipe.sourceUrl,
        )
      ) {
        throw new Error("duplicate source");
      }
      recipes.set(recipe.id, recipe);
      return recipe;
    },
    async update(recipeId, changes) {
      const current = await this.findById(recipeId);
      if (!current) return null;
      const updated = { ...current, ...changes };
      recipes.set(recipeId, updated);
      return updated;
    },
  };
}

describe("RecipeLibrary", () => {
  it("saves a manually created recipe without a source URL", async () => {
    const library = createRecipeLibrary(createMemoryStore());

    const { recipe: saved } = await library.save({
      actorId: "member-1",
      title: "Grandma's Soup",
      ingredients: ["2 cups broth"],
      method: ["Simmer"],
      sourceUrl: null,
    });

    expect(saved.sourceUrl).toBeNull();
    expect(saved.badges).toEqual([]);
  });

  it("previews only unresolved lines, preserves confirmed edits, and resets only changed wording", async () => {
    const library = createRecipeLibrary(createMemoryStore(), (sourceText) => ({
      sourceText,
      amount: 2,
      amountMax: null,
      amountText: null,
      unit: "cups",
      ingredientPhrase: "suggested " + sourceText,
      status: "needs-review",
    }));
    const { recipe } = await library.save({
      actorId: "member-1",
      title: "Vegetable Soup",
      ingredients: ["2 cups onions", "salt"],
      method: ["Cook"],
      sourceUrl: null,
    });

    const preview = await library.previewIngredientParses({ recipeId: recipe.id });
    expect(preview).toHaveLength(2);
    await library.saveIngredientParses({
      recipeId: recipe.id,
      ingredients: [
        {
          ...preview[0],
          amount: 3,
          ingredientPhrase: "chopped onions",
          status: "confirmed",
        },
        { ...preview[1], status: "needs-review" },
      ],
    });

    await expect(
      library.previewIngredientParses({ recipeId: recipe.id }),
    ).resolves.toMatchObject([{ sourceText: "salt", status: "needs-review" }]);
    await expect(
      library.saveIngredientParses({
        recipeId: recipe.id,
        ingredients: [{ ...preview[0], amount: 99, status: "confirmed" }],
      }),
    ).rejects.toThrow("Ingredient parse review contains invalid or outdated data");
    await library.saveIngredientParses({
      recipeId: recipe.id,
      ingredients: [{ ...preview[0], amount: 4, status: "confirmed" }],
      reparseIds: [preview[0].id],
    });
    await expect(
      library.previewIngredientParses({ recipeId: recipe.id, reparseIds: [preview[0].id] }),
    ).resolves.toHaveLength(2);
    await expect(
      library.previewIngredientParses({
        recipeId: recipe.id,
        reparseIds: [preview[0].id],
        onlyIds: [preview[0].id],
      }),
    ).resolves.toHaveLength(1);
    const edited = await library.edit({
      recipeId: recipe.id,
      title: "Vegetable Soup",
      ingredients: ["3 cups onions", "salt"],
      method: ["Cook"],
    });
    expect(edited.ingredientDetails).toMatchObject([
      { sourceText: "3 cups onions", status: "not-parsed" },
      { sourceText: "salt", status: "needs-review" },
    ]);
  });

  it("keeps duplicate ingredient lines independently identified when a line is added", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const { recipe } = await library.save({
      actorId: "member-1",
      title: "Simple Soup",
      ingredients: ["salt", "salt"],
      method: ["Cook"],
      sourceUrl: null,
    });
    const [first, second] = recipe.ingredientDetails;
    expect(first.id).not.toBe(second.id);
    await library.saveIngredientParses({
      recipeId: recipe.id,
      ingredients: [
        { ...first, amountText: "to taste", status: "confirmed" },
        { ...second, amountText: "a pinch", status: "needs-review" },
      ],
    });

    const edited = await library.edit({
      recipeId: recipe.id,
      title: "Simple Soup",
      ingredients: ["salt", "salt", "pepper"],
      method: ["Cook"],
    });
    expect(edited.ingredientDetails).toMatchObject([
      { id: first.id, amountText: "to taste", status: "confirmed" },
      { id: second.id, amountText: "a pinch", status: "needs-review" },
      { sourceText: "pepper", status: "not-parsed" },
    ]);
  });

  it("saves and edits multiple recipe badges", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const { recipe } = await library.save({
      actorId: "member-1",
      title: "Tomato Soup",
      ingredients: ["tomatoes"],
      method: ["Simmer"],
      sourceUrl: null,
      badges: ["soup", "dinner"],
    });

    const edited = await library.edit({
      recipeId: recipe.id,
      title: "Tomato Soup",
      ingredients: ["tomatoes"],
      method: ["Simmer"],
      badges: ["lunch", "soup", "soup"],
    });

    expect(recipe.badges).toEqual(["soup", "dinner"]);
    expect(edited.badges).toEqual(["lunch", "soup"]);
  });

  it("updates recipe badges without editing recipe content", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const { recipe } = await library.save({
      actorId: "member-1",
      title: "Tomato Soup",
      ingredients: ["tomatoes"],
      method: ["Simmer"],
      sourceUrl: null,
    });

    const updated = await library.setBadges({
      recipeId: recipe.id,
      badges: ["dinner", "soup"],
    });

    expect(updated).toMatchObject({
      title: recipe.title,
      ingredients: recipe.ingredients,
      method: recipe.method,
      badges: ["dinner", "soup"],
    });
  });

  it("saves a separate, normalized preparation-step version", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const { recipe } = await library.save({
      actorId: "member-1",
      title: "Tomato Soup",
      ingredients: ["2 cups tomatoes", "1 cup broth"],
      method: ["Cook until soft", "Blend"],
      sourceUrl: null,
    });

    const updated = await library.setPreparationSteps({
      recipeId: recipe.id,
      preparationSteps: [
        {
          title: "Prepare",
          ingredients: ["  2 cups tomatoes  "],
          method: ["  Chop tomatoes  "],
        },
        {
          title: "Cook",
          ingredients: ["1 cup broth"],
          method: ["Simmer", "Blend"],
        },
      ],
    });

    expect(updated.preparationSteps).toEqual([
      {
        title: "Prepare",
        ingredients: [{
          text: "2 cups tomatoes",
          sourceText: null,
          needsReview: false,
          reviewed: false,
        }],
        method: ["Chop tomatoes"],
      },
      {
        title: "Cook",
        ingredients: [
          {
            text: "1 cup broth",
            sourceText: null,
            needsReview: false,
            reviewed: false,
          },
        ],
        method: ["Simmer", "Blend"],
      },
    ]);
    expect(updated.ingredients).toEqual(["2 cups tomatoes", "1 cup broth"]);
    expect(updated.method).toEqual(["Cook until soft", "Blend"]);
  });

  it("preserves per-use ingredient portions and their original source references", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const { recipe } = await library.save({
      actorId: "member-1",
      title: "Olive Oil Cake",
      ingredients: ["2 tbsp olive oil, divided"],
      method: ["Heat oil", "Finish with oil"],
      sourceUrl: null,
    });
    const preparationSteps = JSON.parse(JSON.stringify([
      {
        title: "Heat the oil",
        ingredients: [{
          text: "1 tbsp olive oil",
          sourceText: "2 tbsp olive oil, divided",
          needsReview: false,
          reviewed: false,
        }],
        method: ["Heat 1 tbsp oil."],
      },
      {
        title: "Finish",
        ingredients: [{
          text: "remaining 1 tbsp olive oil",
          sourceText: "2 tbsp olive oil, divided",
          needsReview: false,
          reviewed: false,
        }],
        method: ["Drizzle with remaining oil."],
      },
    ]));

    const updated = await library.setPreparationSteps({
      recipeId: recipe.id,
      preparationSteps,
    });

    expect(updated.preparationSteps).toEqual(preparationSteps);
  });

  it("requires ambiguous ingredient portions to be reviewed before saving", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const { recipe } = await library.save({
      actorId: "member-1",
      title: "Olive Oil Cake",
      ingredients: ["2 tbsp olive oil, divided"],
      method: ["Heat oil"],
      sourceUrl: null,
    });
    const preparationSteps = JSON.parse(JSON.stringify([{
      title: "Heat the oil",
      ingredients: [{
        text: "olive oil portion",
        sourceText: "2 tbsp olive oil, divided",
        needsReview: true,
        reviewed: false,
      }],
      method: ["Heat the oil."],
    }]));

    await expect(
      library.setPreparationSteps({
        recipeId: recipe.id,
        preparationSteps,
      }),
    ).rejects.toThrow("Review ambiguous ingredient portions before saving");

    preparationSteps[0].ingredients[0].reviewed = true;
    await expect(
      library.setPreparationSteps({
        recipeId: recipe.id,
        preparationSteps,
      }),
    ).resolves.toMatchObject({
      preparationSteps: [{
        ingredients: [{
          text: "olive oil portion",
          sourceText: "2 tbsp olive oil, divided",
          needsReview: true,
          reviewed: true,
        }],
      }],
    });
  });

  it("can remove the preparation-step version without changing the original", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const { recipe } = await library.save({
      actorId: "member-1",
      title: "Tomato Soup",
      ingredients: ["tomatoes"],
      method: ["Simmer"],
      sourceUrl: null,
    });
    await library.setPreparationSteps({
      recipeId: recipe.id,
      preparationSteps: [{ title: "Cook", ingredients: ["tomatoes"], method: ["Simmer"] }],
    });

    const updated = await library.setPreparationSteps({
      recipeId: recipe.id,
      preparationSteps: null,
    });

    expect(updated.preparationSteps).toBeNull();
    expect(updated.ingredients).toEqual(["tomatoes"]);
    expect(updated.method).toEqual(["Simmer"]);
  });

  it("requires at least one complete preparation step", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const { recipe } = await library.save({
      actorId: "member-1",
      title: "Tomato Soup",
      ingredients: ["tomatoes"],
      method: ["Simmer"],
      sourceUrl: null,
    });

    await expect(
      library.setPreparationSteps({
        recipeId: recipe.id,
        preparationSteps: [],
      }),
    ).rejects.toThrow("A step version must contain between 1 and 50 steps");
  });

  it("saves extracted preparation steps before ingredients are assigned", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const { recipe } = await library.save({
      actorId: "member-1",
      title: "Tomato Soup",
      ingredients: ["tomatoes"],
      method: ["Simmer"],
      sourceUrl: null,
    });

    const updated = await library.setPreparationSteps({
      recipeId: recipe.id,
      preparationSteps: [
        { title: "Prepare", ingredients: [], method: ["Chop tomatoes."] },
        { title: "Cook", ingredients: [], method: ["Simmer."] },
      ],
    });

    expect(updated.preparationSteps).toEqual([
      { title: "Prepare", ingredients: [], method: ["Chop tomatoes."] },
      { title: "Cook", ingredients: [], method: ["Simmer."] },
    ]);
  });

  it("saves ingredient assignments for one step without changing other steps", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const { recipe } = await library.save({
      actorId: "member-1",
      title: "Tomato Soup",
      ingredients: ["2 cups tomatoes", "1 cup broth"],
      method: ["Chop tomatoes.", "Simmer with broth."],
      sourceUrl: null,
    });
    await library.setPreparationSteps({
      recipeId: recipe.id,
      preparationSteps: [
        { title: "Prepare", ingredients: [], method: ["Chop tomatoes."] },
        { title: "Cook", ingredients: [], method: ["Simmer with broth."] },
      ],
    });

    const updated = await library.setPreparationStepIngredients({
      recipeId: recipe.id,
      stepIndex: 1,
      ingredients: [{
        text: "1 cup broth",
        sourceText: "1 cup broth",
        needsReview: false,
        reviewed: false,
      }],
    });

    expect(updated.preparationSteps).toEqual([
      { title: "Prepare", ingredients: [], method: ["Chop tomatoes."] },
      {
        title: "Cook",
        ingredients: [{
          text: "1 cup broth",
          sourceText: "1 cup broth",
          needsReview: false,
          reviewed: false,
        }],
        method: ["Simmer with broth."],
      },
    ]);
  });

  it("requires review before saving an ambiguous step assignment", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const { recipe } = await library.save({
      actorId: "member-1",
      title: "Tomato Soup",
      ingredients: ["2 tbsp oil, divided"],
      method: ["Heat oil.", "Finish with oil."],
      sourceUrl: null,
    });
    await library.setPreparationSteps({
      recipeId: recipe.id,
      preparationSteps: [
        { title: "Heat", ingredients: [], method: ["Heat oil."] },
        { title: "Finish", ingredients: [], method: ["Finish with oil."] },
      ],
    });

    const ambiguous = {
      text: "Portion needs review",
      sourceText: "2 tbsp oil, divided",
      needsReview: true,
      reviewed: false,
    };
    await expect(
      library.setPreparationStepIngredients({
        recipeId: recipe.id,
        stepIndex: 0,
        ingredients: [ambiguous],
      }),
    ).rejects.toThrow("Review ambiguous ingredient portions before saving");

    const updated = await library.setPreparationStepIngredients({
      recipeId: recipe.id,
      stepIndex: 0,
      ingredients: [{ ...ambiguous, reviewed: true }],
    });
    expect(updated.preparationSteps?.[0].ingredients).toEqual([
      { ...ambiguous, reviewed: true },
    ]);
  });

  it("requires an HTTP or HTTPS URL when a source is provided", async () => {
    const library = createRecipeLibrary(createMemoryStore());

    await expect(
      library.save({
        actorId: "member-1",
        title: "Grandma's Soup",
        ingredients: ["2 cups broth"],
        method: ["Simmer"],
        sourceUrl: "ftp://example.com/soup",
      }),
    ).rejects.toThrow("Recipe sources must use HTTP or HTTPS");
  });

  it("allows multiple manually created recipes without source URLs", async () => {
    const library = createRecipeLibrary(createMemoryStore());

    const { recipe: first } = await library.save({
      actorId: "member-1",
      title: "Grandma's Soup",
      ingredients: ["2 cups broth"],
      method: ["Simmer"],
      sourceUrl: null,
    });
    const { recipe: second } = await library.save({
      actorId: "member-1",
      title: "Sunday Roast",
      ingredients: ["1 roast"],
      method: ["Roast"],
      sourceUrl: null,
    });

    expect(second.id).not.toBe(first.id);
  });

  it("saves a recipe and makes it findable by title", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const { recipe: saved } = await library.save({
      actorId: "member-1",
      title: "Sweet Potato Pie",
      ingredients: ["2 cups mashed sweet potato", "1 pie crust"],
      method: ["Mix filling", "Bake until set"],
      sourceUrl: "https://example.com/sweet-potato-pie",
    });

    expect(saved.title).toBe("Sweet Potato Pie");
    await expect(
      library.search({ query: "sweet potato" }),
    ).resolves.toContainEqual(saved);
  });

  it("returns the existing recipe when the same source URL is saved again", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const draft = {
      actorId: "member-1",
      title: "Sweet Potato Pie",
      ingredients: ["2 cups mashed sweet potato", "1 pie crust"],
      method: ["Mix filling", "Bake until set"],
      sourceUrl: "https://example.com/sweet-potato-pie",
    };

    const firstResult = await library.save(draft);
    const secondResult = await library.save({ ...draft, title: "Updated page title" });

    expect(secondResult.recipe.id).toBe(firstResult.recipe.id);
    expect(secondResult.recipe.title).toBe("Sweet Potato Pie");
    expect(firstResult.wasDuplicate).toBe(false);
    expect(secondResult.wasDuplicate).toBe(true);
  });

  it("finds a saved recipe by its canonical source URL in the shared library", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const { recipe } = await library.save({
      actorId: "member-1",
      title: "Sweet Potato Pie",
      ingredients: ["2 cups mashed sweet potato"],
      method: ["Bake"],
      sourceUrl: "https://example.com/sweet-potato-pie",
    });

    await expect(
      library.findBySource({
        sourceUrl: "https://example.com/sweet-potato-pie#recipe",
      }),
    ).resolves.toEqual(recipe);
    await expect(
      library.findBySource({
        sourceUrl: "https://example.com/sweet-potato-pie",
      }),
    ).resolves.toEqual(recipe);
  });

  it("finds a recipe by id in the shared library", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const { recipe } = await library.save({
      actorId: "member-1",
      title: "Sweet Potato Pie",
      ingredients: ["2 cups mashed sweet potato"],
      method: ["Bake"],
      sourceUrl: "https://example.com/sweet-potato-pie",
    });

    await expect(
      library.findById({ recipeId: recipe.id }),
    ).resolves.toEqual(recipe);
  });

  it("opens an existing recipe even when the duplicate page cannot be extracted", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const draft = {
      actorId: "member-1",
      title: "Sweet Potato Pie",
      ingredients: ["2 cups mashed sweet potato"],
      method: ["Bake until set"],
      sourceUrl: "https://example.com/sweet-potato-pie",
    };
    const { recipe: saved } = await library.save(draft);

    const duplicate = await library.save({
      ...draft,
      title: "",
      ingredients: [],
      method: [],
    });

    expect(duplicate.recipe.id).toBe(saved.id);
    expect(duplicate.wasDuplicate).toBe(true);
  });

  it("returns the winning recipe when simultaneous saves race on the same URL", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const draft = {
      actorId: "member-1",
      title: "Sweet Potato Pie",
      ingredients: ["2 cups mashed sweet potato"],
      method: ["Bake until set"],
      sourceUrl: "https://example.com/sweet-potato-pie",
    };

    const [first, second] = await Promise.all([
      library.save(draft),
      library.save(draft),
    ]);

    expect(second.recipe.id).toBe(first.recipe.id);
    expect([first.wasDuplicate, second.wasDuplicate]).toContain(true);
  });

  it("hides an archived recipe from normal search", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const { recipe } = await library.save({
      actorId: "member-1",
      title: "Sweet Potato Pie",
      ingredients: ["2 cups mashed sweet potato"],
      method: ["Bake until set"],
      sourceUrl: "https://example.com/sweet-potato-pie",
    });

    await library.archive({ recipeId: recipe.id });

    await expect(
      library.search({ query: "sweet potato" }),
    ).resolves.toEqual([]);
  });

  it("lists archived recipes separately so members can restore them", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const { recipe } = await library.save({
      actorId: "member-1",
      title: "Sweet Potato Pie",
      ingredients: ["2 cups mashed sweet potato"],
      method: ["Bake until set"],
      sourceUrl: "https://example.com/sweet-potato-pie",
    });
    await library.archive({ recipeId: recipe.id });

    await expect(
      library.listArchived(),
    ).resolves.toContainEqual(expect.objectContaining({ id: recipe.id }));
  });

  it("restores an archived recipe to normal search", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const { recipe } = await library.save({
      actorId: "member-1",
      title: "Sweet Potato Pie",
      ingredients: ["2 cups mashed sweet potato"],
      method: ["Bake until set"],
      sourceUrl: "https://example.com/sweet-potato-pie",
    });
    await library.archive({ recipeId: recipe.id });

    await library.restore({ recipeId: recipe.id });

    await expect(
      library.search({ query: "sweet potato" }),
    ).resolves.toContainEqual(expect.objectContaining({ id: recipe.id }));
  });

  it("updates the shared recipe content without changing its source", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const { recipe } = await library.save({
      actorId: "member-1",
      title: "Sweet Potato Pie",
      ingredients: ["2 cups mashed sweet potato"],
      method: ["Bake until set"],
      sourceUrl: "https://example.com/sweet-potato-pie",
    });

    const edited = await library.edit({
      recipeId: recipe.id,
      title: "Grandma's Sweet Potato Pie",
      ingredients: ["3 cups mashed sweet potato"],
      method: ["Mix filling", "Bake until set"],
    });

    expect(edited).toMatchObject({
      title: "Grandma's Sweet Potato Pie",
      ingredients: ["3 cups mashed sweet potato"],
      method: ["Mix filling", "Bake until set"],
      sourceUrl: "https://example.com/sweet-potato-pie",
    });
  });

  it("restores an archived recipe when its source URL is saved again", async () => {
    const library = createRecipeLibrary(createMemoryStore());
    const draft = {
      actorId: "member-1",
      title: "Sweet Potato Pie",
      ingredients: ["2 cups mashed sweet potato"],
      method: ["Bake until set"],
      sourceUrl: "https://example.com/sweet-potato-pie",
    };
    const { recipe: saved } = await library.save(draft);
    await library.archive({ recipeId: saved.id });

    const reopened = await library.save({
      ...draft,
      title: "",
      ingredients: [],
      method: [],
    });

    expect(reopened.recipe.id).toBe(saved.id);
    expect(reopened.recipe.archivedAt).toBeNull();
    expect(reopened.wasDuplicate).toBe(true);
  });

  it("requires title, ingredients, and method before saving", async () => {
    const library = createRecipeLibrary(createMemoryStore());

    await expect(
      library.save({
        actorId: "member-1",
        title: "Sweet Potato Pie",
        ingredients: ["2 cups mashed sweet potato"],
        method: [],
        sourceUrl: "https://example.com/sweet-potato-pie",
      }),
    ).rejects.toThrow("Add at least one method step");
  });
});
