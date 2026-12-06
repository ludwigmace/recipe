"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  createRecipeLibrary,
  normalizePreparationSteps,
  type PreparationStep,
  type PreparationStepIngredient,
  type IngredientDetails,
  type Recipe,
} from "@/lib/recipe-library";
import {
  createLlmPreparationStepGenerator,
  createLlmPreparationStepIngredientAssigner,
  LlmPreparationStepError,
} from "@/lib/llm-recipe-extractor";
import type { ActionState, ExistingRecipeSummary } from "@/lib/action-state";
import { createAuthService } from "@/lib/auth";
import { getAvailableBadges, setAvailableBadges } from "@/lib/app-settings";
import { getDatabase } from "@/lib/database";
import { createSqliteRecipeStore } from "@/lib/sqlite-recipe-store";
import { currentUser, endSession, startSession } from "@/lib/session";

function field(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "").trim();
}

function rawField(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "");
}

function lines(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function selectedBadges(formData: FormData): string[] {
  return [...new Set(
    formData.getAll("badge")
      .map((badge) => String(badge).trim().toLowerCase())
      .filter(Boolean),
  )];
}

function safeNextPath(value: string): string {
  try {
    const url = new URL(value, "http://reciperepo.local");
    if (url.origin !== "http://reciperepo.local") return "/";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/";
  }
}

function library() {
  return createRecipeLibrary(createSqliteRecipeStore(getDatabase()));
}

export async function previewIngredientParsesAction(input: {
  recipeId: string;
  reparseIds?: string[];
  onlyIds?: string[];
}): Promise<{ ingredients?: IngredientDetails[]; error?: string }> {
  if (!(await currentUser())) {
    return { error: "Sign in before parsing recipe ingredients." };
  }
  try {
    const ingredients = await library().previewIngredientParses(input);
    return { ingredients };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Could not parse recipe ingredients.",
    };
  }
}

export async function saveIngredientParsesAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!(await currentUser())) {
    return { error: "Sign in before saving parsed ingredients." };
  }
  const recipeId = field(formData, "recipeId");
  try {
    const ingredients = JSON.parse(field(formData, "ingredients")) as IngredientDetails[];
    const reparseIds = JSON.parse(field(formData, "reparseIds") || "[]") as string[];
    if (!Array.isArray(reparseIds) || !reparseIds.every((id) => typeof id === "string")) {
      return { error: "Ingredient parse review contains invalid reparse data." };
    }
    await library().saveIngredientParses({ recipeId, ingredients, reparseIds });
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Could not save parsed ingredients.",
    };
  }
  revalidatePath(`/recipes/${encodeURIComponent(recipeId)}`);
  return { message: "Ingredient parses saved." };
}

export async function signInAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const username = field(formData, "username");
  const password = rawField(formData, "password");
  const user = createAuthService(getDatabase()).authenticate(username, password);
  if (!user) {
    return { error: "The username or password is incorrect, or sign-in is temporarily locked." };
  }
  await startSession(user.id);
  redirect(safeNextPath(field(formData, "next")));
}

export async function signUpAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const username = field(formData, "username");
  const email = field(formData, "email");
  const password = rawField(formData, "password");
  try {
    const user = createAuthService(getDatabase()).register(username, email, password);
    await startSession(user.id);
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Could not create your account.",
    };
  }
  redirect(safeNextPath(field(formData, "next")));
}

export async function signOutAction(): Promise<void> {
  await endSession();
  redirect("/");
}

export async function updateAvailableBadgesAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!(await currentUser())) return { error: "Sign in before changing recipe badges." };
  const availableBadges = lines(field(formData, "badges"))
    .map((badge) => badge.toLowerCase())
    .filter((badge, index, all) => all.indexOf(badge) === index);
  if (availableBadges.length > 40) return { error: "Use at most 40 badges." };
  if (availableBadges.some((badge) => badge.length > 32)) {
    return { error: "Each badge must be 32 characters or fewer." };
  }
  setAvailableBadges(getDatabase(), availableBadges);
  revalidatePath("/");
  revalidatePath("/settings");
  return { message: "Available badges updated." };
}

