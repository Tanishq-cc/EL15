import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { create } = vi.hoisted(() => ({ create: vi.fn() }));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    interactions = { create };
  },
}));

import { AiServiceError, explainTopic, gradeAnswer, reteachConcept } from "../app/lib/ai";
import {
  ExplainRequestSchema,
  GradeRequestSchema,
  type ExplainRequest,
} from "../app/lib/ai-schemas";
import { teachers } from "../app/lib/teachers";

function lessonOutput() {
  return {
    explanation: "Gravity attracts objects with mass toward one another.",
    analogy: {
      label: "A stretched sheet",
      detail: "A heavy ball bends a stretched sheet, guiding a smaller ball toward it.",
    },
    practicalExample: "Earth's gravity keeps the Moon in orbit.",
    takeaways: ["Mass creates gravity.", "Gravity pulls objects together.", "Distance affects its strength."],
    concepts: [
      { id: "mass", title: "Mass", detail: "Objects with mass attract each other." },
      { id: "attraction", title: "Attraction", detail: "Gravity pulls masses toward each other." },
      { id: "distance", title: "Distance", detail: "Gravity weakens as objects move farther apart." },
    ],
    comprehensionQuestion: "How does gravity affect the Moon?",
  };
}

function gradeOutput(overrides: Record<string, unknown> = {}) {
  return {
    score: 10,
    correctPoints: ["Gravity attracts objects with mass."],
    missingPoints: [],
    incorrectPoints: [],
    teacherReaction: "A colorful teacher-specific reaction.",
    nextQuestion: "What happens when objects move farther apart?",
    targetedConceptId: "",
    ...overrides,
  };
}

function modelResponse(output: unknown) {
  return { output_text: JSON.stringify(output) };
}

const baseExplainRequest: ExplainRequest = {
  topic: "gravity",
  teacher: "professor",
  angerLevel: 1,
};

