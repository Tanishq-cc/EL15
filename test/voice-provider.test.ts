import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { synthesizeTeacherVoice } from "../app/lib/voice-provider";

const fetchMock = vi.fn<typeof fetch>();

describe("Fish Audio synthesis request", () => {
  beforeEach(() => {
    vi.stubEnv("FISH_API_KEY", "unit-test-key");
    vi.stubEnv("FISH_MODEL", "s3-pro-free");
    vi.stubEnv("FISH_VOICE_ANGRY_PROFESSOR", "unit-test-reference");
    fetchMock.mockReset().mockResolvedValue(
      new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { "Content-Type": "audio/mpeg" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uses Fish authentication, model, reference ID, and MP3 output", async () => {
    const audio = await synthesizeTeacherVoice("professor", "A short voice test.");

    expect(audio).toBeInstanceOf(Uint8Array);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.fish.audio/v1/tts");
    expect(options?.method).toBe("POST");
    expect(new Headers(options?.headers).get("authorization")).toBe("Bearer unit-test-key");
    expect(new Headers(options?.headers).get("model")).toBe("s3-pro-free");
    expect(JSON.parse(String(options?.body))).toEqual({
      text: "A short voice test.",
      reference_id: "unit-test-reference",
      format: "mp3",
    });
  });
});
