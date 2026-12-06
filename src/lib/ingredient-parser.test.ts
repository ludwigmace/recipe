import { describe, expect, it } from "vitest";
import {
  formatAmountInput,
  parseAmountInput,
  parseIngredientLine,
} from "./ingredient-parser";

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
      unit: "cloves",
      ingredientPhrase: "garlic",
    });
    expect(parseIngredientLine("1-1/2 cups flour")).toMatchObject({
      amount: 1.5,
      amountMax: null,
      unit: "cups",
      ingredientPhrase: "flour",
    });
    expect(parseIngredientLine("1/2–1 cup flour")).toMatchObject({
      amount: 0.5,
      amountMax: 1,
      unit: "cup",
      ingredientPhrase: "flour",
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
      ingredientPhrase: "parsley",
      status: "needs-review",
    });
  });

  it("recognizes common kitchen quantities as units and strips leading 'of'", () => {
    expect(parseIngredientLine("2 cans of tomatoes")).toMatchObject({
      amount: 2,
      unit: "cans",
      ingredientPhrase: "tomatoes",
    });
    expect(parseIngredientLine("3 sprigs of parsley")).toMatchObject({
      amount: 3,
      unit: "sprigs",
      ingredientPhrase: "parsley",
    });
    expect(parseIngredientLine("2 cups of flour")).toMatchObject({
      amount: 2,
      unit: "cups",
      ingredientPhrase: "flour",
    });
  });

  it("parses and formats compact amount editor values", () => {
    expect(parseAmountInput("1 1/2")).toEqual({
      amount: 1.5,
      amountMax: null,
      amountText: null,
    });
    expect(parseAmountInput("1/2 to 1")).toEqual({
      amount: 0.5,
      amountMax: 1,
      amountText: null,
    });
    expect(parseAmountInput("to taste")).toEqual({
      amount: null,
      amountMax: null,
      amountText: "to taste",
    });
    expect(parseAmountInput("3-1")).toBeNull();
    expect(formatAmountInput({ amount: 1.5, amountMax: null, amountText: null }))
      .toBe("1 1/2");
    expect(formatAmountInput({ amount: 1 / 3, amountMax: null, amountText: null }))
      .toBe("1/3");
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
