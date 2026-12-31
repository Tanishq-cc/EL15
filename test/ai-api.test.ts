import { describe, expect, it, vi } from "vitest";

vi.mock("../app/lib/rate-limit", () => ({
  checkAiRateLimit: vi.fn().mockResolvedValue(true),
  RateLimitStoreUnavailableError: class extends Error {
    constructor(readonly reason: "not_configured" | "database_error" = "database_error") {
      super("The shared rate-limit store is unavailable.");
    }
  },
}));

import { handleAiPost } from "../app/lib/ai-api";
import { AiServiceError } from "../app/lib/ai";
import {
  checkAiRateLimit,
  RateLimitStoreUnavailableError,
} from "../app/lib/rate-limit";
import { z } from "zod";

const requestSchema = z.object({ topic: z.string() });

async function requestFor(status: number) {
  const response = await handleAiPost(
    new Request("https://example.test/api/explain", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ topic: "gravity" }),
    }),
    requestSchema,
    async () => {
      throw new AiServiceError("AI_PROVIDER_ERROR", status);
    },
  );

  return {
    status: response.status,
    body: await response.json(),
  };
}

describe("safe Gemini provider errors", () => {
  it("reports rate-limit and AI durations for successful requests", async () => {
    const response = await handleAiPost(
      new Request("https://example.test/api/explain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ topic: "gravity" }),
      }),
      requestSchema,
      async () => ({ ok: true }),
    );

    expect(response.headers.get("Server-Timing")).toMatch(
      /^rate-limit;dur=\d+\.\d, ai;dur=\d+\.\d$/,
    );
  });

  it.each([
    [401, 502, "Gemini rejected the configured API key or model access."],
    [403, 502, "Gemini rejected the configured API key or model access."],
    [400, 502, "Gemini rejected the request configuration."],
    [429, 503, "The Gemini project has reached its request quota."],
    [503, 503, "Gemini is temporarily unavailable."],
  ])("explains provider status %i without returning raw details", async (providerStatus, expectedStatus, message) => {
    const result = await requestFor(providerStatus);

    expect(result.status).toBe(expectedStatus);
    expect(result.body.error.message).toContain(message);
    expect(JSON.stringify(result.body)).not.toContain(String(providerStatus));
  });

  it("identifies a MongoDB rate-limit failure separately from a Gemini failure", async () => {
    vi.mocked(checkAiRateLimit).mockRejectedValueOnce(
      new RateLimitStoreUnavailableError("database_error"),
    );
    const response = await handleAiPost(
      new Request("https://example.test/api/explain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ topic: "gravity" }),
      }),
      requestSchema,
      async () => ({ ok: true }),
    );

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "RATE_LIMIT_UNAVAILABLE",
        message: expect.stringContaining("MongoDB rate limiter"),
      },
    });
  });
});
