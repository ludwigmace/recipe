"use client";

import { useActionState, useState } from "react";
import {
  generatePreparationStepsAction,
  generatePreparationStepIngredientsAction,
  removePreparationStepsAction,
  savePreparationStepsAction,
  savePreparationStepIngredientsAction,
} from "@/app/actions";
import type {
  PreparationStep,
  PreparationStepIngredient,
  Recipe,
} from "@/lib/recipe-library";
import type { ActionState } from "@/lib/action-state";
import {
  draftsToPreparationSteps,
  preparationStepsToDrafts,
  preparationStepIngredient,
  type PreparationStepDraft,
} from "@/lib/preparation-step-draft";
import { PreparationStepIngredientEditor } from "./preparation-step-ingredient-editor";
import { PreparationStepIngredientLabel } from "./preparation-step-ingredient-label";

export function RecipePreparationVersion({
  recipe,
  canEdit,
}: {
  recipe: Recipe;
  canEdit: boolean;
}) {
  const [selectedVersion, setSelectedVersion] = useState<"original" | "steps">("original");
  const [hasPreparationSteps, setHasPreparationSteps] = useState(
    recipe.preparationSteps !== null,
  );
  const [editing, setEditing] = useState(false);
  const [steps, setSteps] = useState<PreparationStepDraft[]>(
    recipe.preparationSteps ? preparationStepsToDrafts(recipe.preparationSteps) : [],
  );
  const [savedSteps, setSavedSteps] = useState<PreparationStep[] | null>(
    recipe.preparationSteps,
  );
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState("");
  const [generatedDraft, setGeneratedDraft] = useState(false);
  const [assigningStepIndex, setAssigningStepIndex] = useState<number | null>(null);
  const [assignmentDraft, setAssignmentDraft] = useState<PreparationStepIngredient[]>([]);
  const [assignmentGenerating, setAssignmentGenerating] = useState(false);
  const [assignmentSaving, setAssignmentSaving] = useState(false);
  const [assignmentError, setAssignmentError] = useState("");

  function beginManualEntry() {
    setSteps([{
      title: "Step 1",
      ingredients: [],
      method: "",
    }]);
    setGeneratedDraft(false);
    setGenerationError("");
    setEditing(true);
  }

  async function generateSteps() {
    if (
      hasPreparationSteps &&
      !window.confirm(
        "Re-extracting steps will replace this version and clear its ingredient assignments if you save. Continue?",
      )
    ) {
      return;
    }
    setGenerationError("");
    setGenerating(true);
    try {
      const result = await generatePreparationStepsAction({
        recipeId: recipe.id,
      });
      if (result.error || !result.steps) {
        setGenerationError(result.error ?? "Could not generate preparation steps.");
        return;
      }
      setSteps(preparationStepsToDrafts(result.steps));
      setGeneratedDraft(true);
      setEditing(true);
    } catch {
      setGenerationError("Could not generate preparation steps.");
    } finally {
      setGenerating(false);
    }
  }

  const [saveState, saveAction, saving] = useActionState<ActionState, FormData>(
    async (previous, formData) => {
      const result = await savePreparationStepsAction(previous, formData);
      if (result.message) {
        setSavedSteps(draftsToPreparationSteps(steps));
        setHasPreparationSteps(true);
        setEditing(false);
        setGeneratedDraft(false);
      }
      return result;
    },
    {},
  );

  const [removeState, removeAction, removing] = useActionState<ActionState, FormData>(
    async (previous, formData) => {
      const result = await removePreparationStepsAction(previous, formData);
      if (result.message) {
        setSavedSteps(null);
        setHasPreparationSteps(false);
        setSteps([]);
        setEditing(false);
        setGeneratedDraft(false);
      }
      return result;
    },
    {},
  );

  function updateStep(index: number, key: "title" | "method", value: string) {
    setSteps((current) =>
      current.map((step, stepIndex) =>
        stepIndex === index ? { ...step, [key]: value } : step,
      ),
    );
  }

  async function startIngredientAssignment(stepIndex: number) {
    setAssignmentError("");
    setAssigningStepIndex(stepIndex);
    setAssignmentDraft([]);
    setAssignmentGenerating(true);
    try {
      const result = await generatePreparationStepIngredientsAction({
        recipeId: recipe.id,
        stepIndex,
      });
      if (result.error || !result.ingredients) {
        setAssignmentError(result.error ?? "Could not assign ingredients to this step.");
        return;
      }
      setAssignmentDraft(result.ingredients);
    } catch {
      setAssignmentError("Could not assign ingredients to this step.");
    } finally {
      setAssignmentGenerating(false);
    }
  }

  function addAssignmentIngredient(sourceText: string) {
    setAssignmentDraft((current) => {
      if (current.some((ingredient) => ingredient.sourceText === sourceText)) {
        return current;
      }
      return [
        ...current,
        {
          text: sourceText,
          sourceText,
          needsReview: /\b(?:divided|reserve(?:d)?|remaining|set aside)\b/i.test(sourceText),
          reviewed: false,
        },
      ];
    });
  }

  function updateAssignmentIngredient(
    ingredientIndex: number,
    changes: Partial<Pick<PreparationStepIngredient, "text" | "reviewed">>,
  ) {
    setAssignmentDraft((current) =>
      current.map((ingredient, index) =>
        index === ingredientIndex
          ? {
              ...ingredient,
              ...changes,
              ...(changes.text !== undefined &&
                ingredient.needsReview &&
                changes.reviewed === undefined && {
                  reviewed: false,
                }),
            }
          : ingredient,
      ),
    );
  }

  async function saveIngredientAssignments() {
    if (assigningStepIndex === null) return;
    setAssignmentError("");
    setAssignmentSaving(true);
    const formData = new FormData();
    formData.set("recipeId", recipe.id);
    formData.set("stepIndex", String(assigningStepIndex));
    formData.set("ingredientAssignments", JSON.stringify(assignmentDraft));
    try {
      const result = await savePreparationStepIngredientsAction({}, formData);
      if (result.error) {
        setAssignmentError(result.error);
        return;
      }
      setSavedSteps((current) =>
        current?.map((step, index) =>
          index === assigningStepIndex
            ? { ...step, ingredients: assignmentDraft }
            : step,
        ) ?? current,
      );
      setSteps((current) =>
        current.map((step, index) =>
          index === assigningStepIndex
            ? { ...step, ingredients: assignmentDraft }
            : step,
        ),
      );
      setAssigningStepIndex(null);
      setAssignmentDraft([]);
    } catch {
      setAssignmentError("Could not save ingredient assignments.");
    } finally {
      setAssignmentSaving(false);
    }
  }

  function cancelIngredientAssignment() {
    setAssigningStepIndex(null);
    setAssignmentDraft([]);
    setAssignmentError("");
  }

  function editSavedSteps() {
    setGeneratedDraft(false);
    setEditing(true);
  }

  function cancelStepEditing() {
    setGeneratedDraft(false);
    setEditing(false);
  }

  function moveStep(index: number, offset: number) {
    setSteps((current) => {
      const destination = index + offset;
      if (destination < 0 || destination >= current.length) return current;
      const reordered = [...current];
      [reordered[index], reordered[destination]] = [reordered[destination], reordered[index]];
      return reordered;
    });
  }

  return (
    <section className="recipe-versions" aria-label="Recipe versions">
      <div className="recipe-version-tabs" role="tablist" aria-label="Recipe version">
        <button
          type="button"
          role="tab"
          aria-selected={selectedVersion === "original"}
          className={selectedVersion === "original" ? "recipe-version-tab selected" : "recipe-version-tab"}
          onClick={() => setSelectedVersion("original")}
        >
          Original
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={selectedVersion === "steps"}
          className={selectedVersion === "steps" ? "recipe-version-tab selected" : "recipe-version-tab"}
          onClick={() => setSelectedVersion("steps")}
        >
          By preparation step
        </button>
      </div>

      {selectedVersion === "original" ? (
        <div className="recipe-detail-columns" role="tabpanel">
          <section aria-labelledby="ingredients-title">
            <h2 id="ingredients-title">Ingredients</h2>
            <ul>
              {recipe.ingredients.map((ingredient, index) => (
                <li key={`${index}-${ingredient}`}>{ingredient}</li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="method-title">
            <h2 id="method-title">Method</h2>
            <ol>
              {recipe.method.map((step, index) => (
                <li key={`${index}-${step}`}>{step}</li>
              ))}
            </ol>
          </section>
        </div>
      ) : (
        <div role="tabpanel" className="preparation-version-panel">
          {!hasPreparationSteps && !editing ? (
            <div className="preparation-empty">
              <p>This recipe doesn’t have a preparation-step version yet.</p>
              {canEdit && (
                <div className="preparation-version-actions">
                  <button className="button button-small" type="button" onClick={beginManualEntry}>
                    Build manually
                  </button>
                  <button
                    className="button button-small button-quiet"
                    type="button"
                    onClick={generateSteps}
                    disabled={generating}
                  >
                    {generating ? "Extracting…" : "Extract Prep Steps"}
                  </button>
                </div>
              )}
            </div>
          ) : editing ? (
            <div className="preparation-editor">
              <div>
                <h2>
                  {generatedDraft
                    ? "Review extracted steps"
                    : hasPreparationSteps
                      ? "Edit preparation steps"
                      : "Build preparation steps"}
                </h2>
                <p className="field-note">
                  {generatedDraft
                    ? "Review these steps, then save. Ingredient assignment happens separately."
                    : "Edit the instructions for each step. Ingredient assignment happens separately."}
                  {" "}The Original version stays unchanged.
                </p>
              </div>
              <form action={saveAction}>
                <input type="hidden" name="recipeId" value={recipe.id} />
                <input
                  type="hidden"
                  name="preparationSteps"
                  value={JSON.stringify(draftsToPreparationSteps(steps))}
                />
                <div className="preparation-step-editor-list">
                  {steps.map((step, index) => (
                    <fieldset className="preparation-step-editor" key={index}>
                      <legend>Preparation step {index + 1}</legend>
                      <label>
                        Step name
                        <input
                          value={step.title}
                          maxLength={100}
                          onChange={(event) => updateStep(index, "title", event.target.value)}
                          required
                        />
                      </label>
                      <label>
                        Instructions
                        <textarea
                          value={step.method}
                          onChange={(event) => updateStep(index, "method", event.target.value)}
                          placeholder="One instruction per line"
                          rows={4}
                          required
                        />
                      </label>
                      <div className="preparation-step-controls">
                        <button className="text-button" type="button" onClick={() => moveStep(index, -1)} disabled={index === 0}>
                          Move up
                        </button>
                        <button className="text-button" type="button" onClick={() => moveStep(index, 1)} disabled={index === steps.length - 1}>
                          Move down
                        </button>
                        <button
                          className="text-button"
                          type="button"
                          onClick={() => setSteps((current) => current.filter((_, i) => i !== index))}
                          disabled={steps.length === 1}
                        >
                          Remove step
                        </button>
                      </div>
                    </fieldset>
                  ))}
                </div>
                <div className="preparation-version-actions">
                  <button
                    className="button button-small button-quiet"
                    type="button"
                    onClick={() =>
                      setSteps((current) => [
                        ...current,
                        {
                          title: `Step ${current.length + 1}`,
                          ingredients: [],
                          method: "",
                        },
                      ])
                    }
                    disabled={steps.length >= 50}
                  >
                    Add a step
                  </button>
                  <button className="button button-small" type="submit" disabled={saving}>
                    {saving
                      ? "Saving…"
                      : generatedDraft
                        ? "Save extracted steps"
                        : "Save step version"}
                  </button>
                  <button className="text-button" type="button" onClick={cancelStepEditing}>
                    Cancel
                  </button>
                  <button
                    className="text-button"
                    type="button"
                    onClick={generateSteps}
                    disabled={generating}
                  >
                    {generating ? "Extracting…" : "Re-extract Prep Steps"}
                  </button>
                </div>
                {saveState.error && <p className="inline-error" role="alert">{saveState.error}</p>}
                {generationError && <p className="inline-error" role="alert">{generationError}</p>}
              </form>
              {canEdit && hasPreparationSteps && (
                <form action={removeAction}>
                  <input type="hidden" name="recipeId" value={recipe.id} />
                  <button className="text-button" type="submit" disabled={removing}>
                    {removing ? "Removing…" : "Remove step version"}
                  </button>
                  {removeState.error && <p className="inline-error" role="alert">{removeState.error}</p>}
                </form>
              )}
            </div>
          ) : (
            <div className="preparation-version-content">
              {canEdit && (
                <div className="preparation-version-actions">
                  <button className="button button-small button-quiet" type="button" onClick={editSavedSteps}>
                    Edit step version
                  </button>
                  <button
                    className="text-button"
                    type="button"
                    onClick={generateSteps}
                    disabled={generating}
                  >
                    {generating ? "Extracting…" : "Re-extract Prep Steps"}
                  </button>
                </div>
              )}
              {generationError && <p className="inline-error" role="alert">{generationError}</p>}
              {savedSteps?.map((step, index) => (
                <section className="preparation-step" key={`${index}-${step.title}`}>
                  <h2>{step.title}</h2>
                  <div className="preparation-step-content">
                    <div>
                      <h3>Ingredients</h3>
                      {step.ingredients.length > 0 ? (
                        <ul>
                          {step.ingredients.map((value, ingredientIndex) => {
                            const ingredient = preparationStepIngredient(value);
                            return (
                              <li key={`${ingredientIndex}-${ingredient.text}`}>
                                {ingredient.text}
                                <PreparationStepIngredientLabel ingredient={ingredient} />
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p className="field-note">No ingredients assigned yet.</p>
                      )}
                    </div>
                    <div>
                      <h3>Instructions</h3>
                      <ol>
                        {step.method.map((instruction, instructionIndex) => (
                          <li key={`${instructionIndex}-${instruction}`}>{instruction}</li>
                        ))}
                      </ol>
                    </div>
                  </div>
                  {canEdit && (
                    <div className="preparation-step-assignment">
                      {assigningStepIndex === index ? (
                        <div className="preparation-assignment-draft">
                          <h3>Review ingredient suggestions</h3>
                          <p className="field-note">
                            Suggestions are a draft and won’t be saved until you confirm them.
                          </p>
                          {assignmentGenerating ? (
                            <p className="field-note" role="status">Finding ingredients for this step…</p>
                          ) : (
                            <>
                              {assignmentDraft.length > 0 ? (
                                <div className="preparation-step-ingredient-editor">
                                  {assignmentDraft.map((ingredient, ingredientIndex) => (
                                    <PreparationStepIngredientEditor
                                      key={ingredientIndex}
                                      ingredient={ingredient}
                                      onChange={(changes) =>
                                        updateAssignmentIngredient(ingredientIndex, changes)
                                      }
                                      onRemove={() =>
                                        setAssignmentDraft((current) =>
                                          current.filter((_, itemIndex) => itemIndex !== ingredientIndex),
                                        )
                                      }
                                    />
                                  ))}
                                </div>
                              ) : (
                                <p className="field-note">
                                  No ingredients were suggested. Add them from the original list or cancel.
                                </p>
                              )}
                              <details className="preparation-ingredient-options">
                                <summary>Add an ingredient from Original</summary>
                                <div>
                                  {recipe.ingredients.map((ingredient, ingredientIndex) => (
                                    <button
                                      className="text-button"
                                      type="button"
                                      key={`${ingredientIndex}-${ingredient}`}
                                      disabled={assignmentDraft.some(
                                        (item) => item.sourceText === ingredient,
                                      )}
                                      onClick={() => addAssignmentIngredient(ingredient)}
                                    >
                                      + {ingredient}
                                    </button>
                                  ))}
                                </div>
                              </details>
                              <div className="preparation-version-actions">
                                <button
                                  className="button button-small"
                                  type="button"
                                  disabled={
                                    assignmentSaving ||
                                    assignmentDraft.some(
                                      (ingredient) => ingredient.needsReview && !ingredient.reviewed,
                                    )
                                  }
                                  onClick={saveIngredientAssignments}
                                >
                                  {assignmentSaving ? "Saving…" : "Save assignments"}
                                </button>
                                <button
                                  className="text-button"
                                  type="button"
                                  disabled={assignmentSaving}
                                  onClick={cancelIngredientAssignment}
                                >
                                  Cancel
                                </button>
                                <button
                                  className="text-button"
                                  type="button"
                                  disabled={assignmentGenerating || assignmentSaving}
                                  onClick={() => startIngredientAssignment(index)}
                                >
                                  Try again
                                </button>
                              </div>
                            </>
                          )}
                          {assignmentError && <p className="inline-error" role="alert">{assignmentError}</p>}
                        </div>
                      ) : (
                        <div>
                          <button
                            className="button button-small button-quiet"
                            type="button"
                            disabled={assigningStepIndex !== null || assignmentGenerating}
                            onClick={() => startIngredientAssignment(index)}
                          >
                            Assign Ingredients
                          </button>
                          {assignmentError && <p className="inline-error" role="alert">{assignmentError}</p>}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              ))}
            </div>
          )}
          {generationError && !editing && !hasPreparationSteps && (
            <p className="inline-error" role="alert">{generationError}</p>
          )}
        </div>
      )}
    </section>
  );
}
