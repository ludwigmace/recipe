import type { IngredientParseSuggestion } from "./recipe-library";

const unicodeFractions: Record<string, number> = {
  "½": 0.5,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "¼": 0.25,
  "¾": 0.75,
  "⅛": 0.125,
  "⅜": 0.375,
  "⅝": 0.625,
  "⅞": 0.875,
};

const numberPattern = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?[½⅓⅔¼¾⅛⅜⅝⅞]|\d+(?:\.\d+)?|[½⅓⅔¼¾⅛⅜⅝⅞])`;
const amountPattern = new RegExp(`^(${numberPattern})(?:\\s*(?:-|–|—|to)\\s*(${numberPattern}))?(?=\\s|$)`, "i");
const units = [
  "fluid ounces", "tablespoons", "teaspoons", "pounds", "ounces", "kilograms",
  "milligrams", "milliliters", "liters", "quarts", "pints", "gallons",
  "tablespoon", "teaspoon", "kilogram", "milligram", "milliliter", "liter",
  "quart", "pint", "gallon", "cups", "cup", "tbsp.", "tbs.", "tbsp", "tbs",
  "tsp.", "tsp", "oz.", "oz", "lb.", "lbs.", "lb", "lbs", "g", "kg", "ml", "l",
];
const unitPattern = new RegExp(`^(${units.sort((a, b) => b.length - a.length).map(escapeRegExp).join("|")})(?=\\s|$)`, "i");
const qualitativePattern = /^(to taste|as needed|as desired|a handful|handful|a pinch|pinch|a dash|dash)\b/i;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function numericValue(text: string): number {
  const mixed = text.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const slash = text.match(/^(\d+)\/(\d+)$/);
  if (slash) return Number(slash[1]) / Number(slash[2]);
  const unicode = text.match(/^(\d+(?:\.\d+)?)?([½⅓⅔¼¾⅛⅜⅝⅞])$/);
  if (unicode) return Number(unicode[1] ?? 0) + unicodeFractions[unicode[2]];
  return Number(text);
}

function suggestion(sourceText: string, values: Partial<IngredientParseSuggestion>): IngredientParseSuggestion {
  return {
    sourceText,
    amount: null,
    amountMax: null,
    amountText: null,
    unit: null,
    ingredientPhrase: sourceText,
    status: "needs-review",
    ...values,
  };
}

export function parseIngredientLine(sourceText: string): IngredientParseSuggestion {
  const source = sourceText.trim();
  const qualitative = source.match(qualitativePattern);
  if (qualitative) {
    return suggestion(sourceText, {
      amountText: qualitative[0],
      ingredientPhrase: source.slice(qualitative[0].length).trimStart(),
    });
  }

  const amount = source.match(amountPattern);
  if (!amount) {
    const trailingQualitative = source.match(/(?:,\s*|\s+)(to taste|as needed|as desired)$/i);
    if (!trailingQualitative) return suggestion(sourceText, {});
    return suggestion(sourceText, {
      amountText: trailingQualitative[1],
      ingredientPhrase: source.slice(0, trailingQualitative.index).trim().replace(/,$/, ""),
    });
  }

  let remainder = source.slice(amount[0].length).trimStart();
  let unit: string | null = null;
  const unitMatch = remainder.match(unitPattern);
  if (unitMatch) {
    unit = unitMatch[1];
    remainder = remainder.slice(unitMatch[0].length).trimStart();
  }

  return suggestion(sourceText, {
    amount: numericValue(amount[1]),
    amountMax: amount[2] ? numericValue(amount[2]) : null,
    unit,
    ingredientPhrase: remainder || sourceText,
  });
}
