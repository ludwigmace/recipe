import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PreparationStepIngredientEditor } from "./preparation-step-ingredient-editor";

describe("PreparationStepIngredientEditor", () => {
  it("shows the source reference and requires confirmation for ambiguous portions", () => {
    const markup = renderToStaticMarkup(
      createElement(PreparationStepIngredientEditor, {
        ingredient: {
          text: "Portion needs review",
          sourceText: "2 tbsp olive oil, divided",
          needsReview: true,
          reviewed: false,
        },
        onChange: () => undefined,
        onRemove: () => undefined,
      }),
    );

    expect(markup).toContain("preparation-step-ingredient-edit is-review-required");
    expect(markup).toContain("From original: 2 tbsp olive oil, divided");
    expect(markup).toContain("I reviewed this ingredient portion");
    expect(markup).toContain('type="checkbox"');
  });

  it("removes the review highlight after the portion is reviewed", () => {
    const markup = renderToStaticMarkup(
      createElement(PreparationStepIngredientEditor, {
        ingredient: {
          text: "1 tbsp olive oil",
          sourceText: "2 tbsp olive oil, divided",
          needsReview: true,
          reviewed: true,
        },
        onChange: () => undefined,
        onRemove: () => undefined,
      }),
    );

    expect(markup).not.toContain("is-review-required");
  });
});
