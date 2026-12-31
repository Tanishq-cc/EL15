import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelTeacherAudio,
  getTeacherAudio,
} from "../app/lib/teacher-audio-client";

const fetchMock = vi.fn<typeof fetch>();

describe("teacher audio request cache", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("shares one in-flight request for identical lesson paragraphs", async () => {
    fetchMock.mockResolvedValue(new Response(new Blob(["fish-audio"], {
      type: "audio/mpeg",
    }), {
      status: 200,
      headers: { "Content-Type": "audio/mpeg" },
    }));
    vi.stubGlobal("fetch", fetchMock);

    const first = getTeacherAudio("professor", 2, "First paragraph.");
    const duplicate = getTeacherAudio("professor", 2, "First paragraph.");

    expect(duplicate).toBe(first);
    await expect(first).resolves.toMatchObject({ type: "audio/mpeg", size: 10 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("cancels a pending Fish request and allows a clean retry", async () => {
    fetchMock.mockImplementation((_input, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        reject(new DOMException("Aborted", "AbortError"));
      }, { once: true });
    }));
    vi.stubGlobal("fetch", fetchMock);

    const pending = getTeacherAudio("professor", 2, "Cancelable paragraph.");
    cancelTeacherAudio("professor", 2, "Cancelable paragraph.");

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    const retry = getTeacherAudio("professor", 2, "Cancelable paragraph.");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    cancelTeacherAudio("professor", 2, "Cancelable paragraph.");
    await expect(retry).rejects.toMatchObject({ name: "AbortError" });
  });
});
