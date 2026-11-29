import { beforeEach, describe, expect, it, vi } from "vitest";

const sessionMocks = vi.hoisted(() => ({ currentUser: vi.fn() }));

vi.mock("@/lib/session", () => sessionMocks);

import { POST } from "./route";

describe("recipe webpage extraction access", () => {
  beforeEach(() => {
    sessionMocks.currentUser.mockReset().mockResolvedValue(null);
  });

  it("requires sign-in before calling the extraction service", async () => {
    const response = await POST(new Request("http://localhost/api/recipes/extract", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sourceUrl: "https://example.com/recipe" }),
    }));

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({
      warning: "Sign in before importing a recipe.",
    });
  });
});
