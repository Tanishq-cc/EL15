import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mongoState = vi.hoisted(() => ({
  profile: null as Record<string, unknown> | null,
  attempts: [] as Record<string, unknown>[],
  conversations: [] as Record<string, unknown>[],
  profileUpdates: vi.fn(),
  attemptInserts: vi.fn(),
}));

vi.mock("mongodb", () => ({
  MongoClient: class {
    async connect() {}

    db() {
      return {
        collection: (name: string) => {
          if (name === "learning_profiles") return {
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
            };
          if (name === "classroom_conversations") return {
            createIndex: vi.fn(),
            find: vi.fn((filter) => {
              const matches = mongoState.conversations.filter((conversation) =>
                Object.entries(filter as Record<string, unknown>)
                  .every(([key, value]) => conversation[key] === value),
              );
              let maximum = Number.POSITIVE_INFINITY;
              const cursor = {
                sort: () => cursor,
                limit: (value: number) => {
                  maximum = value;
                  return cursor;
                },
                toArray: async () => matches.slice(0, maximum),
              };
              return cursor;
            }),
            updateOne: vi.fn(async (filter, update) => {
              const criteria = filter as Record<string, unknown>;
              const changes = update as {
                $set?: Record<string, unknown>;
                $setOnInsert?: Record<string, unknown>;
              };
              const existingIndex = mongoState.conversations.findIndex((conversation) =>
                Object.entries(criteria).every(([key, value]) => conversation[key] === value),
              );
              if (existingIndex < 0) {
                mongoState.conversations.push({
                  ...changes.$setOnInsert,
                  ...changes.$set,
                });
              } else {
                mongoState.conversations[existingIndex] = {
                  ...mongoState.conversations[existingIndex],
                  ...changes.$set,
                };
              }
            }),
            deleteOne: vi.fn(async (filter) => {
              const criteria = filter as Record<string, unknown>;
              const existingIndex = mongoState.conversations.findIndex((conversation) =>
                Object.entries(criteria).every(([key, value]) => conversation[key] === value),
              );
              if (existingIndex < 0) return { deletedCount: 0 };
              mongoState.conversations.splice(existingIndex, 1);
              return { deletedCount: 1 };
            }),
            deleteMany: vi.fn(async (filter) => {
              const criteria = filter as Record<string, unknown>;
              const retained = mongoState.conversations.filter((conversation) =>
                !Object.entries(criteria).every(([key, value]) => conversation[key] === value),
              );
              const deletedCount = mongoState.conversations.length - retained.length;
              mongoState.conversations = retained;
              return { deletedCount };
            }),
          };
          return {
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
            };
        },
      };
    }
  },
}));

import {
  addRevisionCards,
  deleteAllClassroomConversations,
  deleteClassroomConversation,
  getClassroomConversations,
  getRevisionCards,
  reviewRevisionCard,
  saveClassroomConversation,
  saveLearningAttempt,
} from "../app/lib/learning-store";

