import type { PreparationStepIngredient } from "@/lib/recipe-library";

export function PreparationStepIngredientLabel({
  ingredient,
}: {
  ingredient: PreparationStepIngredient;
}) {
  return (
    <>
      {ingredient.sourceText && ingredient.sourceText !== ingredient.text && (
        <small className="preparation-ingredient-source">
          From original: {ingredient.sourceText}
        </small>
      )}
      {ingredient.needsReview && !ingredient.reviewed && (
        <strong className="preparation-ingredient-review-needed">
          Review portion
        </strong>
      )}
    </>
  );
}