beforeEach(() => {
  process.env.GEMINI_API_KEY = "test-key";
  process.env.LESSON_CONTEXT_SECRET = "test-context-secret";
  create.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("lesson generation", () => {
  for (const teacher of teachers) {
    for (const angerLevel of [1, 2, 3] as const) {
      it(`uses ${teacher.id}'s level ${angerLevel} dialogue`, async () => {
        create.mockResolvedValueOnce(modelResponse(lessonOutput()));

        const result = await explainTopic({
          ...baseExplainRequest,
          teacher: teacher.id,
          angerLevel,
        });

        expect(result.lesson.teacherDialogue).toBe(teacher.lessonDialogue[angerLevel - 1]);
        expect(result.contextToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
        expect(create.mock.calls[0][0].generation_config).toMatchObject({
          thinking_level: "low",
        });
        const prompt = JSON.parse(create.mock.calls[0][0].input);
        expect(prompt.teacher.teacherVoice).toBe(teacher.teachingVoice);
        expect(prompt.angerLevel).toBe(angerLevel);
      });
    }
  }

  it("rejects an explanation over 150 words", async () => {
    create.mockResolvedValueOnce(modelResponse({
      ...lessonOutput(),
      explanation: Array.from({ length: 151 }, () => "word").join(" "),
    }));

    await expect(explainTopic(baseExplainRequest)).rejects.toMatchObject({
      code: "AI_RESPONSE_INVALID",
    });
  });

  it("rejects malformed provider JSON", async () => {
    create
      .mockResolvedValueOnce({ output_text: "not json" })
      .mockResolvedValueOnce({ output_text: "still not json" });

    await expect(explainTopic(baseExplainRequest)).rejects.toMatchObject({
      code: "AI_RESPONSE_INVALID",
    });
  });

  it("validates request fields including empty topics and unsupported anger levels", () => {
    expect(ExplainRequestSchema.safeParse({
      ...baseExplainRequest,
      variation: 0,
    }).success).toBe(true);
    expect(ExplainRequestSchema.safeParse({
      ...baseExplainRequest,
      topic: " ",
    }).success).toBe(false);
    expect(ExplainRequestSchema.safeParse({
      ...baseExplainRequest,
      angerLevel: 4,
    }).success).toBe(false);
  });
});

describe("answer evaluation", () => {
  it.each([
    ["correct", gradeOutput(), "SOLID UNDERSTANDING"],
    [
      "partially correct",
      gradeOutput({
        score: 6,
        correctPoints: ["Gravity attracts objects with mass."],
        missingPoints: ["Gravity becomes weaker over greater distances."],
        targetedConceptId: "distance",
      }),
      "PARTIALLY UNDERSTOOD",
    ],
    [
      "incorrect",
      gradeOutput({
        score: 2,
        correctPoints: [],
        missingPoints: ["Gravity attracts objects with mass."],
        incorrectPoints: ["Gravity pushes all objects away from Earth."],
        targetedConceptId: "attraction",
      }),
      "NEEDS ANOTHER PASS",
    ],
  ])("returns structured feedback for a %s answer", async (_label, output, verdict) => {
    create
      .mockResolvedValueOnce(modelResponse(lessonOutput()))
      .mockResolvedValueOnce(modelResponse(output));
    const generated = await explainTopic({
      ...baseExplainRequest,
      angerLevel: 2,
    });

    const result = await gradeAnswer({
      topic: baseExplainRequest.topic,
      teacher: baseExplainRequest.teacher,
      angerLevel: 2,
      originalLessonContext: generated.lesson,
      contextToken: generated.contextToken,
      studentExplanation: "Gravity pulls things together.",
    });

    expect(result.verdict).toBe(verdict);
    expect(result.teacherReaction).toBe("A colorful teacher-specific reaction.");
    const gradingPrompt = JSON.parse(create.mock.calls[1][0].input);
    expect(gradingPrompt.teacher.teacherVoice).toBe(teachers[0].teachingVoice);
    expect(gradingPrompt.angerLevel).toBe(2);
    expect(create.mock.calls[1][0].response_format.schema.properties.targetedConceptId.enum)
      .toEqual(["mass", "attraction", "distance", ""]);
  });

  it("retries once when Gemini returns an evaluation that does not match the schema", async () => {
    create
      .mockResolvedValueOnce(modelResponse(lessonOutput()))
      .mockResolvedValueOnce(modelResponse(gradeOutput({ score: "10" })))
      .mockResolvedValueOnce(modelResponse(gradeOutput({ score: 8 })));
    const generated = await explainTopic({
      ...baseExplainRequest,
      angerLevel: 2,
    });

    const result = await gradeAnswer({
      topic: baseExplainRequest.topic,
      teacher: baseExplainRequest.teacher,
      angerLevel: 2,
      originalLessonContext: generated.lesson,
      contextToken: generated.contextToken,
      studentExplanation: "Gravity pulls things together.",
    });

    expect(result.score).toBe(8);
    expect(create).toHaveBeenCalledTimes(3);
    expect(JSON.parse(create.mock.calls[2][0].input).instruction)
      .toContain("previous response did not match the required schema");
  });

  it("keeps grading when the generated teacher reaction is too long", async () => {
    create
      .mockResolvedValueOnce(modelResponse(lessonOutput()))
      .mockResolvedValueOnce(modelResponse(gradeOutput({
        teacherReaction: "A reaction that exceeds the display limit. ".repeat(10),
      })));
    const generated = await explainTopic({
      ...baseExplainRequest,
      angerLevel: 2,
    });

    const result = await gradeAnswer({
      topic: baseExplainRequest.topic,
      teacher: baseExplainRequest.teacher,
      angerLevel: 2,
      originalLessonContext: generated.lesson,
      contextToken: generated.contextToken,
      studentExplanation: "Gravity pulls things together.",
    });

    expect(result.teacherReaction).toBe(teachers[0].reaction[1]);
  });

  it("returns useful feedback when no targeted concept was selected", async () => {
    create
      .mockResolvedValueOnce(modelResponse(lessonOutput()))
      .mockResolvedValueOnce(modelResponse(gradeOutput({
        score: 6,
        missingPoints: ["Gravity weakens as distance increases."],
        targetedConceptId: "",
      })));
    const generated = await explainTopic(baseExplainRequest);

    const result = await gradeAnswer({
      topic: baseExplainRequest.topic,
      teacher: baseExplainRequest.teacher,
      angerLevel: baseExplainRequest.angerLevel,
      originalLessonContext: generated.lesson,
      contextToken: generated.contextToken,
      studentExplanation: "Gravity pulls things together.",
    });

    expect(result.missingPoints).toEqual(["Gravity weakens as distance increases."]);
    expect(result.targetedConcept).toBeNull();
  });

  it("rejects an empty student answer", () => {
    expect(GradeRequestSchema.safeParse({
      topic: "gravity",
      teacher: "professor",
      angerLevel: 1,
      originalLessonContext: {},
      contextToken: "x".repeat(43),
      studentExplanation: " ",
    }).success).toBe(false);
  });

  it("rejects modified lesson context before asking Gemini to grade it", async () => {
    create.mockResolvedValueOnce(modelResponse(lessonOutput()));
    const generated = await explainTopic(baseExplainRequest);

    await expect(gradeAnswer({
      topic: baseExplainRequest.topic,
      teacher: baseExplainRequest.teacher,
      angerLevel: baseExplainRequest.angerLevel,
      originalLessonContext: {
        ...generated.lesson,
        explanation: "Tampered lesson context.",
      },
      contextToken: generated.contextToken,
      studentExplanation: "Gravity attracts objects.",
    })).rejects.toBeInstanceOf(AiServiceError);

    expect(create).toHaveBeenCalledTimes(1);
  });

  it("maps provider failures and timeouts to safe service errors", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const providerError = Object.assign(new Error("private provider details"), {
      status: 503,
    });
    create.mockRejectedValueOnce(providerError);
    await expect(explainTopic(baseExplainRequest)).rejects.toMatchObject({
      code: "AI_PROVIDER_ERROR",
    });
    expect(log).toHaveBeenCalledWith("Gemini provider request failed:", {
      name: "Error",
      status: 503,
    });

    const timeout = new Error("request timed out");
    timeout.name = "TimeoutError";
    create.mockRejectedValueOnce(timeout);
    await expect(explainTopic(baseExplainRequest)).rejects.toMatchObject({
      code: "AI_TIMEOUT",
    });
    expect(log).toHaveBeenCalled();
  });
});

describe("targeted reteaching", () => {
  it("returns focused content for one lesson concept", async () => {
    create
      .mockResolvedValueOnce(modelResponse(lessonOutput()))
      .mockResolvedValueOnce(modelResponse({
        explanation: "Gravity gets weaker as the distance between two objects grows.",
        analogy: {
          title: "A fading sound",
          detail: "A sound is quieter farther from its source; gravity's pull also weakens with distance.",
        },
        practicalExample: "A satellite farther from Earth feels a weaker gravitational pull.",
        followUpQuestion: "How does increasing distance change gravity's pull?",
      }));
    const generated = await explainTopic(baseExplainRequest);

    const result = await reteachConcept({
      topic: baseExplainRequest.topic,
      teacher: baseExplainRequest.teacher,
      angerLevel: baseExplainRequest.angerLevel,
      originalLessonContext: generated.lesson,
      contextToken: generated.contextToken,
      misunderstoodConceptId: "distance",
    });

    expect(result.followUpQuestion).toContain("distance");
    const modelInput = JSON.parse(create.mock.calls[1][0].input);
    expect(modelInput.misunderstoodConcept.id).toBe("distance");
  });

  it("rejects invalid reteach output", async () => {
    create
      .mockResolvedValueOnce(modelResponse(lessonOutput()))
      .mockResolvedValueOnce(modelResponse({ explanation: "incomplete" }))
      .mockResolvedValueOnce(modelResponse({ explanation: "still incomplete" }));
    const generated = await explainTopic(baseExplainRequest);

    await expect(reteachConcept({
      topic: baseExplainRequest.topic,
      teacher: baseExplainRequest.teacher,
      angerLevel: baseExplainRequest.angerLevel,
      originalLessonContext: generated.lesson,
      contextToken: generated.contextToken,
      misunderstoodConceptId: "distance",
    })).rejects.toMatchObject({ code: "AI_RESPONSE_INVALID" });
  });
});