function classroomConversation(id: string) {
  const timestamp = new Date().toISOString();
  return {
    id,
    topic: "Gravity",
    teacher: "professor" as const,
    angerLevel: 2 as const,
    originalLessonContext: {
      explanation: "Gravity pulls masses toward one another.",
      analogy: { label: "A stretched sheet", detail: "A heavy ball bends the sheet." },
      practicalExample: "Earth holds the Moon in orbit.",
      takeaways: ["Masses attract.", "Gravity pulls.", "Distance matters."],
      concepts: [
        { id: "mass", title: "Mass", detail: "Matter in an object." },
        { id: "attraction", title: "Attraction", detail: "Masses pull together." },
        { id: "distance", title: "Distance", detail: "The pull weakens farther away." },
      ],
      teacherDialogue: "Eyes on the board.",
      comprehensionQuestion: "What does gravity do?",
    },
    contextToken: "a".repeat(43),
    turns: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

describe("learning attempt persistence", () => {
  beforeEach(() => {
    mongoState.profile = null;
    mongoState.attempts = [];
    mongoState.conversations = [];
    mongoState.profileUpdates.mockClear();
    mongoState.attemptInserts.mockClear();
    vi.stubEnv("MONGODB_URI", "mongodb://learning-test");
    vi.stubEnv("MONGODB_DB", "eli5_test");
    vi.stubEnv("LESSON_CONTEXT_SECRET", "test-only-secret");
  });

  describe("revision card persistence and scheduling", () => {
    beforeEach(() => {
      mongoState.profile = null;
      mongoState.attempts = [];
      mongoState.conversations = [];
      vi.stubEnv("MONGODB_URI", "mongodb://learning-test");
      vi.stubEnv("MONGODB_DB", "eli5_test");
      vi.stubEnv("LESSON_CONTEXT_SECRET", "test-only-secret");
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it("persists cards, retries difficult cards sooner, and spaces mastered cards later", async () => {
      const cards = await addRevisionCards(
        "c".repeat(43),
        "d".repeat(43),
        "coach",
        [
          {
            id: "mass",
            front: "What is mass?",
            back: "How much matter is in an object.",
            example: "A bowling ball has more mass than a tennis ball.",
            relatedTopic: "Gravity",
            conceptId: "mass",
            difficulty: "easy",
          },
          {
            id: "attraction",
            front: "What does gravity do?",
            back: "Gravity attracts masses.",
            example: null,
            relatedTopic: "Gravity",
            conceptId: "attraction",
            difficulty: "medium",
          },
          {
            id: "distance",
            front: "How does distance affect gravity?",
            back: "The pull gets weaker as distance increases.",
            example: null,
            relatedTopic: "Gravity",
            conceptId: "distance",
            difficulty: "hard",
          },
        ],
      );
      expect(cards).toHaveLength(3);

      const difficultCard = cards.find((card) => card.conceptId === "distance");
      expect(difficultCard).toBeDefined();
      const needsRevision = await reviewRevisionCard("c".repeat(43), difficultCard!.id, "again");
      const needsRevisionCard = needsRevision?.find((card) => card.id === difficultCard!.id);
      expect(needsRevisionCard?.status).toBe("needs_revision");
      expect(new Date(needsRevisionCard!.dueAt).getTime() - Date.now()).toBeLessThanOrEqual(10 * 60 * 1000);

      const mastered = await reviewRevisionCard("c".repeat(43), difficultCard!.id, "known");
      const firstInterval = mastered?.find((card) => card.id === difficultCard!.id);
      expect(firstInterval?.status).toBe("mastered");
      expect(firstInterval?.intervalDays).toBe(1);

      const masteredAgain = await reviewRevisionCard("c".repeat(43), difficultCard!.id, "known");
      expect(masteredAgain?.find((card) => card.id === difficultCard!.id)?.intervalDays).toBe(3);
      await expect(getRevisionCards("c".repeat(43))).resolves.toHaveLength(3);
    });
  });

  describe("classroom conversation persistence", () => {
    beforeEach(() => {
      mongoState.conversations = [];
      vi.stubEnv("MONGODB_URI", "mongodb://learning-test");
      vi.stubEnv("MONGODB_DB", "eli5_test");
      vi.stubEnv("LESSON_CONTEXT_SECRET", "test-only-secret");
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it("isolates histories per learner, updates a thread, and supports delete controls", async () => {
      const conversation = classroomConversation("00000000-0000-4000-8000-000000000001");
      const first = await saveClassroomConversation("a".repeat(43), conversation);
      expect(first.id).toBe(conversation.id);
      expect(await getClassroomConversations("a".repeat(43))).toHaveLength(1);
      expect(await getClassroomConversations("b".repeat(43))).toHaveLength(0);

      await saveClassroomConversation("a".repeat(43), {
        ...conversation,
        turns: [{
          id: "00000000-0000-4000-8000-000000000002",
          role: "student",
          text: "Why does distance matter?",
          savedForReview: true,
          relatedConceptIds: ["distance"],
        }],
      });
      expect(await getClassroomConversations("a".repeat(43))).toMatchObject([
        { turns: [{ text: "Why does distance matter?" }] },
      ]);

      await expect(deleteClassroomConversation(
        "b".repeat(43),
        conversation.id,
      )).resolves.toBe(false);
      await expect(deleteClassroomConversation(
        "a".repeat(43),
        conversation.id,
      )).resolves.toBe(true);
      await saveClassroomConversation("a".repeat(43), conversation);
      await expect(deleteAllClassroomConversations("a".repeat(43))).resolves.toBe(1);
    });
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
