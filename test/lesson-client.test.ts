import { afterEach, describe, expect, it, vi } from "vitest";
import { generateLesson, prefetchLesson } from "../app/lib/lesson-client";

const fetchMock = vi.fn<typeof fetch>();

describe("lesson prefetch", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("reuses the selection-step request when the lesson page asks for the same lesson", async () => {
    const topic = "prefetch deduplication test";
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      topic,
      teacher: "professor",
      angerLevel: 2,
      lesson: {
        explanation: "Gravity pulls objects with mass toward one another.",
        analogy: { label: "A stretched sheet", detail: "Heavy objects curve the sheet." },
        practicalExample: "Earth pulls a dropped ball toward the ground.",
        takeaways: ["Mass creates gravity.", "More mass means more pull.", "Distance weakens the pull."],
        concepts: [
          { id: "mass", title: "Mass", detail: "Mass is the amount of matter." },
          { id: "distance", title: "Distance", detail: "Farther objects pull less strongly." },
          { id: "orbit", title: "Orbit", detail: "Gravity can keep objects moving around one another." },
        ],
        teacherDialogue: "Eyes on the board.",
        comprehensionQuestion: "What happens when distance increases?",
      },
      contextToken: "a".repeat(43),
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);

    const prefetch = prefetchLesson({
      topic,
      teacherId: "professor",
      angerLevel: 2,
    });
    const pageRequest = generateLesson({
      topic,
      teacher: "professor",
      angerLevel: 2,
      variation: 0,
    });

    await expect(Promise.all([prefetch, pageRequest])).resolves.toMatchObject([
      { topic, teacher: "professor" },
      { topic, teacher: "professor" },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
