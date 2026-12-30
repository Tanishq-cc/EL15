import { describe, expect, it } from "vitest";
import { buildLearningProfile } from "../app/lib/learning-store";
import type { ConceptProgress, LearningAttempt } from "../app/lib/learning-types";

describe("learning profile aggregation", () => {
  it("computes real topic averages, mastery, and strongest/improvement lists", () => {
    const attempts: LearningAttempt[] = [
      {
        id: "one",
        topic: "Binary search",
        score: 9,
        xpEarned: 70,
        teacherId: "professor",
        attemptType: "lesson",
        conceptIds: ["middle-check"],
        createdAt: "2026-12-29T10:00:00.000Z",
      },
      {
        id: "two",
        topic: "Binary search",
        score: 8,
        teacherId: "professor",
        attemptType: "reteach",
        conceptIds: ["middle-check"],
        createdAt: "2026-12-30T10:00:00.000Z",
      },
      {
        id: "three",
        topic: "Recursion",
        score: 3,
        teacherId: "coach",
        attemptType: "lesson",
        conceptIds: ["base-case"],
        createdAt: "2026-12-30T11:00:00.000Z",
      },
    ];
    const concepts: ConceptProgress[] = [
      {
        conceptId: "base-case",
        title: "Base case",
        understoodCount: 0,
        misunderstoodCount: 2,
        lastSeenAt: "2026-12-30T11:00:00.000Z",
      },
    ];

    const profile = buildLearningProfile(
      "a".repeat(43),
      attempts,
      concepts,
      "2026-12-30T11:00:00.000Z",
      undefined,
      "Ava",
    );

    expect(profile.studentName).toBe("Ava");
    expect(profile.attempts.find((attempt) => attempt.id === "one")?.xpEarned).toBe(70);
    expect(profile.attempts.find((attempt) => attempt.id === "two")?.xpEarned).toBe(0);
    expect(profile.averageScore).toBe(6.7);
    expect(profile.totalLessons).toBe(2);
    expect(profile.strongestTopics[0].topic).toBe("Binary search");
    expect(profile.strongestTopics[0].mastery).toBe("Mastered");
    expect(profile.improvementTopics[0].topic).toBe("Recursion");
    expect(profile.concepts[0].misunderstoodCount).toBe(2);
  });

  it("returns an empty profile without inventing statistics", () => {
    const profile = buildLearningProfile(
      "b".repeat(43),
      [],
      [],
      "2026-12-30T11:00:00.000Z",
    );

    expect(profile.totalLessons).toBe(0);
    expect(profile.averageScore).toBe(0);
    expect(profile.streak).toBe(0);
    expect(profile.topics).toEqual([]);
  });
});