export async function saveRecipeAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await currentUser();
  if (!user) return { error: "Sign in before saving a recipe." };

  const badges = selectedBadges(formData);
  const allowedBadges = new Set(getAvailableBadges(getDatabase()));
  if (!badges.every((badge) => allowedBadges.has(badge))) {
    return { error: "Choose badges from the available list in Settings." };
  }

  let saved: Recipe;
  try {
    const result = await library().save({
      actorId: user.id,
      title: field(formData, "title"),
      ingredients: lines(field(formData, "ingredients")),
      method: lines(field(formData, "method")),
      sourceUrl: field(formData, "sourceUrl") || null,
      badges,
    });
    if (result.wasDuplicate) {
      revalidatePath("/");
      return {
        existingRecipe: {
          id: result.recipe.id,
          title: result.recipe.title,
          archived: false,
        },
      };
    }
    saved = result.recipe;
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not save the recipe." };
  }
  revalidatePath("/");
  redirect(`/#recipe-${saved.id}`);
}

export async function updateRecipeBadgesAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!(await currentUser())) return { error: "Sign in before updating recipe badges." };
  const recipeId = field(formData, "recipeId");
  const badges = selectedBadges(formData);
  const recipeLibrary = library();

  try {
    const current = await recipeLibrary.findById({
      recipeId,
    });
    if (!current) return { error: "Recipe not found." };
    const allowed = new Set([...getAvailableBadges(getDatabase()), ...current.badges]);
    if (!badges.every((badge) => allowed.has(badge))) {
      return { error: "Choose badges from the available list in Settings." };
    }
    await recipeLibrary.setBadges({
      recipeId,
      badges,
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not update recipe badges." };
  }

  revalidatePath("/");
  revalidatePath(`/recipes/${encodeURIComponent(recipeId)}`);
  return { message: "Recipe badges updated." };
}

export async function findRecipeBySourceAction(
  sourceUrl: string,
): Promise<ExistingRecipeSummary | null> {
  if (!(await currentUser())) return null;
  const recipe = await library().findBySource({
    sourceUrl,
  });
  return recipe
    ? {
        id: recipe.id,
        title: recipe.title,
        archived: recipe.archivedAt !== null,
      }
    : null;
}

export async function editRecipeAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!(await currentUser())) return { error: "Sign in before editing a recipe." };
  const recipeId = field(formData, "recipeId");
  const badges = selectedBadges(formData);
  const allowedBadges = new Set(getAvailableBadges(getDatabase()));
  if (!badges.every((badge) => allowedBadges.has(badge))) {
    return { error: "Choose badges from the available list in Settings." };
  }

  try {
    await library().edit({
      recipeId,
      title: field(formData, "title"),
      ingredients: lines(field(formData, "ingredients")),
      method: lines(field(formData, "method")),
      badges,
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not update the recipe." };
  }
  revalidatePath("/");
  revalidatePath(`/recipes/${encodeURIComponent(recipeId)}`);
  return { message: "Recipe updated." };
}

export async function savePreparationStepsAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!(await currentUser())) {
    return { error: "Sign in before saving preparation steps." };
  }

  const recipeId = field(formData, "recipeId");
  try {
    const preparationSteps = JSON.parse(
      field(formData, "preparationSteps"),
    ) as PreparationStep[];
    await library().setPreparationSteps({
      recipeId,
      preparationSteps,
    });
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Could not save preparation steps.",
    };
  }
  revalidatePath(`/recipes/${encodeURIComponent(recipeId)}`);
  return { message: "Preparation steps saved." };
}

