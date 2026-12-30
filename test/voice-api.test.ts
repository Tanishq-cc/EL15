import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../app/lib/rate-limit", () => ({
  checkVoiceRateLimit: vi.fn().mockResolvedValue(true),
  RateLimitStoreUnavailableError: class extends Error {
    constructor(readonly reason: "not_configured" | "database_error" = "database_error") {
      super("The shared rate-limit store is unavailable.");
    }
  },
}));

import { POST } from "../app/api/voice/route";

function request(body: unknown) {
  return new Request("https://example.test/api/voice", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("teacher voice API", () => {
  beforeEach(() => {
    vi.stubEnv("FISH_API_KEY", "");
    vi.stubEnv("FISH_VOICE_ANGRY_PROFESSOR", "");
    vi.stubEnv("FISH_VOICE_DISAPPOINTED_PARENT", "");
    vi.stubEnv("FISH_VOICE_BOLLYWOOD_VILLAIN", "");
    vi.stubEnv("FISH_VOICE_OVEREXCITED_TEACHER", "");
  });

  it("rejects invalid input without calling the voice provider", async () => {
    const response = await POST(request({
      teacherId: "unknown",
      angerLevel: 4,
      text: "",
    }));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "INVALID_REQUEST" },
    });
  });

  it("reports missing credentials instead of returning pretend audio", async () => {
    const response = await POST(request({
      teacherId: "professor",
      angerLevel: 2,
      text: "Explain gravity.",
    }));

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "VOICE_NOT_CONFIGURED",
        message: expect.stringContaining("FISH_API_KEY"),
      },
    });
  });

  it.each([
    ["professor", "FISH_VOICE_ANGRY_PROFESSOR"],
    ["parent", "FISH_VOICE_DISAPPOINTED_PARENT"],
    ["villain", "FISH_VOICE_BOLLYWOOD_VILLAIN"],
    ["coach", "FISH_VOICE_OVEREXCITED_TEACHER"],
  ] as const)("reports the missing %s voice ID", async (teacherId, envName) => {
    vi.stubEnv("FISH_API_KEY", "test-only-placeholder");
    const response = await POST(request({
      teacherId,
      angerLevel: 2,
      text: "A test explanation.",
    }));

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "VOICE_NOT_CONFIGURED",
        message: expect.stringContaining(envName),
      },
    });
  });
});
