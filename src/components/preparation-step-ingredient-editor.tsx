import type { PreparationStepIngredient } from "@/lib/recipe-library";
import { PreparationStepIngredientLabel } from "./preparation-step-ingredient-label";

export function PreparationStepIngredientEditor({
  ingredient,
  onChange,
  onRemove,
}: {
  ingredient: PreparationStepIngredient;
  onChange: (changes: Partial<Pick<PreparationStepIngredient, "text" | "reviewed">>) => void;
  onRemove: () => void;
}) {
  const needsReview = ingredient.needsReview && !ingredient.reviewed;

  return (
    <div
      className={`preparation-step-ingredient-edit${needsReview ? " is-review-required" : ""}`}
    >
      <label>
        Ingredient
        <input
          value={ingredient.text}
          maxLength={500}
          onChange={(event) => onChange({ text: event.target.value })}
        />
      </label>
      <PreparationStepIngredientLabel ingredient={ingredient} />
      {ingredient.needsReview && (
        <label className="preparation-ingredient-review">
          <input
            type="checkbox"
            checked={ingredient.reviewed}
            onChange={(event) => onChange({ reviewed: event.target.checked })}
          />
          I reviewed this ingredient portion
        </label>
      )}
      <button className="text-button" type="button" onClick={onRemove}>
        Remove ingredient
      </button>
    </div>
  );
}
