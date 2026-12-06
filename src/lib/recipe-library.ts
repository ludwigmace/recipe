import { parseIngredientLine } from "./ingredient-parser";

export interface RecipeDraft {
  actorId: string;
  title: string;
  ingredients: string[];
  method: string[];
  sourceUrl: string | null;
  badges?: string[];
}

export type IngredientParseStatus = "not-parsed" | "needs-review" | "confirmed";

export interface IngredientParseSuggestion {
  sourceText: string;
  amount: number | null;
  amountMax: number | null;
  amountText: string | null;
  unit: string | null;
  ingredientPhrase: string;
  status: IngredientParseStatus;
}

export interface IngredientDetails extends IngredientParseSuggestion {
  id: string;
}

export type IngredientLineParser = (
  sourceText: string,
) => IngredientParseSuggestion | Promise<IngredientParseSuggestion>;

export interface PreparationStep {
  title: string;
  ingredients: PreparationStepIngredientInput[];
  method: string[];
}

export interface PreparationStepIngredient {
  text: string;
  sourceText: string | null;
  needsReview: boolean;
  reviewed: boolean;
}

export type PreparationStepIngredientInput =
  | string
  | PreparationStepIngredient;

export interface NormalizedPreparationStep extends Omit<PreparationStep, "ingredients"> {
  ingredients: PreparationStepIngredient[];
}

export interface Recipe extends RecipeDraft {
  badges: string[];
  ingredientDetails: IngredientDetails[];
  preparationSteps: PreparationStep[] | null;
  id: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RecipeStore {
  findBySource(sourceUrl: string): Promise<Recipe | null>;
  findById(recipeId: string): Promise<Recipe | null>;
  search(query: string): Promise<Recipe[]>;
  listArchived(): Promise<Recipe[]>;
  insert(recipe: Recipe): Promise<Recipe>;
  update(
    recipeId: string,
    changes: Partial<
      Pick<
        Recipe,
        | "title"
        | "ingredients"
        | "ingredientDetails"
        | "method"
        | "badges"
        | "preparationSteps"
        | "archivedAt"
        | "updatedAt"
      >
    >,
  ): Promise<Recipe | null>;
}

export interface RecipeSaveResult {
  recipe: Recipe;
  wasDuplicate: boolean;
}

export interface RecipeLibrary {
  save(draft: RecipeDraft): Promise<RecipeSaveResult>;
  findBySource(input: {
    sourceUrl: string;
  }): Promise<Recipe | null>;
  findById(input: { recipeId: string }): Promise<Recipe | null>;
  search(input: { query: string }): Promise<Recipe[]>;
  listArchived(): Promise<Recipe[]>;
  archive(input: { recipeId: string }): Promise<Recipe>;
  restore(input: { recipeId: string }): Promise<Recipe>;
  setBadges(input: {
    recipeId: string;
    badges: string[];
  }): Promise<Recipe>;
  edit(input: {
    recipeId: string;
    title: string;
    ingredients: string[];
    method: string[];
    badges?: string[];
  }): Promise<Recipe>;
  setPreparationSteps(input: {
    recipeId: string;
    preparationSteps: PreparationStep[] | null;
  }): Promise<Recipe>;
  setPreparationStepIngredients(input: {
    recipeId: string;
    stepIndex: number;
    ingredients: PreparationStepIngredientInput[];
  }): Promise<Recipe>;
  previewIngredientParses(input: {
    recipeId: string;
    reparseIds?: string[];
    onlyIds?: string[];
  }): Promise<IngredientDetails[]>;
  saveIngredientParses(input: {
    recipeId: string;
    ingredients: IngredientDetails[];
    reparseIds?: string[];
  }): Promise<Recipe>;
}

export class RecipeNotFoundError extends Error {
  constructor() {
    super("Recipe not found");
    this.name = "RecipeNotFoundError";
  }
}

function canonicalizeSourceUrl(value: string | null): string | null {
  if (!value?.trim()) return null;
  const url = new URL(value);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Recipe sources must use HTTP or HTTPS");
  }
  url.hash = "";
  return url.toString();
}

