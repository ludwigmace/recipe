"use client";

import { useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  previewIngredientParsesAction,
  saveIngredientParsesAction,
} from "@/app/actions";
import {
  formatAmountInput,
  hasCleanIngredientParse,
  parseAmountInput,
} from "@/lib/ingredient-parser";
import type { IngredientDetails, Recipe } from "@/lib/recipe-library";

function amountLabel(ingredient: IngredientDetails): string {
  if (ingredient.amountText) return ingredient.amountText;
  if (ingredient.amount === null) return "";
  return formatAmountInput({
    amount: ingredient.amount,
    amountMax: ingredient.amountMax,
    amountText: null,
  });
}

function statusLabel(status: IngredientDetails["status"]): string {
  if (status === "confirmed") return "Confirmed";
  if (status === "needs-review") return "Needs review";
  return "Not parsed";
}

function structuredLabel(ingredient: IngredientDetails): string {
  return [amountLabel(ingredient), ingredient.unit, ingredient.ingredientPhrase]
    .filter(Boolean)
    .join(" ");
}

export function RecipeIngredients({
  recipe,
  canEdit,
}: {
  recipe: Recipe;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [review, setReview] = useState<IngredientDetails[] | null>(null);
  const [reparseIds, setReparseIds] = useState<string[]>([]);
  const [amountInputs, setAmountInputs] = useState<Record<string, string>>({});
  const [previewError, setPreviewError] = useState("");
  const [previewing, setPreviewing] = useState(false);
  const [saveState, saveAction, saving] = useActionState(
    async (previous: { error?: string; message?: string }, formData: FormData) => {
      const result = await saveIngredientParsesAction(previous, formData);
      if (result.message) {
        setReview(null);
        setReparseIds([]);
        setAmountInputs({});
        router.refresh();
      }
      return result;
    },
    {},
  );

  const reviewById = useMemo(
    () => new Map((review ?? []).map((line) => [line.id, line])),
    [review],
  );
  const amountIsInvalid = (id: string) =>
    parseAmountInput(amountInputs[id] ?? "") === null;

  function setReviewLines(lines: IngredientDetails[], ids: string[] = []) {
    setReview(lines);
    setReparseIds(ids);
    setAmountInputs(Object.fromEntries(
      lines.map((line) => [line.id, formatAmountInput(line)]),
    ));
  }

  async function preview(ids?: string[]) {
    setPreviewError("");
    setPreviewing(true);
    try {
      const result = await previewIngredientParsesAction({
        recipeId: recipe.id,
        ...(ids ? { onlyIds: ids, reparseIds: ids } : {}),
      });
      if (result.error) {
        setPreviewError(result.error);
        return;
      }
      if (!result.ingredients?.length) {
        setPreviewError("All ingredient lines are already confirmed.");
        return;
      }
      setReviewLines(result.ingredients, ids ?? []);
    } catch {
      setPreviewError("Could not parse recipe ingredients.");
    } finally {
      setPreviewing(false);
    }
  }

  function editLine(line: IngredientDetails) {
    setPreviewError("");
    if (line.status === "not-parsed") {
      void preview([line.id]);
      return;
    }
    setReviewLines([line], line.status === "confirmed" ? [line.id] : []);
  }

  function updateLine(id: string, changes: Partial<IngredientDetails>) {
    setReview((current) => current?.map((line) =>
      line.id === id
        ? { ...line, ...changes, status: changes.status ?? "confirmed" }
        : line,
    ) ?? null);
  }

  function updateAmount(id: string, value: string) {
    setAmountInputs((current) => ({ ...current, [id]: value }));
    const parsed = parseAmountInput(value);
    if (parsed) updateLine(id, parsed);
  }

  function confirmAll(confirmed: boolean) {
    setReview((current) => current?.map((line) => ({
      ...line,
      status: confirmed ? "confirmed" : "needs-review",
    })) ?? null);
  }

  function confirmCleanParses() {
    setReview((current) => current?.map((line) => ({
      ...line,
      status: hasCleanIngredientParse(line) ? "confirmed" : "needs-review",
    })) ?? null);
  }

  function toggleEditing() {
    setEditing((current) => !current);
    setReview(null);
    setReparseIds([]);
    setAmountInputs({});
    setPreviewError("");
  }

  const confirmedCount = review?.filter((line) => line.status === "confirmed").length ?? 0;
  const invalidAmounts = (review ?? []).some((line) => amountIsInvalid(line.id));

  return (
    <section className="recipe-ingredients" aria-labelledby="ingredients-title">
      <div className="recipe-ingredients-heading">
        <h2 id="ingredients-title">Ingredients</h2>
        {canEdit && (
          <button
            className="button button-small button-quiet"
            type="button"
            onClick={toggleEditing}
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
                ? structuredLabel(ingredient)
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
              onClick={() => void preview()}
              disabled={previewing || review !== null}
            >
              {previewing ? "Parsing…" : "Parse ingredients"}
            </button>
          </div>

          {review ? (
            <form className="ingredient-review" action={saveAction}>
              <input type="hidden" name="recipeId" value={recipe.id} />
              <input type="hidden" name="ingredients" value={JSON.stringify(review)} />
              <input type="hidden" name="reparseIds" value={JSON.stringify(reparseIds)} />
              <div className="ingredient-review-heading">
                <div>
                  <h3>Review ingredients</h3>
                  <p className="field-note">
                    Edit the amount, unit, or ingredient. Nothing is saved until you choose Save.
                  </p>
                </div>
                <span className="ingredient-review-count" role="status">
                  {confirmedCount} of {review.length} confirmed
                </span>
              </div>
              <div className="ingredient-review-bulk-actions">
                <button type="button" className="text-button" onClick={confirmCleanParses}>
                  Confirm clean parses
                </button>
                <button type="button" className="text-button" onClick={() => confirmAll(true)}>
                  Confirm all
                </button>
                <button type="button" className="text-button" onClick={() => confirmAll(false)}>
                  Clear confirmations
                </button>
              </div>
              <div className="ingredient-review-table" role="group" aria-label="Ingredient parse review">
                <div className="ingredient-review-columns" aria-hidden="true">
                  <span>Amount</span>
                  <span>Unit</span>
                  <span>Ingredient</span>
                  <span>Confirm</span>
                </div>
                {recipe.ingredientDetails.map((original) => {
                  const line = reviewById.get(original.id);
                  if (!line) return (
                    <div className="ingredient-review-context" key={original.id}>
                      <span>
                        {original.status === "confirmed" ? structuredLabel(original) : original.sourceText}
                      </span>
                      <span className={`ingredient-status-pill ingredient-status-${original.status}`}>
                        {statusLabel(original.status)}
                      </span>
                    </div>
                  );
                  return (
                    <fieldset className="ingredient-review-row" key={line.id}>
                      <legend>{line.sourceText}</legend>
                      <label>
                        <span className="sr-only">Amount for {line.sourceText}</span>
                        <input
                          type="text"
                          inputMode="text"
                          value={amountInputs[line.id] ?? ""}
                          onChange={(event) => updateAmount(line.id, event.target.value)}
                          aria-label={`Amount for ${line.sourceText}`}
                          aria-invalid={amountIsInvalid(line.id)}
                          placeholder="e.g. 1 1/2 or to taste"
                        />
                      </label>
                      <label>
                        <span className="sr-only">Unit for {line.sourceText}</span>
                        <input
                          value={line.unit ?? ""}
                          onChange={(event) => updateLine(
                            line.id,
                            { unit: event.target.value || null },
                          )}
                          aria-label={`Unit for ${line.sourceText}`}
                          placeholder="cups"
                        />
                      </label>
                      <label>
                        <span className="sr-only">Ingredient for {line.sourceText}</span>
                        <input
                          value={line.ingredientPhrase}
                          onChange={(event) => updateLine(
                            line.id,
                            { ingredientPhrase: event.target.value },
                          )}
                          aria-label={`Ingredient for ${line.sourceText}`}
                          placeholder="Ingredient"
                        />
                      </label>
                      <label className="ingredient-row-confirm">
                        <input
                          type="checkbox"
                          checked={line.status === "confirmed"}
                          onChange={(event) => setReview((current) => current?.map((item) =>
                            item.id === line.id
                              ? {
                                  ...item,
                                  status: event.target.checked ? "confirmed" : "needs-review",
                                }
                              : item,
                          ) ?? null)}
                          aria-label={`Confirm interpretation of ${line.sourceText}`}
                        />
                        <span className="sr-only">Confirm</span>
                      </label>
                      {amountIsInvalid(line.id) && (
                        <span className="ingredient-amount-error" role="alert">
                          Enter a number, fraction, range, or text amount.
                        </span>
                      )}
                      {line.status !== "confirmed" && (
                        <span className="ingredient-inline-status">Needs review</span>
                      )}
                    </fieldset>
                  );
                })}
              </div>
              <div className="editor-actions">
                <button
                  className="button button-small"
                  type="submit"
                  disabled={saving || invalidAmounts}
                >
                  {saving ? "Saving…" : "Save ingredient parses"}
                </button>
                <button
                  className="text-button"
                  type="button"
                  onClick={() => {
                    setReview(null);
                    setReparseIds([]);
                    setAmountInputs({});
                  }}
                >
                  Cancel
                </button>
              </div>
              {saveState.error && <p className="inline-error" role="alert">{saveState.error}</p>}
            </form>
          ) : (
            <ul className="ingredient-status-list">
              {recipe.ingredientDetails.map((ingredient) => (
                <li key={ingredient.id} className="ingredient-status-item">
                  <div className="ingredient-status-content">
                    <span className={`ingredient-status-pill ingredient-status-${ingredient.status}`}>
                      {statusLabel(ingredient.status)}
                    </span>
                    <span className={ingredient.status === "confirmed" ? "ingredient-structured" : undefined}>
                      {ingredient.status === "confirmed"
                        ? structuredLabel(ingredient)
                        : ingredient.sourceText}
                    </span>
                    {ingredient.status !== "not-parsed" && (
                      <details className="ingredient-original">
                        <summary>Original wording</summary>
                        <span>{ingredient.sourceText}</span>
                      </details>
                    )}
                  </div>
                  <div className="ingredient-row-actions">
                    <button
                      className="text-button ingredient-reparse"
                      type="button"
                      onClick={() => editLine(ingredient)}
                    >
                      Edit
                    </button>
                    {ingredient.status === "confirmed" && (
                      <button
                        className="text-button ingredient-reparse"
                        type="button"
                        onClick={() => void preview([ingredient.id])}
                        disabled={previewing}
                      >
                        Reparse
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {previewError && <p className="inline-error" role="alert">{previewError}</p>}
        </div>
      )}
    </section>
  );
}
