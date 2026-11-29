import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PreparationStepIngredientLabel } from "./preparation-step-ingredient-label";

describe("PreparationStepIngredientLabel", () => {
  it("shows the per-step portion, original ingredient reference, and review warning", () => {
    const markup = renderToStaticMarkup(
      createElement(PreparationStepIngredientLabel, {
        ingredient: {
          text: "Portion needs review",
          sourceText: "2 tbsp olive oil, divided",
          needsReview: true,
          reviewed: false,
        },
      }),
    );

    expect(markup).toContain("From original: 2 tbsp olive oil, divided");
    expect(markup).toContain("Review portion");
  });

  it("omits a redundant source badge when the display text is the original", () => {
    const markup = renderToStaticMarkup(
      createElement(PreparationStepIngredientLabel, {
        ingredient: {
          text: "1 cup flour",
          sourceText: "1 cup flour",
          needsReview: false,
          reviewed: false,
        },
      }),
    );

    expect(markup).toBe("");
  });
});
