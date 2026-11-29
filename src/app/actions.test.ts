import { beforeEach, describe, expect, it, vi } from "vitest";

const sessionMocks = vi.hoisted(() => ({
  currentUser: vi.fn(),
  endSession: vi.fn(),
  startSession: vi.fn(),
}));

vi.mock("@/lib/session", () => sessionMocks);

import { saveRecipeAction, editRecipeAction } from "./actions";

describe("recipe mutations require a signed-in user", () => {
  beforeEach(() => {
    sessionMocks.currentUser.mockReset().mockResolvedValue(null);
  });

  it("rejects saving recipes anonymously", async () => {
    const result = await saveRecipeAction({}, new FormData());
    expect(result).toEqual({ error: "Sign in before saving a recipe." });
  });

  it("rejects editing recipes anonymously", async () => {
    const result = await editRecipeAction({}, new FormData());
    expect(result).toEqual({ error: "Sign in before editing a recipe." });
  });
});
