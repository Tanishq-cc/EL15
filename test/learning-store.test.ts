import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mongoState = vi.hoisted(() => ({
  profile: null as Record<string, unknown> | null,
  attempts: [] as Record<string, unknown>[],
  profileUpdates: vi.fn(),
  attemptInserts: vi.fn(),
}));

vi.mock("mongodb", () => ({
  MongoClient: class {
    async connect() {}

    db() {
      return {
        collection: (name: string) => name === "learning_profiles"
          ? {
              createIndex: vi.fn(),
              findOne: vi.fn(async () => mongoState.profile),
              updateOne: vi.fn(async (_filter, update) => {
                mongoState.profileUpdates();
                const changes = update as {
                  $set?: Record<string, unknown>;
                  $setOnInsert?: Record<string, unknown>;
                  $unset?: Record<string, unknown>;
                };
                mongoState.profile = {
                  ...mongoState.profile,
                  ...changes.$setOnInsert,
                  ...changes.$set,
                };
                if (changes.$unset && "attempts" in changes.$unset) {
                  delete mongoState.profile.attempts;
                }
              }),
              deleteOne: vi.fn(),
            }
          : {
              createIndex: vi.fn(),
              findOne: vi.fn(async (filter) =>
                mongoState.attempts.find((attempt) =>
                  Object.entries(filter as Record<string, unknown>)
                    .every(([key, value]) => attempt[key] === value),
                ) ?? null,
              ),
              find: vi.fn(() => {
                let maximum = Number.POSITIVE_INFINITY;
                const cursor = {
                  sort: () => cursor,
                  limit: (value: number) => {
                    maximum = value;
                    return cursor;
                  },
                  toArray: async () => mongoState.attempts.slice(-maximum).reverse(),
                };
                return cursor;
              }),
              insertOne: vi.fn(async (attempt) => {
                mongoState.attemptInserts();
                mongoState.attempts.push(attempt as Record<string, unknown>);
              }),
              updateOne: vi.fn(),
              deleteMany: vi.fn(),
            },
      };
    }
  },
}));

import { saveLearningAttempt } from "../app/lib/learning-store";

describe("learning attempt persistence", () => {
  beforeEach(() => {
    mongoState.profile = null;
    mongoState.attempts = [];
    mongoState.profileUpdates.mockClear();
    mongoState.attemptInserts.mockClear();
    vi.stubEnv("MONGODB_URI", "mongodb://learning-test");
    vi.stubEnv("MONGODB_DB", "eli5_test");
    vi.stubEnv("LESSON_CONTEXT_SECRET", "test-only-secret");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("stores the learner name, score, and awarded XP and ignores duplicate completions", async () => {
    const first = await saveLearningAttempt(
      "a".repeat(43),
      {
        topic: "Binary search",
        score: 10,
        teacherId: "professor",
        attemptType: "lesson",
        conceptIds: ["middle-check"],
        completionKey: "lesson:binary-search-session",
      },
      ["middle-check"],
      [],
      { "middle-check": "Check the middle value" },
      "Ava",
    );

    const savedAttempt = first.attempts[0];
    expect(first.studentName).toBe("Ava");
    expect(savedAttempt.score).toBe(10);
    expect(savedAttempt.xpEarned).toBeGreaterThan(0);
    expect(first.gamification.xp).toBe(savedAttempt.xpEarned);

    const duplicate = await saveLearningAttempt(
      "a".repeat(43),
      {
        topic: "Binary search",
        score: 10,
        teacherId: "professor",
        attemptType: "lesson",
        conceptIds: ["middle-check"],
        completionKey: "lesson:binary-search-session",
      },
      ["middle-check"],
      [],
      { "middle-check": "Check the middle value" },
      "Ava",
    );

    expect(duplicate.attempts).toHaveLength(1);
    expect(duplicate.concepts[0].understoodCount).toBe(1);
    expect(duplicate.gamification.xp).toBe(first.gamification.xp);
    expect(mongoState.profileUpdates).toHaveBeenCalledTimes(1);
    expect(mongoState.attemptInserts).toHaveBeenCalledTimes(1);
    expect(mongoState.attempts).toHaveLength(1);
    expect(mongoState.profile).not.toHaveProperty("attempts");
    expect(mongoState.attempts[0]).toMatchObject({
      score: 10,
      xpEarned: savedAttempt.xpEarned,
      studentName: "Ava",
    });
  });

  it("moves legacy embedded attempts into the attempts collection on save", async () => {
    mongoState.profile = {
      _id: "legacy-profile",
      studentKeyHash: "legacy-hash",
      studentName: "Ava",
      attempts: [{
        id: "legacy-attempt",
        topic: "Gravity",
        score: 7,
        teacherId: "parent",
        attemptType: "lesson",
        conceptIds: ["mass"],
        createdAt: "2026-12-29T10:00:00.000Z",
        completionKey: "lesson:legacy-gravity",
      }],
      conceptProgress: [],
      updatedAt: "2026-12-29T10:00:00.000Z",
      gamification: {
        xp: 0,
        awardKeys: [],
        achievementUnlockedAt: {},
        streakRewardDate: null,
      },
    };

    await saveLearningAttempt(
      "b".repeat(43),
      {
        topic: "Gravity",
        score: 8,
        teacherId: "parent",
        attemptType: "reteach",
        conceptIds: ["mass"],
        completionKey: "reteach:gravity-mass",
      },
      ["mass"],
      [],
      { mass: "Mass" },
      "Ava",
    );

    expect(mongoState.profile).not.toHaveProperty("attempts");
    expect(mongoState.attempts).toHaveLength(2);
    expect(mongoState.attempts).toContainEqual(
      expect.objectContaining({
        id: "legacy-attempt",
        score: 7,
        xpEarned: 0,
        studentName: "Ava",
      }),
    );
  });
});
