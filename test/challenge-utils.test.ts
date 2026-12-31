import { describe, expect, it } from "vitest";
import type { ChallengeQuestion } from "../app/lib/ai-schemas";
import {
  isChallengeAnswerCorrect,
  summarizeChallenge,
} from "../app/lib/challenge-utils";

function question(
  type: ChallengeQuestion["type"],
  answer: string,
  overrides: Partial<ChallengeQuestion> = {},
): ChallengeQuestion {
  return {
    id: `${type}-question`,
    type,
    prompt: "Check the lesson concept.",
    difficulty: "easy",
    conceptId: "main-idea",
    answer,
    explanation: "This follows the lesson.",
    applicationQuestion: false,
    ...overrides,
  };
}

describe("challenge scoring", () => {
  it("checks multiple-choice, true/false, and accepted short-answer forms", () => {
    expect(isChallengeAnswerCorrect(
      question("multiple-choice", "Middle value", { choices: ["Start", "Middle value", "End", "None"] }),
      "middle VALUE!",
    )).toBe(true);
    expect(isChallengeAnswerCorrect(question("true-false", "True"), "TRUE")).toBe(true);
    expect(isChallengeAnswerCorrect(
      question("short-answer", "farther apart", { acceptedAnswers: ["greater distance"] }),
      "greater distance",
    )).toBe(true);
    expect(isChallengeAnswerCorrect(question("short-answer", "farther apart"), "closer together")).toBe(false);
  });

  it("counts actual answers and returns distinct concepts missed", () => {
    const first = question("multiple-choice", "A", { conceptId: "search-step" });
    const second = question("true-false", "True", { conceptId: "search-step" });
    const third = question("short-answer", "farther apart", { conceptId: "distance" });
    const summary = summarizeChallenge([
      { question: first, correct: true },
      { question: second, correct: false },
      { question: third, correct: false },
    ]);

    expect(summary).toEqual({
      score: 1,
      total: 3,
      weakConceptIds: ["search-step", "distance"],
    });
  });
});
