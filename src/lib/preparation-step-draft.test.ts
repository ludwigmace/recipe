import { describe, expect, it } from "vitest";
import {
  preparationStepsToDrafts,
  draftsToPreparationSteps,
} from "./preparation-step-draft";

describe("preparation step drafts", () => {
  it("preserves per-use source references and review state through editing", () => {
    const draftSteps = preparationStepsToDrafts([
      {
        title: "Finish",
        ingredients: [{
          text: "remaining 1 tbsp olive oil",
          sourceText: "2 tbsp olive oil, divided",
          needsReview: true,
          reviewed: true,
        }],
        method: ["Drizzle over the top."],
      },
    ]);

    expect(draftsToPreparationSteps(draftSteps)).toEqual([
      {
        title: "Finish",
        ingredients: [{
          text: "remaining 1 tbsp olive oil",
          sourceText: "2 tbsp olive oil, divided",
          needsReview: true,
          reviewed: true,
        }],
        method: ["Drizzle over the top."],
      },
    ]);
  });

  it("adapts legacy string ingredients while editing old saved versions", () => {
    const draftSteps = preparationStepsToDrafts([
      {
        title: "Cook",
        ingredients: ["2 cups tomatoes"],
        method: ["Simmer."],
      },
    ]);

    expect(draftsToPreparationSteps(draftSteps)).toEqual([
      {
        title: "Cook",
        ingredients: [{
          text: "2 cups tomatoes",
          sourceText: null,
          needsReview: false,
          reviewed: false,
        }],
        method: ["Simmer."],
      },
    ]);
  });
});
