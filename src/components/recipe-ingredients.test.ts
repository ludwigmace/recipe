import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Recipe } from "@/lib/recipe-library";
import { RecipeIngredients } from "./recipe-ingredients";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const recipe: Recipe = {
  id: "recipe-1",
  actorId: "user-1",
  title: "Onion Soup",
  ingredients: ["2 cups finely chopped onions", "salt, to taste", "a handful of parsley"],
  ingredientDetails: [
    {
      id: "line-1",
      sourceText: "2 cups finely chopped onions",
      amount: 2,
      amountMax: null,
      amountText: null,
      unit: "cups",
      ingredientPhrase: "finely chopped onions",
      status: "confirmed",
    },
    {
      id: "line-2",
      sourceText: "salt, to taste",
      amount: null,
      amountMax: null,
      amountText: null,
      unit: null,
      ingredientPhrase: "salt, to taste",
      status: "not-parsed",
    },
    {
      id: "line-3",
      sourceText: "a handful of parsley",
      amount: null,
      amountMax: null,
      amountText: "a handful",
      unit: null,
      ingredientPhrase: "of parsley",
      status: "needs-review",
    },
  ],
  method: ["Cook"],
  sourceUrl: null,
  badges: [],
  preparationSteps: null,
  archivedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("RecipeIngredients", () => {
  it("shows confirmed fields, original wording, and an explicit parse action", () => {
    const markup = renderToStaticMarkup(
      createElement(RecipeIngredients, { recipe, canEdit: true }),
    );
    expect(markup).toContain("2 cups finely chopped onions");
    expect(markup).toContain("Confirmed");
    expect(markup).toContain("Not parsed");
    expect(markup).toContain("Needs review");
    expect(markup).toContain("Original wording");
    expect(markup).toContain("Parse ingredients");
    expect(markup).toContain("Reparse");
  });

  it("keeps recipe ingredients readable without signing in", () => {
    const markup = renderToStaticMarkup(
      createElement(RecipeIngredients, { recipe, canEdit: false }),
    );
    expect(markup).toContain("2 cups finely chopped onions");
    expect(markup).toContain("Not parsed");
    expect(markup).not.toContain("Parse ingredients");
  });
});
