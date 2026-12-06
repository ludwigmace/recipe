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

const numberPattern = String.raw`(?:\d+\s+\d+\/\d+|\d+-\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?[½⅓⅔¼¾⅛⅜⅝⅞]|\d+(?:\.\d+)?|[½⅓⅔¼¾⅛⅜⅝⅞])`;
const amountPattern = new RegExp(`^(${numberPattern})(?:\\s*(?:-|–|—|to)\\s*(${numberPattern}))?(?=\\s|$)`, "i");
const units = [
  "fluid ounces", "fluid ounce", "tablespoons", "teaspoons", "kilograms",
  "milligrams", "milliliters", "millilitres", "milliliter", "millilitre",
  "liters", "litres", "ounces", "pounds", "tablespoon", "teaspoon", "kilogram",
  "milligram", "liter", "litre",
  "quart", "quarts", "pint", "pints", "gallon", "gallons",
  "grams", "gram", "cups", "cup", "c.", "tbsp.", "tbs.", "tbsp", "tbs", "tablespoon",
  "tsp.", "tsp", "fl. oz.", "fl oz", "oz.", "oz", "lb.", "lbs.", "lb", "lbs",
  "pkg.", "pkg", "packages", "package", "packets", "packet", "bunches", "bunch",
  "cloves", "clove", "cans", "can", "jars", "jar", "bottles", "bottle", "bags", "bag",
  "boxes", "box", "sprigs", "sprig", "stalks", "stalk", "ribs", "rib", "heads", "head",
  "slices", "slice", "sticks", "stick", "pieces", "piece", "leaves", "leaf", "wedges",
  "wedge", "ears", "ear", "fillets", "fillet", "sheets", "sheet", "pinches", "pinch",
  "dashes", "dash", "drops", "drop", "handfuls", "handful", "scoops", "scoop",
  "g", "kg", "mg", "ml", "l", "pt", "qt", "gal", "T", "t",
];
const unitPattern = new RegExp(`^(${units.sort((a, b) => b.length - a.length).map(escapeRegExp).join("|")})(?=\\s|$)`, "i");
const qualitativePattern = /^(to taste|as needed|as desired|a handful|handful|a pinch|pinch|a dash|dash)\b/i;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function numericValue(text: string): number {
  const mixed = text.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const hyphenatedMixed = text.match(/^(\d+)-(\d+)\/(\d+)$/);
  if (hyphenatedMixed) {
    return Number(hyphenatedMixed[1]) + Number(hyphenatedMixed[2]) / Number(hyphenatedMixed[3]);
  }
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

function withoutLeadingOf(value: string): string {
  return value.replace(/^of\s+/i, "");
}

export function parseIngredientLine(sourceText: string): IngredientParseSuggestion {
  const source = sourceText.trim();
  const qualitative = source.match(qualitativePattern);
  if (qualitative) {
    return suggestion(sourceText, {
      amountText: qualitative[0],
      ingredientPhrase: withoutLeadingOf(source.slice(qualitative[0].length).trimStart()),
    });
  }

  const amount = source.match(amountPattern);
  if (!amount) {
    const trailingQualitative = source.match(/(?:,\s*|\s+)(to taste|as needed|as desired)$/i);
    if (!trailingQualitative) return suggestion(sourceText, {});
    return suggestion(sourceText, {
      amountText: trailingQualitative[1],
      ingredientPhrase: withoutLeadingOf(
        source.slice(0, trailingQualitative.index).trim().replace(/,$/, ""),
      ),
    });
  }

  let remainder = source.slice(amount[0].length).trimStart();
  let unit: string | null = null;
  const unitMatch = remainder.match(unitPattern);
  if (unitMatch) {
    unit = unitMatch[1];
    remainder = remainder.slice(unitMatch[0].length).trimStart();
  }
  remainder = withoutLeadingOf(remainder);

  const parsedAmount = numericValue(amount[1]);
  const parsedAmountMax = amount[2] ? numericValue(amount[2]) : null;
  if (
    !Number.isFinite(parsedAmount) ||
    (parsedAmountMax !== null &&
      (!Number.isFinite(parsedAmountMax) || parsedAmountMax < parsedAmount))
  ) return suggestion(sourceText, {});

  return suggestion(sourceText, {
    amount: parsedAmount,
    amountMax: parsedAmountMax,
    unit,
    ingredientPhrase: remainder || sourceText,
  });
}

export interface ParsedAmountInput {
  amount: number | null;
  amountMax: number | null;
  amountText: string | null;
}

/**
 * Parses the compact amount editor's text without changing the source wording.
 * Returns null for a malformed value so callers can keep the draft visible and
 * prevent saving it accidentally.
 */
export function parseAmountInput(value: string): ParsedAmountInput | null {
  const text = value.trim();
  if (!text) return { amount: null, amountMax: null, amountText: null };
  const numeric = text.match(new RegExp(`^(${numberPattern})(?:\\s*(?:-|–|—|to)\\s*(${numberPattern}))?$`, "i"));
  if (numeric) {
    const amount = numericValue(numeric[1]);
    const amountMax = numeric[2] ? numericValue(numeric[2]) : null;
    if (
      !Number.isFinite(amount) ||
      amount < 0 ||
      (amountMax !== null && (!Number.isFinite(amountMax) || amountMax < amount))
    ) return null;
    return { amount, amountMax, amountText: null };
  }
  if (text.length > 200) return null;
  return { amount: null, amountMax: null, amountText: text };
}

const commonFractions: Array<[number, string]> = [
  [1 / 8, "1/8"], [1 / 6, "1/6"], [1 / 4, "1/4"], [1 / 3, "1/3"],
  [3 / 8, "3/8"], [1 / 2, "1/2"], [5 / 8, "5/8"], [2 / 3, "2/3"],
  [3 / 4, "3/4"], [7 / 8, "7/8"],
];

function formatNumber(value: number): string {
  const whole = Math.floor(value);
  const fraction = value - whole;
  const match = commonFractions.find(([number]) => Math.abs(number - fraction) < 0.0001);
  if (match) return whole ? `${whole} ${match[1]}` : match[1];
  return Number(value.toFixed(4)).toString();
}

export function formatAmountInput(value: ParsedAmountInput): string {
  if (value.amountText) return value.amountText;
  if (value.amount === null) return "";
  return value.amountMax === null
    ? formatNumber(value.amount)
    : `${formatNumber(value.amount)}–${formatNumber(value.amountMax)}`;
}

export function hasCleanIngredientParse(value: IngredientParseSuggestion): boolean {
  return value.amount !== null && Boolean(value.ingredientPhrase.trim());
}
