import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  synthesizeTeacherVoice,
  synthesizeTeacherVoiceStream,
} from "../app/lib/voice-provider";

const fetchMock = vi.fn<typeof fetch>();

describe("Fish Audio synthesis request", () => {
  beforeEach(() => {
    vi.stubEnv("FISH_API_KEY", "unit-test-key");
    vi.stubEnv("FISH_MODEL", "s3-pro-free");
    vi.stubEnv("FISH_VOICE_ANGRY_PROFESSOR", "unit-test-reference");
    vi.stubEnv("FISH_VOICE_DISAPPOINTED_PARENT", "parent-test-reference");
    vi.stubEnv("FISH_VOICE_BOLLYWOOD_VILLAIN", "villain-test-reference");
    vi.stubEnv("FISH_VOICE_OVEREXCITED_TEACHER", "coach-test-reference");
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
      latency: "low",
    });
  });

  it.each([
    ["professor", "unit-test-reference"],
    ["parent", "parent-test-reference"],
    ["villain", "villain-test-reference"],
    ["coach", "coach-test-reference"],
  ] as const)("uses the configured Fish voice ID for %s", async (teacherId, referenceId) => {
    await synthesizeTeacherVoice(teacherId, "A teacher voice test.");

    const [, options] = fetchMock.mock.calls[0];
    expect(JSON.parse(String(options?.body))).toMatchObject({
      reference_id: referenceId,
    });
  });

  it.each(["s3-pro-free", "s3-pro"])(
    "keeps model %s selectable while requesting low-latency output",
    async (model) => {
      vi.stubEnv("FISH_MODEL", model);
      await synthesizeTeacherVoice("professor", "Fast Fish Audio.");

      const [, options] = fetchMock.mock.calls[0];
      expect(new Headers(options?.headers).get("model")).toBe(model);
      expect(JSON.parse(String(options?.body))).toMatchObject({
        reference_id: "unit-test-reference",
        latency: "low",
      });
    },
  );

  it("streams a long lesson as one ordered Fish response instead of waiting for parallel full buffers", async () => {
    const text = Array.from({ length: 5 }, (_, index) =>
      `${index}${"x".repeat(599)}`,
    ).join(" ");
    fetchMock.mockResolvedValue(new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([1]));
        controller.enqueue(new Uint8Array([2]));
        controller.close();
      },
    }), {
      status: 200,
      headers: { "Content-Type": "audio/mpeg" },
    }));

    const audio = await synthesizeTeacherVoice("professor", text);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(Array.from(audio)).toEqual([1, 2]);
    const [, options] = fetchMock.mock.calls[0];
    expect(JSON.parse(String(options?.body))).toMatchObject({
      text,
      latency: "low",
    });
  });

  it("cancels the upstream stream when the caller aborts", async () => {
    let cancelled = false;
    fetchMock.mockResolvedValue(new Response(new ReadableStream({
      pull() {
        return new Promise(() => {});
      },
      cancel() {
        cancelled = true;
      },
    }), {
      status: 200,
      headers: { "Content-Type": "audio/mpeg" },
    }));

    const controller = new AbortController();
    const stream = await synthesizeTeacherVoiceStream(
      "professor",
      "Cancelable speech.",
      controller.signal,
    );
    const reader = stream.getReader();
    const read = reader.read();
    controller.abort();
    const [, options] = fetchMock.mock.calls[0];
    expect((options?.signal as AbortSignal).aborted).toBe(true);
    await reader.cancel();
    await read.catch(() => undefined);

    expect(cancelled).toBe(true);
  });

  it("does not mistake an interrupted Fish stream for complete audio", async () => {
    fetchMock.mockResolvedValue(new Response(new ReadableStream({
      start(controller) {
        queueMicrotask(() => {
          controller.error(Object.assign(new Error("Disconnected"), {
            name: "ResponseAborted",
          }));
        });
      },
    }), {
      status: 200,
      headers: { "Content-Type": "audio/mpeg" },
    }));

    const stream = await synthesizeTeacherVoiceStream(
      "professor",
      "Disconnect-safe speech.",
    );

    await expect(stream.getReader().read()).rejects.toMatchObject({
      name: "ResponseAborted",
    });
  });

  it("reports a long-running audio timeout instead of returning partial audio as complete", async () => {
    const timeoutController = new AbortController();
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockImplementation((milliseconds) => {
      expect(milliseconds).toBe(240_000);
      return timeoutController.signal;
    });
    fetchMock.mockResolvedValue(new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([1]));
      },
    }), {
      status: 200,
      headers: { "Content-Type": "audio/mpeg" },
    }));

    const stream = await synthesizeTeacherVoiceStream("professor", "A long voice request.");
    const reader = stream.getReader();
    await reader.read();
    const read = reader.read();
    timeoutController.abort(new DOMException("Timed out", "TimeoutError"));

    await expect(read).rejects.toMatchObject({
      code: "VOICE_PROVIDER_TIMEOUT",
    });
    expect(timeoutSpy).toHaveBeenCalledOnce();
  });

  it("keeps streaming errors bounded by the maximum audio size", async () => {
    fetchMock.mockResolvedValue(new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(12 * 1024 * 1024 + 1));
        controller.close();
      },
    }), {
      status: 200,
      headers: { "Content-Type": "audio/mpeg" },
    }));

    await expect(synthesizeTeacherVoice("professor", "Large audio response."))
      .rejects.toMatchObject({ code: "VOICE_RESPONSE_INVALID" });
  });
});
