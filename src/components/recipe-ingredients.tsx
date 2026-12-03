"use client";

import { useActionState, useEffect, useState } from "react";
import {
  previewIngredientParsesAction,
  saveIngredientParsesAction,
} from "@/app/actions";
import type { IngredientDetails, Recipe } from "@/lib/recipe-library";

function amountLabel(ingredient: IngredientDetails): string {
  if (ingredient.amountText) return ingredient.amountText;
  if (ingredient.amount === null) return "";
  return ingredient.amountMax === null
    ? String(ingredient.amount)
    : `${ingredient.amount}–${ingredient.amountMax}`;
}

function statusLabel(status: IngredientDetails["status"]): string {
  if (status === "confirmed") return "Confirmed";
  if (status === "needs-review") return "Needs review";
  return "Not parsed";
}

export function RecipeIngredients({
  recipe,
  canEdit,
}: {
  recipe: Recipe;
  canEdit: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [review, setReview] = useState<IngredientDetails[] | null>(null);
  const [reparseIds, setReparseIds] = useState<string[]>([]);
  const [previewError, setPreviewError] = useState("");
  const [saveState, saveAction, saving] = useActionState(saveIngredientParsesAction, {});

  useEffect(() => {
    if (saveState.message) window.location.reload();
  }, [saveState.message]);

  async function preview(reparseIds?: string[]) {
    setPreviewError("");
    const result = await previewIngredientParsesAction({
      recipeId: recipe.id,
      reparseIds,
    });
    if (result.error) {
      setPreviewError(result.error);
      return;
    }
    if (!result.ingredients?.length) {
      setPreviewError("All ingredient lines are already confirmed.");
      return;
    }
    setReparseIds(reparseIds ?? []);
    setReview(result.ingredients);
  }

  function updateLine(id: string, changes: Partial<IngredientDetails>) {
    setReview((current) => current?.map((line) =>
      line.id === id ? { ...line, ...changes } : line,
    ) ?? null);
  }

  return (
    <section className="recipe-ingredients" aria-labelledby="ingredients-title">
      <div className="recipe-ingredients-heading">
        <h2 id="ingredients-title">Ingredients</h2>
        {canEdit && (
          <button
            className="button button-small button-quiet"
            type="button"
            onClick={() => {
              setEditing((current) => !current);
              setReview(null);
              setPreviewError("");
            }}
          >
            {editing ? "Done editing" : "Edit ingredients"}
          </button>
        )}
      </div>
      {!editing ? (
        <ul className="ingredient-reading-list">
          {recipe.ingredientDetails.map((ingredient) => (
            <li key={ingredient.id}>
              {ingredient.status === "confirmed"
                ? [amountLabel(ingredient), ingredient.unit, ingredient.ingredientPhrase]
                    .filter(Boolean)
                    .join(" ")
                : ingredient.sourceText}
            </li>
          ))}
        </ul>
      ) : (
        <div className="ingredient-edit-surface">
          <div className="ingredient-edit-actions">
            <p className="field-note">
              Review parsing status and use Parse or Reparse to review suggested ingredient details.
            </p>
            <button
              className="button button-small button-quiet"
              type="button"
              onClick={() => preview()}
            >
              Parse ingredients
            </button>
          </div>
          <ul className="ingredient-status-list">
            {recipe.ingredientDetails.map((ingredient) => (
              <li key={ingredient.id} className="ingredient-status-item">
                <div className="ingredient-status-content">
                  <span className={`ingredient-status-pill ingredient-status-${ingredient.status}`}>
                    {statusLabel(ingredient.status)}
                  </span>
                  {ingredient.status === "confirmed" ? (
                    <span className="ingredient-structured">
                      {[amountLabel(ingredient), ingredient.unit, ingredient.ingredientPhrase]
                        .filter(Boolean)
                        .join(" ")}
                    </span>
                  ) : (
                    <span>{ingredient.sourceText}</span>
                  )}
                  <details className="ingredient-original">
                    <summary>Original wording</summary>
                    <span>{ingredient.sourceText}</span>
                  </details>
                </div>
                {canEdit && ingredient.status === "confirmed" && (
                  <button
                    className="text-button ingredient-reparse"
                    type="button"
                    onClick={() => preview([ingredient.id])}
                  >
                    Reparse
                  </button>
                )}
              </li>
            ))}
          </ul>

          {previewError && <p className="inline-error" role="alert">{previewError}</p>}

          {review && (
            <form className="ingredient-review" action={saveAction}>
              <input type="hidden" name="recipeId" value={recipe.id} />
              <input type="hidden" name="ingredients" value={JSON.stringify(review)} />
              <input type="hidden" name="reparseIds" value={JSON.stringify(reparseIds)} />
              <div>
                <h3>Review ingredient parsing</h3>
                <p className="field-note">
                  Suggestions are not saved until you choose Save. Confirm only interpretations you trust.
                </p>
              </div>
              {review.map((line) => (
                <fieldset className="ingredient-review-row" key={line.id}>
                  <legend>Original: {line.sourceText}</legend>
                  <div className="ingredient-review-fields">
                    <label>
                      Amount
                      <input
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        value={line.amount === null ? "" : String(line.amount)}
                        onChange={(event) => updateLine(
                          line.id,
                          { amount: event.target.value === "" ? null : Number(event.target.value) },
                        )}
                        aria-label={`Amount for ${line.sourceText}`}
                      />
                    </label>
                    <label>
                      Maximum amount <span className="field-note">Optional range end</span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        value={line.amountMax === null ? "" : String(line.amountMax)}
                        onChange={(event) => updateLine(
                          line.id,
                          { amountMax: event.target.value === "" ? null : Number(event.target.value) },
                        )}
                        aria-label={`Maximum amount for ${line.sourceText}`}
                      />
                    </label>
                    <label>
                      Qualitative amount <span className="field-note">Optional, e.g. “to taste”</span>
                      <input
                        value={line.amountText ?? ""}
                        onChange={(event) => updateLine(
                          line.id,
                          { amountText: event.target.value || null },
                        )}
                        aria-label={`Qualitative amount for ${line.sourceText}`}
                      />
                    </label>
                    <label>
                      Unit <span className="field-note">Keep wording as written</span>
                      <input
                        value={line.unit ?? ""}
                        onChange={(event) => updateLine(line.id, { unit: event.target.value || null })}
                        aria-label={`Unit for ${line.sourceText}`}
                      />
                    </label>
                    <label className="ingredient-phrase-field">
                      Ingredient phrase
                      <input
                        value={line.ingredientPhrase}
                        onChange={(event) => updateLine(line.id, { ingredientPhrase: event.target.value })}
                        aria-label={`Ingredient phrase for ${line.sourceText}`}
                      />
                    </label>
                  </div>
                  <label className="ingredient-confirm-choice">
                    <input
                      type="checkbox"
                      checked={line.status === "confirmed"}
                      onChange={(event) => updateLine(
                        line.id,
                        { status: event.target.checked ? "confirmed" : "needs-review" },
                      )}
                    />
                    Confirm this interpretation
                  </label>
                </fieldset>
              ))}
              <div className="editor-actions">
                <button className="button button-small" type="submit" disabled={saving}>
                  {saving ? "Saving…" : "Save ingredient parses"}
                </button>
                <button className="text-button" type="button" onClick={() => setReview(null)}>
                  Cancel
                </button>
              </div>
              {saveState.error && <p className="inline-error" role="alert">{saveState.error}</p>}
            </form>
          )}
        </div>
      )}
    </section>
  );
}
