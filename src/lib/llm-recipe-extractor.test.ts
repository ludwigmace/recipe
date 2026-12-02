import { describe, expect, it, vi } from "vitest";
import {
  createLlmPreparationStepGenerator,
  createLlmPreparationStepIngredientAssigner,
  createLlmRecipeExtractor,
} from "./llm-recipe-extractor";

function completionResponse(
  content: string,
  options: { finishReason?: string; reasoningContent?: string } = {},
): Response {
  return new Response(
    JSON.stringify({
      choices: [{
        finish_reason: options.finishReason ?? "stop",
        message: {
          content,
          ...(options.reasoningContent !== undefined && {
            reasoning_content: options.reasoningContent,
          }),
        },
      }],
    }),
    { status: 200 },
  );
}

describe("LlmRecipeExtractor", () => {
  it("sends cleaned page text to the configured model and parses the recipe", async () => {
    vi.stubEnv("LLM_MODEL", "big-pickle");
    vi.stubEnv("LLM_KEY", "test-key");
    let requestEndpoint = "";
    let requestInit: RequestInit | undefined;
    const request = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        requestEndpoint = String(input);
        requestInit = init;
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    title: "Tomato pasta",
                    ingredients: ["200 g pasta", "1 can tomatoes"],
                    method: ["Boil pasta.", "Simmer tomatoes and combine."],
                  }),
                },
              },
            ],
          }),
          { status: 200 },
        );
      },
    );
    vi.stubGlobal("fetch", request);

    try {
      await expect(
        createLlmRecipeExtractor()("Tomato pasta\n200 g pasta\nBoil pasta."),
      ).resolves.toEqual({
        title: "Tomato pasta",
        ingredients: ["200 g pasta", "1 can tomatoes"],
        method: ["Boil pasta.", "Simmer tomatoes and combine."],
      });

      expect(request).toHaveBeenCalledOnce();
      expect(requestEndpoint).toBe(
        "https://opencode.ai/inference/openai/v1/chat/completions",
      );
      expect(new Headers(requestInit?.headers).get("authorization")).toBe(
        "Bearer test-key",
      );
      expect(
        new Headers(requestInit?.headers).get("x-opencode-session"),
      ).toBeTruthy();
      expect(requestInit?.body).toContain("Tomato pasta");
      expect(JSON.parse(String(requestInit?.body))).not.toHaveProperty("reasoning_effort");
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("reports invalid assistant JSON with a safe diagnostic stage", async () => {
    vi.stubEnv("LLM_MODEL", "big-pickle");
    vi.stubEnv("LLM_KEY", "test-key");
    const privateOutput = "provider output that must not appear in diagnostics";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: privateOutput } }],
          }),
          { status: 200 },
        ),
      ),
    );

    try {
      const error = await createLlmRecipeExtractor()("Recipe text").catch(
        (caught: unknown) => caught,
      );
      expect(error).toMatchObject({
        name: "LlmRecipeExtractionError",
        stage: "recipe-json",
      });
      expect(error instanceof Error ? error.message : "").not.toContain(privateOutput);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });
});

