import type {
  PreparationStep,
  PreparationStepIngredient,
  PreparationStepIngredientInput,
} from "./recipe-library";

export interface PreparationStepDraft {
  title: string;
  ingredients: PreparationStepIngredient[];
  method: string;
}

export function preparationStepIngredient(
  ingredient: PreparationStepIngredientInput,
): PreparationStepIngredient {
  if (typeof ingredient === "string") {
    return {
      text: ingredient,
      sourceText: null,
      needsReview: false,
      reviewed: false,
    };
  }
  return {
    text: ingredient.text,
    sourceText: ingredient.sourceText ?? null,
    needsReview: ingredient.needsReview ?? false,
    reviewed: ingredient.reviewed ?? false,
  };
}

export function preparationStepsToDrafts(
  steps: PreparationStep[],
): PreparationStepDraft[] {
  return steps.map((step) => ({
    title: step.title,
    ingredients: step.ingredients.map(preparationStepIngredient),
    method: step.method.join("\n"),
  }));
}

export function draftsToPreparationSteps(
  steps: PreparationStepDraft[],
): PreparationStep[] {
  return steps.map((step) => ({
    title: step.title.trim(),
    ingredients: step.ingredients
      .map((ingredient) => ({
        ...ingredient,
        text: ingredient.text.trim(),
        sourceText: ingredient.sourceText?.trim() || null,
      }))
      .filter((ingredient) => ingredient.text),
    method: step.method
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean),
  }));
}