function requireRecipeContent(input: {
  title: string;
  ingredients: string[];
  method: string[];
}) {
  if (!input.title.trim()) throw new Error("A recipe title is required");
  if (!input.ingredients.some((item) => item.trim())) {
    throw new Error("Add at least one ingredient");
  }
  if (!input.method.some((step) => step.trim())) {
    throw new Error("Add at least one method step");
  }
}

export function normalizePreparationSteps(
  steps: PreparationStep[],
): NormalizedPreparationStep[] {
  if (!steps.length || steps.length > 50) {
    throw new Error("A step version must contain between 1 and 50 steps");
  }
  const normalized = steps.map((step) => ({
    title: step.title.trim(),
    ingredients: step.ingredients
      .map((item) => {
        if (typeof item === "string") {
          return {
            text: item.trim(),
            sourceText: null,
            needsReview: false,
            reviewed: false,
          };
        }
        if (
          !item ||
          typeof item !== "object" ||
          typeof item.text !== "string" ||
          (item.sourceText !== null && typeof item.sourceText !== "string") ||
          typeof item.needsReview !== "boolean" ||
          typeof item.reviewed !== "boolean"
        ) {
          throw new Error("Each step ingredient needs valid text and review metadata");
        }
        return {
          text: item.text.trim(),
          sourceText: item.sourceText?.trim() || null,
          needsReview: item.needsReview,
          reviewed: item.reviewed,
        };
      })
      .filter((item) => item.text),
    method: step.method.map((item) => item.trim()).filter(Boolean),
  }));
  if (normalized.some((step) => !step.title || step.title.length > 100)) {
    throw new Error("Each preparation step needs a title of at most 100 characters");
  }
  if (normalized.some((step) => !step.method.length || step.method.some((item) => item.length > 2000))) {
    throw new Error("Each preparation step needs instructions of at most 2,000 characters");
  }
  if (normalized.some((step) =>
    step.ingredients.some((item) =>
      item.text.length > 500 || (item.sourceText?.length ?? 0) > 500,
    )
  )) {
    throw new Error("Each step ingredient must be 500 characters or fewer");
  }
  const ingredientCount = normalized.reduce(
    (count, step) => count + step.ingredients.length,
    0,
  );
  if (ingredientCount > 100) {
    throw new Error("A step version can contain at most 100 ingredient entries");
  }
  return normalized;
}

function unparsedIngredient(sourceText: string, id = crypto.randomUUID()): IngredientDetails {
  return {
    id,
    sourceText,
    amount: null,
    amountMax: null,
    amountText: null,
    unit: null,
    ingredientPhrase: sourceText,
    status: "not-parsed",
  };
}

function alignIngredientDetails(
  previous: IngredientDetails[],
  ingredients: string[],
): IngredientDetails[] {
  const bySource = new Map<string, IngredientDetails[]>();
  for (const detail of previous) {
    const matches = bySource.get(detail.sourceText) ?? [];
    matches.push(detail);
    bySource.set(detail.sourceText, matches);
  }
  return ingredients.map((sourceText) => {
    const match = bySource.get(sourceText)?.shift();
    return match
      ? { ...match, sourceText }
      : unparsedIngredient(sourceText);
  });
}

