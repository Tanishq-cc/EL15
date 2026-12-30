import { describe, expect, it } from "vitest";
import {
  calculateAttemptXp,
  calculateStreak,
  getLevelForXp,
  buildDailyChallenges,
  achievementUnlocked,
} from "../app/lib/gamification";
import type { LearningAttempt, ConceptProgress } from "../app/lib/learning-types";

describe("server gamification calculations", () => {
  it("calculates levels and XP thresholds", () => {
    expect(getLevelForXp(0).level).toBe("Rookie");
    expect(getLevelForXp(300).level).toBe("Curious Mind");
    expect(getLevelForXp(750).level).toBe("Brain Boss");
    expect(getLevelForXp(1_500).level).toBe("Genius");
    expect(getLevelForXp(3_000).level).toBe("Legendary Learner");
  });

  it("adds lesson, improvement, perfect and mastery XP only through real attempts", () => {
    const previous: LearningAttempt[] = [{
      id: "previous",
      topic: "Fractions",
      score: 5,
      teacherId: "professor",
      attemptType: "lesson",
      conceptIds: ["numerator"],
      createdAt: "2026-12-29T10:00:00.000Z",
    }];
    const attempt: LearningAttempt = {
      id: "current",
      topic: "Fractions",
      score: 10,
      teacherId: "professor",
      attemptType: "lesson",
      conceptIds: ["numerator"],
      createdAt: "2026-12-30T10:00:00.000Z",
    };
    const concepts: ConceptProgress[] = [{
      conceptId: "numerator",
      title: "Numerator",
      understoodCount: 3,
      misunderstoodCount: 1,
      lastSeenAt: "2026-12-30T10:00:00.000Z",
    }];

    expect(calculateAttemptXp(attempt, previous, concepts)).toBe(195);
  });

  it("calculates consecutive UTC streaks reliably", () => {
    const streak = calculateStreak([
      "2026-12-30T14:00:00.000Z",
      "2026-12-29T14:00:00.000Z",
      "2026-12-28T14:00:00.000Z",
    ], new Date("2026-12-30T18:00:00.000Z"));
    expect(streak).toBe(3);
  });

  it("does not unlock achievements without real evidence", () => {
    expect(achievementUnlocked("first_lesson", [], [], 0)).toBe(false);
    expect(achievementUnlocked(
      "five_lessons",
      Array.from({ length: 5 }, (_, index) => ({
        id: String(index),
        topic: "Topic",
        score: 8,
        teacherId: "coach" as const,
        attemptType: "lesson" as const,
        conceptIds: [],
        createdAt: `2026-12-${String(index + 20).padStart(2, "0")}T10:00:00.000Z`,
      })),
      [],
      0,
    )).toBe(true);
  });

  it("builds daily challenges from attempts without fake progress", () => {
    const attempts: LearningAttempt[] = [{
      id: "one",
      topic: "Fractions",
      score: 8,
      teacherId: "coach",
      attemptType: "lesson",
      conceptIds: ["numerator"],
      createdAt: "2026-12-30T10:00:00.000Z",
    }];
    const challenges = buildDailyChallenges(
      attempts,
      [],
      new Date("2026-12-30T18:00:00.000Z"),
    );
    expect(challenges[0].completed).toBe(true);
    expect(challenges[2].title).toBe("Coach Challenge");
  });
});