describe("LlmPreparationStepGenerator", () => {
  it("extracts method-only steps, then adds an empty Serve step for serving-only items", async () => {
    vi.stubEnv("LLM_MODEL", "big-pickle");
    vi.stubEnv("LLM_KEY", "test-key");
    const request = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "")) as Record<string, unknown>;
      const messages = body.messages as Array<{ role: string; content: string }>;
      const promptInput = JSON.parse(messages[1].content);
      expect(promptInput.recipe).not.toHaveProperty("ingredients");
      return completionResponse(JSON.stringify({
        steps: [{
          step_id: 0,
          title: "Bake",
          method_indices: [0],
          method: "Bake the pie until set.",
        }],
      }));
    });
    vi.stubGlobal("fetch", request);

    try {
      await expect(createLlmPreparationStepGenerator()({
        title: "Sweet potato pie",
        ingredients: ["sweet potatoes 3 large", "whipped cream for serving"],
        method: ["Bake the pie until set."],
      })).resolves.toEqual([
        { title: "Bake", ingredients: [], method: ["Bake the pie until set."] },
        {
          title: "Serve",
          ingredients: [],
          method: ["Serve with whipped cream."],
        },
      ]);
      expect(request).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("accepts the model's string-method format and does not duplicate an extracted Serve step", async () => {
    vi.stubEnv("LLM_MODEL", "big-pickle");
    vi.stubEnv("LLM_KEY", "test-key");
    const methodLines = [
      "Make the dough.",
      "Chill the dough.",
      "Roll and fit the pie shell.",
      "Cook sweet potatoes.",
      "Mash and measure sweet potatoes.",
      "Prepare and partially bake the shell.",
      "Make and add filling.",
      "Bake the pie.",
      "Cool the pie.",
      "Refrigerate until ready to serve.",
      "Serve with whipped cream.",
    ];
    const responseSteps = methodLines.map((method, step_id) => ({
      step_id,
      title: step_id === methodLines.length - 1 ? "Serve" : `Step ${step_id + 1}`,
      method_indices: [Math.min(step_id, 6)],
      method,
    }));
    const request = vi.fn(async () =>
      completionResponse(JSON.stringify({ steps: responseSteps })),
    );
    vi.stubGlobal("fetch", request);

    try {
      const result = await createLlmPreparationStepGenerator()({
        title: "Sweet potato pie",
        ingredients: ["whipped cream for serving"],
        method: Array.from({ length: 7 }, (_, index) => `Original method ${index}.`),
      });
      expect(result).toHaveLength(methodLines.length);
      expect(result.every((step) => step.ingredients.length === 0)).toBe(true);
      expect(result.at(-1)).toMatchObject({
        title: "Serve",
        ingredients: [],
        method: ["Serve with whipped cream."],
      });
      expect(request).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("retries a truncated step extraction once with a larger token budget", async () => {
    vi.stubEnv("LLM_MODEL", "big-pickle");
    vi.stubEnv("LLM_KEY", "test-key");
    const bodies: Array<Record<string, unknown>> = [];
    const request = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "")) as Record<string, unknown>;
      bodies.push(body);
      return request.mock.calls.length === 1
        ? completionResponse("", { finishReason: "length" })
        : completionResponse(JSON.stringify({
            steps: [{
              step_id: 0,
              title: "Cook",
              method_indices: [0],
              method: ["Simmer the carrots."],
            }],
          }));
    });
    vi.stubGlobal("fetch", request);

    try {
      await expect(createLlmPreparationStepGenerator()({
        title: "Carrot soup",
        ingredients: ["2 carrots"],
        method: ["Simmer the carrots."],
      })).resolves.toMatchObject([
        { title: "Cook", ingredients: [], method: ["Simmer the carrots."] },
      ]);
      expect(request).toHaveBeenCalledTimes(2);
      expect(bodies[1].max_tokens).toBeGreaterThan(bodies[0].max_tokens as number);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("retries an incomplete step plan even when the provider omits its truncation reason", async () => {
    vi.stubEnv("LLM_MODEL", "big-pickle");
    vi.stubEnv("LLM_KEY", "test-key");
    const request = vi.fn(async () =>
      request.mock.calls.length === 1
        ? completionResponse('{"steps":[{"title":"Cook')
        : completionResponse(JSON.stringify({
            steps: [{
              step_id: 0,
              title: "Cook",
              method_indices: [0],
              method: ["Simmer the carrots."],
            }],
          })),
    );
    vi.stubGlobal("fetch", request);

    try {
      await expect(createLlmPreparationStepGenerator()({
        title: "Carrot soup",
        ingredients: ["2 carrots"],
        method: ["Simmer the carrots."],
      })).resolves.toMatchObject([
        { title: "Cook", ingredients: [], method: ["Simmer the carrots."] },
      ]);
      expect(request).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });
});

describe("LlmPreparationStepIngredientAssigner", () => {
  it("returns one step's suggestions using indexed ingredients and full recipe context", async () => {
    vi.stubEnv("LLM_MODEL", "big-pickle");
    vi.stubEnv("LLM_KEY", "test-key");
    let requestBody: Record<string, unknown> | undefined;
    const request = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      requestBody = JSON.parse(String(init?.body ?? "")) as Record<string, unknown>;
      return completionResponse(JSON.stringify({
        ingredient_uses: [{
          source_index: 0,
          display_text: "1 tbsp olive oil",
          allocation: "partial",
        }],
      }));
    });
    vi.stubGlobal("fetch", request);

    try {
      await expect(createLlmPreparationStepIngredientAssigner()({
        title: "Olive oil cake",
        ingredients: ["2 tbsp olive oil, divided", "1 cup flour"],
        method: ["Heat the oil.", "Mix the flour."],
      }, {
        title: "Heat the oil",
        ingredients: [],
        method: ["Heat 1 tbsp olive oil."],
      })).resolves.toEqual([{
        text: "Portion needs review",
        sourceText: "2 tbsp olive oil, divided",
        needsReview: true,
        reviewed: false,
      }]);

      const messages = requestBody?.messages as Array<{ role: string; content: string }>;
      const input = JSON.parse(messages[1].content);
      expect(input.recipe.ingredients).toEqual([
        { index: 0, text: "2 tbsp olive oil, divided" },
        { index: 1, text: "1 cup flour" },
      ]);
      expect(input.recipe.method).toHaveLength(2);
      expect(input.target_step.title).toBe("Heat the oil");
      expect(request).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("marks repeated whole source amounts for review when already assigned elsewhere", async () => {
    vi.stubEnv("LLM_MODEL", "big-pickle");
    vi.stubEnv("LLM_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn(async () =>
      completionResponse(JSON.stringify({
        ingredient_uses: [{
          source_index: 0,
          display_text: "2 carrots",
          allocation: "whole",
        }],
      })),
    ));

    try {
      await expect(createLlmPreparationStepIngredientAssigner()({
        title: "Carrot soup",
        ingredients: ["2 carrots"],
        method: ["Chop.", "Simmer."],
      }, {
        title: "Simmer",
        ingredients: [],
        method: ["Add carrots."],
      }, [{
        title: "Chop",
        ingredients: [{
          text: "2 carrots",
          sourceText: "2 carrots",
          needsReview: false,
          reviewed: false,
        }],
        method: ["Chop carrots."],
      }])).resolves.toEqual([{
        text: "Portion needs review",
        sourceText: "2 carrots",
        needsReview: true,
        reviewed: false,
      }]);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });
});
