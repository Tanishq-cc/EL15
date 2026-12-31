import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { create } = vi.hoisted(() => ({ create: vi.fn() }));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    interactions = { create };
  },
}));

import {
  AiServiceError,
  answerFollowUp,
  explainTopic,
  generateStudySet,
  gradeAnswer,
  reteachConcept,
} from "../app/lib/ai";
import {
  ExplainRequestSchema,
  GradeRequestSchema,
  type ExplainRequest,
  type SmartGraph,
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
    suggestedQuestions: [
      "How does gravity change with distance?",
      "Why does Earth keep the Moon nearby?",
      "What would happen if gravity were weaker?",
    ],
    clarificationQuestion: null,
    uncertaintyNote: null,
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

function followUpOutput(overrides: Record<string, unknown> = {}) {
  return {
    answer: "The idea works because each step uses information from the earlier step.",
    speechBubble: "Watch how the steps connect!",
    relatedConceptIds: ["attraction"],
    graph: null,
    diagram: null,
    uncertaintyNote: null,
    conceptSignals: [{ conceptId: "attraction", signal: "neutral" }],
    ...overrides,
  };
}

function smartGraph(overrides: Record<string, unknown> = {}) {
  return {
    type: "function",
    title: "A simple quadratic curve",
    xAxisLabel: "Input x (illustrative)",
    yAxisLabel: "Output y = x² (illustrative)",
    legend: null,
    dataNature: "illustrative",
    equation: "y = x²",
    points: [-3, -2, -1, 0, 1, 2, 3].map((x) => ({ x, y: x * x })),
    teacherExplanation: "Each input is multiplied by itself to find its output.",
    interpretation: "The curve rises on both sides of its lowest point.",
    howToRead: "Choose an x value, then follow the curve to find its matching y value.",
    ...overrides,
  };
}

function chartGraph(type: Exclude<SmartGraph["type"], "function">): SmartGraph {
  const isPie = type === "pie";
  const isBar = type === "bar";
  return {
    type,
    title: `Illustrative ${type} example`,
    xAxisLabel: isPie ? null : isBar ? "Category" : "Input (units)",
    yAxisLabel: isPie ? null : "Output (units)",
    legend: null,
    dataNature: "illustrative",
    equation: null,
    points: isPie || isBar
      ? [{ x: "A", y: 2 }, { x: "B", y: 5 }, { x: "C", y: 3 }]
      : [{ x: 1, y: 2 }, { x: 2, y: 5 }, { x: 3, y: 3 }],
    teacherExplanation: "These example values show how to read the chart.",
    interpretation: "The values change across these example points.",
    howToRead: "Read a category or input and compare its matching value.",
  };
}

function studySetOutput() {
  return {
    questions: [
      {
        id: "q-mass",
        type: "multiple-choice",
        prompt: "What do objects with mass do?",
        difficulty: "easy",
        conceptId: "mass",
        choices: ["Attract one another", "Disappear", "Stop moving", "Become lighter"],
        answer: "Attract one another",
        explanation: "The lesson explains that masses attract each other.",
        applicationQuestion: false,
      },
      {
        id: "q-attraction",
        type: "true-false",
        prompt: "Gravity pulls masses toward one another.",
        difficulty: "medium",
        conceptId: "attraction",
        answer: "True",
        explanation: "Gravity is an attractive force between masses.",
        applicationQuestion: false,
      },
      {
        id: "q-distance",
        type: "short-answer",
        prompt: "What happens to gravity as two objects move farther apart?",
        difficulty: "hard",
        conceptId: "distance",
        answer: "It gets weaker",
        acceptedAnswers: ["The pull becomes weaker"],
        explanation: "The lesson says gravity weakens with distance.",
        applicationQuestion: true,
      },
    ],
    cards: [
      {
        id: "card-mass",
        front: "What is mass?",
        back: "Mass describes how much matter an object has.",
        example: "A bowling ball has more mass than a tennis ball.",
        relatedTopic: "Other topic",
        conceptId: "mass",
        difficulty: "easy",
      },
      {
        id: "card-attraction",
        front: "What does gravity do?",
        back: "Gravity attracts objects that have mass.",
        example: null,
        relatedTopic: "Other topic",
        conceptId: "attraction",
        difficulty: "medium",
      },
      {
        id: "card-distance",
        front: "How does distance affect gravity?",
        back: "Gravity's pull becomes weaker as distance increases.",
        example: null,
        relatedTopic: "Other topic",
        conceptId: "distance",
        difficulty: "hard",
      },
    ],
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
  process.env.GEMINI_MODEL = "";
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
        expect(create.mock.calls[0][0].model).toBe("gemini-3.5-flash-lite");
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

  it("adds a mathematically validated graph when the lesson benefits from one", async () => {
    create.mockResolvedValueOnce(modelResponse({
      ...lessonOutput(),
      graph: smartGraph(),
    }));

    const result = await explainTopic({ ...baseExplainRequest, topic: "quadratic equations" });

    expect(result.lesson.graph?.type).toBe("function");
    expect(result.lesson.graph?.dataNature).toBe("illustrative");
  });

  it("uses matched CSV curriculum prompts and asks Gemini for topics absent from that question bank", async () => {
    create
      .mockResolvedValueOnce(modelResponse(lessonOutput()))
      .mockResolvedValueOnce(modelResponse(lessonOutput()));

    await explainTopic({ ...baseExplainRequest, topic: "Binary search" });
    await explainTopic({ ...baseExplainRequest, topic: "Rust borrow checker" });

    const matchedPrompt = JSON.parse(create.mock.calls[0][0].input);
    const freshPrompt = JSON.parse(create.mock.calls[1][0].input);
    expect(matchedPrompt.curriculumQuestions).toEqual(expect.arrayContaining([
      expect.objectContaining({ topic: "Binary search" }),
    ]));
    expect(freshPrompt.curriculumQuestions).toEqual([]);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("returns an explicit clarification prompt for an ambiguous topic", async () => {
    create.mockResolvedValueOnce(modelResponse({
      ...lessonOutput(),
      clarificationQuestion: "Do you mean Java the programming language or the island?",
    }));

    const result = await explainTopic({ ...baseExplainRequest, topic: "Java" });

    expect(result.lesson.clarificationQuestion).toContain("programming language");
  });

  it.each(["line", "bar", "pie", "scatter"] as const)(
    "validates and returns a %s lesson graph",
    async (type) => {
      create.mockResolvedValueOnce(modelResponse({
        ...lessonOutput(),
        graph: chartGraph(type),
      }));

      const result = await explainTopic(baseExplainRequest);

      expect(result.lesson.graph?.type).toBe(type);
    },
  );

  it("omits a graph for a common word and drops an invalid generated function", async () => {
    create
      .mockResolvedValueOnce(modelResponse({ ...lessonOutput(), graph: null }))
      .mockResolvedValueOnce(modelResponse({
        ...lessonOutput(),
        graph: smartGraph({
          points: [{ x: -2, y: -4 }, { x: 0, y: 0 }, { x: 2, y: 4 }],
        }),
      }));

    const commonWord = await explainTopic({ ...baseExplainRequest, topic: "serendipity" });
    const invalidGraph = await explainTopic({ ...baseExplainRequest, topic: "quadratic equations" });

    expect(commonWord.lesson.graph).toBeUndefined();
    expect(invalidGraph.lesson.graph).toBeUndefined();
  });

  describe("context-aware teacher follow-up", () => {
    for (const teacher of teachers) {
      it(`keeps ${teacher.id}'s voice and the conversation's learning memory`, async () => {
        create
          .mockResolvedValueOnce(modelResponse(lessonOutput()))
          .mockResolvedValueOnce(modelResponse(followUpOutput()));
        const generated = await explainTopic({
          ...baseExplainRequest,
          teacher: teacher.id,
          angerLevel: 3,
        });

        const result = await answerFollowUp({
          topic: "gravity",
          teacher: teacher.id,
          angerLevel: 3,
          originalLessonContext: generated.lesson,
          contextToken: generated.contextToken,
          question: "Can you explain that one more time?",
          action: "steps",
          learnerMemory: {
            repeatedQuestions: ["How does distance affect the pull?"],
            strugglingConceptIds: ["distance"],
            understoodConceptIds: ["mass"],
          },
          conversationHistory: [
            { role: "student", text: "What is gravity?" },
            { role: "teacher", text: "Gravity attracts objects that have mass." },
          ],
        });

        const prompt = JSON.parse(create.mock.calls[1][0].input);
        expect(prompt.teacher.teacherVoice).toBe(teacher.teachingVoice);
        expect(prompt.angerLevel).toBe(3);
        expect(prompt.conversationHistory).toHaveLength(2);
        expect(prompt.learnerMemory.strugglingConceptIds).toEqual(["distance"]);
        expect(result.conceptSignals).toEqual([
          { conceptId: "attraction", signal: "neutral" },
        ]);
      });
    }

    it("returns only a mathematically validated graph for a graph action", async () => {
      create
        .mockResolvedValueOnce(modelResponse(lessonOutput()))
        .mockResolvedValueOnce(modelResponse(followUpOutput({ graph: smartGraph() })));
      const generated = await explainTopic(baseExplainRequest);
      const answer = await answerFollowUp({
        topic: "gravity",
        teacher: "professor",
        angerLevel: 1,
        originalLessonContext: generated.lesson,
        contextToken: generated.contextToken,
        question: "Show me a graph",
        action: "graph",
      });

      expect(answer.graph?.type).toBe("function");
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

describe("challenge and revision generation", () => {
  it("builds lesson-linked questions and prioritizes cards for concepts needing work", async () => {
    create
      .mockResolvedValueOnce(modelResponse(lessonOutput()))
      .mockResolvedValueOnce(modelResponse(studySetOutput()));
    const generated = await explainTopic(baseExplainRequest);
    const studySet = await generateStudySet({
      topic: "gravity",
      teacher: "professor",
      angerLevel: baseExplainRequest.angerLevel,
      originalLessonContext: generated.lesson,
      contextToken: generated.contextToken,
      weakConceptIds: ["distance"],
      variation: 0,
    });

    expect(studySet.questions).toHaveLength(3);
    expect(studySet.cards[0]?.conceptId).toBe("distance");
    expect(studySet.cards.every((card) => card.relatedTopic === "gravity")).toBe(true);
    expect(JSON.parse(create.mock.calls[1][0].input).variation).toBe(0);
    expect(JSON.parse(create.mock.calls[1][0].input).teacher.teacherVoice)
      .toBe(teachers[0].teachingVoice);
  });

  it("returns new questions for an explicit retry variation", async () => {
    create
      .mockResolvedValueOnce(modelResponse(lessonOutput()))
      .mockResolvedValueOnce(modelResponse(studySetOutput()))
      .mockResolvedValueOnce(modelResponse({
        ...studySetOutput(),
        questions: studySetOutput().questions.map((question) => ({
          ...question,
          id: `${question.id}-retry`,
          prompt: `Second attempt: ${question.prompt}`,
        })),
      }));
    const generated = await explainTopic(baseExplainRequest);
    const baseRequest = {
      topic: "gravity",
      teacher: "professor" as const,
      angerLevel: baseExplainRequest.angerLevel,
      originalLessonContext: generated.lesson,
      contextToken: generated.contextToken,
      weakConceptIds: [],
    };
    const first = await generateStudySet({ ...baseRequest, variation: 0 });
    const retry = await generateStudySet({
      ...baseRequest,
      variation: 1,
      previousQuestionPrompts: first.questions.map((question) => question.prompt),
    });

    expect(retry.questions[0]?.prompt).not.toBe(first.questions[0]?.prompt);
    expect(JSON.parse(create.mock.calls[2][0].input).variation).toBe(1);
    expect(JSON.parse(create.mock.calls[2][0].input).previousQuestionPrompts)
      .toEqual(first.questions.map((question) => question.prompt));
  });
});