export async function generatePreparationStepIngredientsAction(input: {
  recipeId: string;
  stepIndex: number;
}): Promise<{ ingredients?: PreparationStepIngredient[]; error?: string }> {
  if (!(await currentUser())) {
    return { error: "Sign in before assigning ingredients." };
  }

  try {
    const recipe = await library().findById({ recipeId: input.recipeId });
    if (!recipe) return { error: "Recipe not found." };
    const steps = recipe.preparationSteps;
    if (
      !steps ||
      !Number.isInteger(input.stepIndex) ||
      input.stepIndex < 0 ||
      input.stepIndex >= steps.length
    ) {
      return { error: "Preparation step not found." };
    }
    const step = steps[input.stepIndex];
    const otherSteps = steps.filter((_, index) => index !== input.stepIndex);
    const ingredients = await createLlmPreparationStepIngredientAssigner()(
      recipe,
      step,
      otherSteps,
    );
    return { ingredients };
  } catch (error) {
    if (error instanceof LlmPreparationStepError) {
      console.error(
        `[recipe-preparation] ingredient assignment failed: ${error.name} ` +
          `(stage=${error.stage}): ${error.message}` +
          (error.status === undefined ? "" : ` [status=${error.status}]`) +
          (error.cause instanceof Error ? ` [cause=${error.cause.name}]` : ""),
      );
    } else {
      console.error(
        `[recipe-preparation] ingredient assignment failed: ${
          error instanceof Error ? error.name : "Unknown error"
        }`,
      );
    }
    return {
      error: error instanceof Error
        ? error.message
        : "Could not assign ingredients to this step.",
    };
  }
}

export async function savePreparationStepIngredientsAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!(await currentUser())) {
    return { error: "Sign in before saving ingredient assignments." };
  }
  const recipeId = field(formData, "recipeId");
  const rawStepIndex = field(formData, "stepIndex");
  if (!/^\d+$/.test(rawStepIndex)) {
    return { error: "Preparation step not found." };
  }
  const stepIndex = Number(rawStepIndex);
  let ingredients: PreparationStepIngredient[];
  try {
    ingredients = JSON.parse(
      field(formData, "ingredientAssignments"),
    ) as PreparationStepIngredient[];
    await library().setPreparationStepIngredients({
      recipeId,
      stepIndex,
      ingredients,
    });
  } catch (error) {
    return {
      error: error instanceof Error
        ? error.message
        : "Could not save ingredient assignments.",
    };
  }
  revalidatePath(`/recipes/${encodeURIComponent(recipeId)}`);
  return { message: "Ingredient assignments saved." };
}

export async function generatePreparationStepsAction(input: {
  recipeId: string;
}): Promise<{ steps?: PreparationStep[]; error?: string }> {
  if (!(await currentUser())) {
    return { error: "Sign in before generating preparation steps." };
  }

  try {
    const recipe = await library().findById({
      recipeId: input.recipeId,
    });
    if (!recipe) return { error: "Recipe not found." };
    const steps = normalizePreparationSteps(
      await createLlmPreparationStepGenerator()(recipe),
    );
    return { steps };
  } catch (error) {
    if (error instanceof LlmPreparationStepError) {
      console.error(
        `[recipe-preparation] generation failed: ${error.name} ` +
          `(stage=${error.stage}): ${error.message}` +
          (error.status === undefined ? "" : ` [status=${error.status}]`) +
          (error.cause instanceof Error ? ` [cause=${error.cause.name}]` : ""),
      );
    } else {
      console.error(
        `[recipe-preparation] generation failed: ${
          error instanceof Error ? error.name : "Unknown error"
        }`,
      );
    }
    return {
      error: error instanceof Error
        ? error.message
        : "Could not generate preparation steps.",
    };
  }
}

export async function removePreparationStepsAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!(await currentUser())) {
    return { error: "Sign in before removing preparation steps." };
  }
  const recipeId = field(formData, "recipeId");
  try {
    await library().setPreparationSteps({
      recipeId,
      preparationSteps: null,
    });
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Could not remove preparation steps.",
    };
  }
  revalidatePath(`/recipes/${encodeURIComponent(recipeId)}`);
  return { message: "Preparation-step version removed." };
}

export async function archiveRecipeAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!(await currentUser())) return { error: "Sign in before archiving a recipe." };
  try {
    await library().archive({
      recipeId: field(formData, "recipeId"),
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not archive the recipe." };
  }
  revalidatePath("/");
  return { message: "Recipe archived. It can be restored later." };
}

export async function restoreRecipeAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!(await currentUser())) return { error: "Sign in before restoring a recipe." };
  try {
    await library().restore({
      recipeId: field(formData, "recipeId"),
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not restore the recipe." };
  }
  revalidatePath("/");
  return { message: "Recipe restored." };
}
