import { describe, expect, it } from "vitest";
import { classifyFishProviderError } from "../app/lib/voice-provider";

describe("Fish Audio provider error guidance", () => {
  it.each([
    [401, "VOICE_PROVIDER_AUTH"],
    [402, "VOICE_CREDITS_INSUFFICIENT"],
    [403, "VOICE_PROVIDER_PERMISSION"],
    [400, "VOICE_REQUEST_REJECTED"],
    [422, "VOICE_REQUEST_REJECTED"],
    [429, "VOICE_PROVIDER_RATE_LIMITED"],
  ] as const)("classifies provider status %i as %s", (status, code) => {
    expect(
      classifyFishProviderError(status, "Bollywood Villain").code,
    ).toBe(code);
  });

  it("names the affected teacher for a missing voice reference", () => {
    const error = classifyFishProviderError(
      400,
      "Bollywood Villain",
      { reason: "Reference not found" },
    );
    expect(error.code).toBe("VOICE_ID_NOT_FOUND");
    expect(error.message).toContain("Bollywood Villain");
  });
});
