import type { ChallengeQuestion } from "./ai-schemas";

export type ChallengeAnswerResult = {
  question: ChallengeQuestion;
  correct: boolean;
};

export function isChallengeAnswerCorrect(question: ChallengeQuestion, answer: string) {
  const normalize = (value: string) =>
    value.toLowerCase().trim().replace(/[.!?,;:]/g, "").replace(/\s+/g, " ");
  const expected = [question.answer, ...(question.acceptedAnswers ?? [])].map(normalize);
  return expected.includes(normalize(answer));
}

export function summarizeChallenge(results: ChallengeAnswerResult[]) {
  return {
    score: results.filter((result) => result.correct).length,
    total: results.length,
    weakConceptIds: [...new Set(results
      .filter((result) => !result.correct)
      .map((result) => result.question.conceptId))],
  };
}
