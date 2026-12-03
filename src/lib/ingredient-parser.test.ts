import { describe, expect, it } from "vitest";
import { parseIngredientLine } from "./ingredient-parser";

describe("ingredient line suggestions", () => {
  it("separates a numeric amount, written unit, and intact ingredient phrase", () => {
    expect(parseIngredientLine("2 cups finely chopped onions")).toMatchObject({
      amount: 2,
      amountMax: null,
      amountText: null,
      unit: "cups",
      ingredientPhrase: "finely chopped onions",
    });
  });

  it("represents mixed fractions and ranges numerically", () => {
    expect(parseIngredientLine("1½ cups flour")).toMatchObject({
      amount: 1.5,
      amountMax: null,
      unit: "cups",
      ingredientPhrase: "flour",
    });
    expect(parseIngredientLine("1–2 cloves garlic")).toMatchObject({
      amount: 1,
      amountMax: 2,
      unit: null,
      ingredientPhrase: "cloves garlic",
    });
  });

  it("keeps package-size wording and does not invent a separate package unit", () => {
    expect(parseIngredientLine("1 (14-ounce) can tomatoes")).toMatchObject({
      amount: 1,
      unit: null,
      ingredientPhrase: "(14-ounce) can tomatoes",
      sourceText: "1 (14-ounce) can tomatoes",
    });
  });

  it("preserves qualitative amounts as text and leaves uncertain quantities for review", () => {
    expect(parseIngredientLine("to taste salt")).toMatchObject({
      amount: null,
      amountText: "to taste",
      ingredientPhrase: "salt",
      status: "needs-review",
    });
    expect(parseIngredientLine("salt, to taste")).toMatchObject({
      amountText: "to taste",
      ingredientPhrase: "salt",
      status: "needs-review",
    });
    expect(parseIngredientLine("a handful of parsley")).toMatchObject({
      amount: null,
      amountText: "a handful",
      ingredientPhrase: "of parsley",
      status: "needs-review",
    });
  });

  it("does not invent a quantity for an ingredient without one", () => {
    expect(parseIngredientLine("salt, to serve")).toMatchObject({
      amount: null,
      amountMax: null,
      amountText: null,
      unit: null,
      ingredientPhrase: "salt, to serve",
      status: "needs-review",
    });
  });
});