export function createRecipeLibrary(
  store: RecipeStore,
  ingredientParser: IngredientLineParser = parseIngredientLine,
): RecipeLibrary {
  function requireRecipe(recipe: Recipe | null): Recipe {
    if (!recipe) throw new RecipeNotFoundError();
    return recipe;
  }

  async function restoreArchivedDuplicate(recipe: Recipe): Promise<RecipeSaveResult> {
    const now = new Date().toISOString();
    return {
      recipe: requireRecipe(
        await store.update(recipe.id, {
          archivedAt: null,
          updatedAt: now,
        }),
      ),
      wasDuplicate: true,
    };
  }

  return {
    async save(draft) {
      const sourceUrl = canonicalizeSourceUrl(draft.sourceUrl);
      const existing = sourceUrl
        ? await store.findBySource(sourceUrl)
        : null;
      if (existing?.archivedAt) return restoreArchivedDuplicate(existing);
      if (existing) return { recipe: existing, wasDuplicate: true };

      requireRecipeContent(draft);
      const now = new Date().toISOString();
      const recipe = {
        ...draft,
        ingredientDetails: draft.ingredients.map((line) => unparsedIngredient(line)),
        id: crypto.randomUUID(),
        sourceUrl,
        badges: draft.badges ?? [],
        preparationSteps: null,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      try {
        return { recipe: await store.insert(recipe), wasDuplicate: false };
      } catch (error) {
        if (!sourceUrl) throw error;
        const winner = await store.findBySource(sourceUrl);
        if (!winner) throw error;
        if (winner.archivedAt === null) {
          return { recipe: winner, wasDuplicate: true };
        }
        return restoreArchivedDuplicate(winner);
      }
    },

    async findBySource({ sourceUrl }) {
      const canonicalUrl = canonicalizeSourceUrl(sourceUrl);
      return canonicalUrl
        ? store.findBySource(canonicalUrl)
        : null;
    },

    async findById({ recipeId }) {
      return store.findById(recipeId);
    },

    async search({ query }) {
      return store.search(query.trim());
    },

    async listArchived() {
      return store.listArchived();
    },

    async archive({ recipeId }) {
      requireRecipe(await store.findById(recipeId));
      const now = new Date().toISOString();
      return requireRecipe(
        await store.update(recipeId, {
          archivedAt: now,
          updatedAt: now,
        }),
      );
    },

    async restore({ recipeId }) {
      requireRecipe(await store.findById(recipeId));
      const now = new Date().toISOString();
      return requireRecipe(
        await store.update(recipeId, {
          archivedAt: null,
          updatedAt: now,
        }),
      );
    },

    async setBadges({ recipeId, badges }) {
      requireRecipe(await store.findById(recipeId));
      const now = new Date().toISOString();
      return requireRecipe(
        await store.update(recipeId, {
          badges: [...new Set(badges.map((badge) => badge.trim().toLowerCase()))],
          updatedAt: now,
        }),
      );
    },

    async edit({ recipeId, title, ingredients, method, badges }) {
      const current = requireRecipe(await store.findById(recipeId));
      requireRecipeContent({ title, ingredients, method });
      const now = new Date().toISOString();
      return requireRecipe(
        await store.update(recipeId, {
          title: title.trim(),
          ingredients: ingredients.map((item) => item.trim()).filter(Boolean),
          ingredientDetails: alignIngredientDetails(
            current.ingredientDetails,
            ingredients.map((item) => item.trim()).filter(Boolean),
          ),
          method: method.map((step) => step.trim()).filter(Boolean),
          ...(badges !== undefined && {
            badges: [...new Set(badges.map((badge) => badge.trim().toLowerCase()))],
          }),
          updatedAt: now,
        }),
      );
    },

    async previewIngredientParses({ recipeId, reparseIds = [], onlyIds }) {
      const recipe = requireRecipe(await store.findById(recipeId));
      const explicitlyRequested = new Set(reparseIds);
      const selectedIds = onlyIds ? new Set(onlyIds) : null;
      const toParse = recipe.ingredientDetails.filter((detail) =>
        (!selectedIds || selectedIds.has(detail.id)) &&
        (detail.status !== "confirmed" || explicitlyRequested.has(detail.id)),
      );
      return Promise.all(toParse.map(async (detail) => ({
        ...await ingredientParser(detail.sourceText),
        id: detail.id,
        sourceText: detail.sourceText,
        status: "needs-review" as const,
      })));
    },

    async saveIngredientParses({ recipeId, ingredients, reparseIds = [] }) {
      const recipe = requireRecipe(await store.findById(recipeId));
      const currentById = new Map(recipe.ingredientDetails.map((item) => [item.id, item]));
      const explicitlyReparsed = new Set(reparseIds);
      const receivedIds = new Set<string>();
      const updates = new Map<string, IngredientDetails>();
      for (const item of ingredients) {
        if (!item || typeof item !== "object") {
          throw new Error("Ingredient parse review contains invalid or outdated data");
        }
        const current = currentById.get(item.id);
        if (
          typeof item.id !== "string" ||
          typeof item.sourceText !== "string" ||
          typeof item.ingredientPhrase !== "string" ||
          (item.amount !== null && typeof item.amount !== "number") ||
          (item.amountMax !== null && typeof item.amountMax !== "number") ||
          (item.amountText !== null && typeof item.amountText !== "string") ||
          (item.unit !== null && typeof item.unit !== "string") ||
          typeof item.status !== "string" ||
          !current ||
          receivedIds.has(item.id) ||
          current.sourceText !== item.sourceText ||
          (current.status === "confirmed" && !explicitlyReparsed.has(item.id)) ||
          (item.status !== "confirmed" && item.status !== "needs-review") ||
          !item.ingredientPhrase.trim() ||
          (item.amount !== null && (!Number.isFinite(item.amount) || item.amount < 0)) ||
          (item.amountMax !== null &&
            (!Number.isFinite(item.amountMax) ||
              item.amount === null ||
              item.amountMax < item.amount)) ||
          (item.amountText !== null && item.amountText.length > 200) ||
          (item.unit !== null && item.unit.length > 100) ||
          item.ingredientPhrase.length > 500
        ) {
          throw new Error("Ingredient parse review contains invalid or outdated data");
        }
        receivedIds.add(item.id);
        updates.set(item.id, { ...item });
      }

      const ingredientDetails = recipe.ingredientDetails.map((item) =>
        updates.get(item.id) ?? item,
      );
      return requireRecipe(await store.update(recipeId, {
        ingredientDetails,
        updatedAt: new Date().toISOString(),
      }));
    },

    async setPreparationSteps({ recipeId, preparationSteps }) {
      requireRecipe(await store.findById(recipeId));
      const normalizedSteps = preparationSteps
        ? normalizePreparationSteps(preparationSteps)
        : null;
      if (
        normalizedSteps?.some((step) =>
          step.ingredients.some((item) => item.needsReview && !item.reviewed),
        )
      ) {
        throw new Error("Review ambiguous ingredient portions before saving");
      }
      const now = new Date().toISOString();
      return requireRecipe(
        await store.update(recipeId, {
          preparationSteps: normalizedSteps,
          updatedAt: now,
        }),
      );
    },

    async setPreparationStepIngredients({ recipeId, stepIndex, ingredients }) {
      const current = requireRecipe(await store.findById(recipeId));
      if (
        !current.preparationSteps ||
        !Number.isInteger(stepIndex) ||
        stepIndex < 0 ||
        stepIndex >= current.preparationSteps.length
      ) {
        throw new Error("Preparation step not found");
      }

      const normalizedSteps = normalizePreparationSteps(
        current.preparationSteps.map((step, index) =>
          index === stepIndex ? { ...step, ingredients } : step,
        ),
      );
      if (
        normalizedSteps[stepIndex].ingredients.some(
          (item) => item.needsReview && !item.reviewed,
        )
      ) {
        throw new Error("Review ambiguous ingredient portions before saving");
      }

      const now = new Date().toISOString();
      return requireRecipe(
        await store.update(recipeId, {
          preparationSteps: normalizedSteps,
          updatedAt: now,
        }),
      );
    },
  };
}
