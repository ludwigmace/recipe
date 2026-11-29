import { describe, expect, it, vi } from "vitest";
import {
  createLlmPreparationStepGenerator,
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

function simplePlan() {
  return {
    steps: [{
      step_id: 0,
      ingredient_uses: [{
        source_index: 0,
        display_text: "2 carrots",
        allocation: "whole",
      }],
      method_indices: [0],
    }],
  };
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

  it("plans ingredient portions, then expands all steps with the full recipe context", async () => {
    vi.stubEnv("LLM_MODEL", "big-pickle");
    vi.stubEnv("LLM_KEY", "test-key");
    const requestBodies: Array<Record<string, unknown>> = [];
    const plan = {
      steps: [
        {
          step_id: 0,
          ingredient_uses: [
            { source_index: 0, display_text: "1 tbsp olive oil", allocation: "partial" },
          ],
          method_indices: [0],
        },
        {
          step_id: 1,
          ingredient_uses: [
            { source_index: 1, display_text: "1 cup flour", allocation: "whole" },
          ],
          method_indices: [1, 2],
        },
        {
          step_id: 2,
          ingredient_uses: [
            { source_index: 0, display_text: "remaining 1 tbsp olive oil", allocation: "partial" },
            { source_index: 2, display_text: "1 cup milk", allocation: "whole" },
          ],
          method_indices: [3],
        },
      ],
    };
    const expandedSteps = {
      steps: [
        { step_id: 0, title: "Heat the oil", method: ["Heat 1 tbsp olive oil in a skillet."] },
        { step_id: 1, title: "Mix the dry ingredients", method: ["Whisk the flour and remaining dry ingredients."] },
        { step_id: 2, title: "Finish", method: ["Add the milk, then drizzle with the remaining oil."] },
      ],
    };
    const request = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      requestBodies.push(JSON.parse(String(init?.body ?? "")) as Record<string, unknown>);
      const content = request.mock.calls.length === 1
        ? JSON.stringify(plan)
        : JSON.stringify(expandedSteps);
      return new Response(
        JSON.stringify({
          choices: [{ finish_reason: "stop", message: { content } }],
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal("fetch", request);

    try {
      await expect(
        createLlmPreparationStepGenerator()({
          title: "Olive oil cake",
          ingredients: ["2 tbsp olive oil, divided", "1 cup flour", "1 cup milk"],
          method: [
            "Heat 1 tbsp oil in a skillet.",
            "Whisk flour and salt in a large bowl.",
            "Add the remaining dry ingredients.",
            "Drizzle the remaining oil over the top.",
          ],
        }),
      ).resolves.toEqual([
        {
          title: "Heat the oil",
          ingredients: [{
            text: "1 tbsp olive oil",
            sourceText: "2 tbsp olive oil, divided",
            needsReview: false,
            reviewed: false,
          }],
          method: ["Heat 1 tbsp olive oil in a skillet."],
        },
        {
          title: "Mix the dry ingredients",
          ingredients: [{
            text: "1 cup flour",
            sourceText: "1 cup flour",
            needsReview: false,
            reviewed: false,
          }],
          method: ["Whisk the flour and remaining dry ingredients."],
        },
        {
          title: "Finish",
          ingredients: [
            {
              text: "remaining 1 tbsp olive oil",
              sourceText: "2 tbsp olive oil, divided",
              needsReview: false,
              reviewed: false,
            },
            {
              text: "1 cup milk",
              sourceText: "1 cup milk",
              needsReview: false,
              reviewed: false,
            },
          ],
          method: ["Add the milk, then drizzle with the remaining oil."],
        },
      ]);
      expect(request).toHaveBeenCalledTimes(2);
      expect(requestBodies[0]).toMatchObject({
        reasoning_effort: "low",
        response_format: { type: "json_object" },
      });
      expect(requestBodies[1]).toMatchObject({
        reasoning_effort: "low",
        response_format: { type: "json_object" },
      });
      const expansionMessages = requestBodies[1].messages as Array<{ content: string }>;
      expect(expansionMessages[1].content).toContain("2 tbsp olive oil, divided");
      expect(expansionMessages[1].content).toContain("Add the remaining dry ingredients.");
      expect(expansionMessages[1].content).toContain("remaining 1 tbsp olive oil");
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("batches a truncated expansion and includes completed steps as context", async () => {
    vi.stubEnv("LLM_MODEL", "big-pickle");
    vi.stubEnv("LLM_KEY", "test-key");
    const plan = {
      steps: [
        {
          step_id: 0,
          ingredient_uses: [{
            source_index: 0,
            display_text: "2 carrots",
            allocation: "whole",
          }],
          method_indices: [0],
        },
        {
          step_id: 1,
          ingredient_uses: [],
          method_indices: [1],
        },
      ],
    };
    const bodies: Array<Record<string, unknown>> = [];
    const request = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body ?? "")) as Record<string, unknown>);
      if (request.mock.calls.length === 1) {
        return completionResponse(JSON.stringify(plan));
      }
      if (request.mock.calls.length === 2) {
        return completionResponse("", { finishReason: "length" });
      }
      if (request.mock.calls.length === 3) {
        return completionResponse(JSON.stringify({
          steps: [{ step_id: 0, title: "Prepare", method: ["Chop the carrots."] }],
        }));
      }
      return completionResponse(JSON.stringify({
        steps: [{ step_id: 1, title: "Cook", method: ["Simmer until tender."] }],
      }));
    });
    vi.stubGlobal("fetch", request);

    try {
      await expect(
        createLlmPreparationStepGenerator()({
          title: "Carrot soup",
          ingredients: ["2 carrots"],
          method: ["Chop the carrots.", "Simmer until tender."],
        }),
      ).resolves.toMatchObject([
        { title: "Prepare", method: ["Chop the carrots."] },
        { title: "Cook", method: ["Simmer until tender."] },
      ]);
      expect(request).toHaveBeenCalledTimes(4);
      const finalMessages = bodies[3].messages as Array<{ content: string }>;
      expect(finalMessages[1].content).toContain('"step_id":0');
      expect(finalMessages[1].content).toContain("Chop the carrots.");
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("reports invalid assistant step JSON with a safe diagnostic stage", async () => {
    vi.stubEnv("LLM_MODEL", "big-pickle");
    vi.stubEnv("LLM_KEY", "test-key");
    const privateOutput = "provider output that must not appear in diagnostics";
    const request = vi.fn(async () => completionResponse(JSON.stringify(simplePlan())));
    request
      .mockResolvedValueOnce(completionResponse(JSON.stringify(simplePlan())))
      .mockResolvedValueOnce(completionResponse(privateOutput));
    vi.stubGlobal("fetch", request);

    try {
      const error = await createLlmPreparationStepGenerator()({
        title: "Carrot soup",
        ingredients: ["2 carrots"],
        method: ["Simmer."],
      }).catch((caught: unknown) => caught);
      expect(error).toMatchObject({
        name: "LlmPreparationStepError",
        stage: "expansion-json",
      });
      expect(error instanceof Error ? error.message : "").not.toContain(privateOutput);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("logs the assistant response during development step generation", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("LLM_MODEL", "big-pickle");
    vi.stubEnv("LLM_KEY", "test-key");
    const reasoningContent = "model reasoning detail";
    const assistantResponse = JSON.stringify({
      steps: [{ step_id: 0, title: "Cook", method: ["Simmer."] }],
    });
    const request = vi.fn(async () => completionResponse(JSON.stringify(simplePlan())));
    request
      .mockResolvedValueOnce(completionResponse(JSON.stringify(simplePlan())))
      .mockResolvedValueOnce(
        completionResponse(assistantResponse, { reasoningContent }),
      );
    vi.stubGlobal("fetch", request);
    const log = vi.spyOn(console, "info").mockImplementation(() => undefined);

    try {
      await createLlmPreparationStepGenerator()({
        title: "Carrot soup",
        ingredients: ["2 carrots"],
        method: ["Simmer."],
      });
      expect(log).toHaveBeenCalledWith(
        "[recipe-preparation] expansion response:",
        assistantResponse,
      );
      expect(log).toHaveBeenCalledWith(
        "[recipe-preparation] expansion response metadata:",
        expect.objectContaining({
          finishReason: "stop",
          contentType: "string",
          contentLength: assistantResponse.length,
          hasRefusal: false,
        }),
      );
      expect(log).toHaveBeenCalledWith(
        "[recipe-preparation] expansion reasoning_content:",
        reasoningContent,
      );
    } finally {
      log.mockRestore();
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("reports metadata when the provider returns empty assistant content", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("LLM_MODEL", "big-pickle");
    vi.stubEnv("LLM_KEY", "test-key");
    const request = vi.fn(async () => completionResponse(JSON.stringify(simplePlan())));
    request
      .mockResolvedValueOnce(completionResponse(JSON.stringify(simplePlan())))
      .mockResolvedValueOnce(completionResponse(""));
    vi.stubGlobal("fetch", request);
    const log = vi.spyOn(console, "info").mockImplementation(() => undefined);

    try {
      await expect(
        createLlmPreparationStepGenerator()({
          title: "Carrot soup",
          ingredients: ["2 carrots"],
          method: ["Simmer."],
        }),
      ).rejects.toMatchObject({
        name: "LlmPreparationStepError",
        stage: "expansion-json",
      });
      expect(log).toHaveBeenCalledWith(
        "[recipe-preparation] expansion response metadata:",
        expect.objectContaining({
          finishReason: "stop",
          contentType: "string",
          contentLength: 0,
          hasRefusal: false,
        }),
      );
    } finally {
      log.mockRestore();
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("flags repeated full-source display text instead of duplicating the full amount", async () => {
    vi.stubEnv("LLM_MODEL", "big-pickle");
    vi.stubEnv("LLM_KEY", "test-key");
    const plan = {
      steps: [
        {
          step_id: 0,
          ingredient_uses: [{
            source_index: 0,
            display_text: "2 carrots",
            allocation: "partial",
          }],
          method_indices: [0],
        },
        {
          step_id: 1,
          ingredient_uses: [{
            source_index: 0,
            display_text: "2 carrots",
            allocation: "partial",
          }],
          method_indices: [1],
        },
      ],
    };
    const expansion = {
      steps: [
        { step_id: 0, title: "Prepare", method: ["Chop the carrots."] },
        { step_id: 1, title: "Cook", method: ["Add the carrots."] },
      ],
    };
    const request = vi.fn(async () => completionResponse(JSON.stringify(plan)));
    request
      .mockResolvedValueOnce(completionResponse(JSON.stringify(plan)))
      .mockResolvedValueOnce(completionResponse(JSON.stringify(expansion)));
    vi.stubGlobal("fetch", request);

    try {
      await expect(
        createLlmPreparationStepGenerator()({
          title: "Carrot soup",
          ingredients: ["2 carrots"],
          method: ["Chop the carrots.", "Add the carrots."],
        }),
      ).resolves.toEqual([
        {
          title: "Prepare",
          ingredients: [{
            text: "Portion needs review",
            sourceText: "2 carrots",
            needsReview: true,
            reviewed: false,
          }],
          method: ["Chop the carrots."],
        },
        {
          title: "Cook",
          ingredients: [{
            text: "Portion needs review",
            sourceText: "2 carrots",
            needsReview: true,
            reviewed: false,
          }],
          method: ["Add the carrots."],
        },
      ]);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("marks divided source ingredients for review when the plan has only one use", async () => {
    vi.stubEnv("LLM_MODEL", "big-pickle");
    vi.stubEnv("LLM_KEY", "test-key");
    const plan = {
      steps: [{
        step_id: 0,
        ingredient_uses: [{
          source_index: 0,
          display_text: "2 tbsp olive oil, divided",
          allocation: "whole",
        }],
        method_indices: [0],
      }],
    };
    const expansion = {
      steps: [{ step_id: 0, title: "Cook", method: ["Heat the oil."] }],
    };
    const request = vi.fn(async () => completionResponse(JSON.stringify(plan)));
    request
      .mockResolvedValueOnce(completionResponse(JSON.stringify(plan)))
      .mockResolvedValueOnce(completionResponse(JSON.stringify(expansion)));
    vi.stubGlobal("fetch", request);

    try {
      await expect(
        createLlmPreparationStepGenerator()({
          title: "Olive Oil Cake",
          ingredients: ["2 tbsp olive oil, divided"],
          method: ["Heat the oil."],
        }),
      ).resolves.toMatchObject([
        {
          ingredients: [{
            text: "Portion needs review",
            sourceText: "2 tbsp olive oil, divided",
            needsReview: true,
            reviewed: false,
          }],
        },
      ]);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });
});
