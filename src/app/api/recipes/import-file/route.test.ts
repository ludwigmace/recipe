import { beforeEach, describe, expect, it, vi } from "vitest";

const sessionMocks = vi.hoisted(() => ({ currentUser: vi.fn() }));

vi.mock("@/lib/session", () => sessionMocks);

import { POST } from "./route";

describe("recipe file import access", () => {
  beforeEach(() => {
    sessionMocks.currentUser.mockReset().mockResolvedValue(null);
  });

  it("requires sign-in before processing uploaded files", async () => {
    const response = await POST(new Request("http://localhost/api/recipes/import-file", {
      method: "POST",
      body: new FormData(),
    }));

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({
      warning: "Sign in before importing a recipe.",
    });
  });
});
