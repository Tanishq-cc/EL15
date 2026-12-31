import "server-only";

import { createHash, createHmac, randomUUID } from "node:crypto";
import { MongoClient, type Collection } from "mongodb";
import type {
  ConceptProgress,
  LearningAttempt,
  LearningProfile,
  MasteryLevel,
  RevisionCardProgress,
  TopicProgress,
} from "./learning-types";
import {
  ClassroomConversationSchema,
  type ClassroomConversation,
  type RevisionCard,
} from "./ai-schemas";
import { isValidConceptDiagram, isValidSmartGraph } from "./visual-validation";
import {
  buildGamificationProfile,
  calculateAttemptXp,
  calculateStreak,
  utcDateKey,
  type GamificationDocument,
} from "./gamification";

type LearningDocument = {
  _id: string;
  studentKeyHash: string;
  studentName?: string;
  attempts?: LearningAttempt[];
  conceptProgress: ConceptProgress[];
  revisionCards?: RevisionCardProgress[];
  updatedAt: string;
  gamification?: GamificationDocument;
};

type LearningAttemptDocument = LearningAttempt & {
  _id: string;
  studentKeyHash: string;
  studentName: string;
};

type ClassroomConversationDocument = ClassroomConversation & {
  _id: string;
  studentKeyHash: string;
};

type LearningCollections = {
  client: MongoClient;
  profiles: Collection<LearningDocument>;
  attempts: Collection<LearningAttemptDocument>;
  conversations: Collection<ClassroomConversationDocument>;
};

let collectionsPromise: Promise<LearningCollections> | undefined;

function getCollections() {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) return undefined;

  collectionsPromise ??= (async () => {
    const client = new MongoClient(uri, {
      connectTimeoutMS: 5_000,
      serverSelectionTimeoutMS: 5_000,
      maxPoolSize: 10,
    });
    await client.connect();
    const database = client.db(process.env.MONGODB_DB?.trim() || "eli5_angry");
    const profiles = database.collection<LearningDocument>("learning_profiles");
    const attempts = database.collection<LearningAttemptDocument>("learning_attempts");
    const conversations = database.collection<ClassroomConversationDocument>("classroom_conversations");
    await Promise.all([
      profiles.createIndex({ studentKeyHash: 1 }, { unique: true }),
      attempts.createIndex(
        { studentKeyHash: 1, completionKey: 1 },
        {
          unique: true,
          partialFilterExpression: { completionKey: { $type: "string" } },
        },
      ),
      attempts.createIndex({ studentKeyHash: 1, createdAt: -1 }),
      conversations.createIndex({ studentKeyHash: 1, updatedAt: -1 }),
    ]);
    return { client, profiles, attempts, conversations };
  })().catch((error: unknown) => {
    collectionsPromise = undefined;
    throw error;
  });

  return collectionsPromise;
}

function mergeAttempts(
  legacyAttempts: LearningAttempt[],
  separateAttempts: LearningAttempt[],
) {
  const seenIds = new Set<string>();
  const seenCompletionKeys = new Set<string>();
  const merged: LearningAttempt[] = [];

  for (const attempt of [...separateAttempts, ...legacyAttempts]) {
    if (seenIds.has(attempt.id)) continue;
    if (attempt.completionKey && seenCompletionKeys.has(attempt.completionKey)) continue;
    seenIds.add(attempt.id);
    if (attempt.completionKey) seenCompletionKeys.add(attempt.completionKey);
    merged.push({ ...attempt, xpEarned: attempt.xpEarned ?? 0 });
  }

  return merged.sort((left, right) =>
    left.createdAt.localeCompare(right.createdAt),
  ).slice(-500);
}

function getStudentKeyHash(studentKey: string) {
  const secret = process.env.LESSON_CONTEXT_SECRET?.trim() ||
    process.env.GEMINI_API_KEY?.trim();
  if (!secret) throw new Error("Learning storage signing secret is unavailable.");
  return createHash("sha256")
    .update(createHmac("sha256", secret).update(studentKey).digest("hex"))
    .digest("hex");
}

function masteryFor(attempts: LearningAttempt[], topic: string): MasteryLevel {
  const topicAttempts = attempts.filter((attempt) => attempt.topic === topic);
  const average = topicAttempts.reduce((sum, attempt) => sum + attempt.score, 0) /
    topicAttempts.length;
  if (average >= 8.5 && topicAttempts.every((attempt) => attempt.score >= 7)) return "Mastered";
  if (average >= 7) return "Improving";
  if (average >= 4) return "Learning";
  return "Beginner";
}


export function buildLearningProfile(
  studentKey: string,
  attempts: LearningAttempt[],
  concepts: ConceptProgress[],
  updatedAt: string,
  gamification?: GamificationDocument,
  studentName: string | null = null,
): LearningProfile {
  const normalizedAttempts = attempts.map((attempt) => ({
    ...attempt,
    xpEarned: attempt.xpEarned ?? 0,
  }));
  const groupedTopics = new Map<string, LearningAttempt[]>();
  for (const attempt of normalizedAttempts) {
    groupedTopics.set(attempt.topic, [...(groupedTopics.get(attempt.topic) ?? []), attempt]);
  }

  const topics: TopicProgress[] = [...groupedTopics.entries()].map(([topic, topicAttempts]) => {
    const latest = [...topicAttempts].sort((left, right) =>
      right.createdAt.localeCompare(left.createdAt),
    )[0];
    const averageScore = topicAttempts.reduce((sum, attempt) => sum + attempt.score, 0) /
      topicAttempts.length;
    return {
      topic,
      attempts: topicAttempts.length,
      bestScore: Math.max(...topicAttempts.map((attempt) => attempt.score)),
      latestScore: latest.score,
      averageScore: Math.round(averageScore * 10) / 10,
      mastery: masteryFor(normalizedAttempts, topic),
      lastAttemptAt: latest.createdAt,
    };
  }).sort((left, right) => right.lastAttemptAt.localeCompare(left.lastAttemptAt));

  const averageScore = normalizedAttempts.length
    ? Math.round((normalizedAttempts.reduce((sum, attempt) => sum + attempt.score, 0) /
        normalizedAttempts.length) * 10) / 10
    : 0;

  return {
    studentKey,
    studentName,
    attempts: [...normalizedAttempts].sort((left, right) =>
      right.createdAt.localeCompare(left.createdAt),
    ).slice(0, 100),
    topics,
    concepts: concepts.sort((left, right) =>
      right.lastSeenAt.localeCompare(left.lastSeenAt),
    ).slice(0, 100),
    streak: calculateStreak(normalizedAttempts.map((attempt) => attempt.createdAt)),
    totalLessons: normalizedAttempts.filter((attempt) => attempt.attemptType === "lesson").length,
    averageScore,
    strongestTopics: [...topics].sort((left, right) =>
      right.averageScore - left.averageScore ||
      right.bestScore - left.bestScore,
    ).filter((topic) => topic.averageScore >= 7).slice(0, 5),
    improvementTopics: [...topics].sort((left, right) =>
      left.averageScore - right.averageScore,
    ).filter((topic) => topic.averageScore < 7).slice(0, 5),
    updatedAt,
    gamification: buildGamificationProfile(
      gamification ?? {
        xp: 0,
        awardKeys: [],
        achievementUnlockedAt: {},
        streakRewardDate: null,
        recentXp: 0,
        recentXpDate: null,
      },
      normalizedAttempts,
      concepts,
    ),
  };
}

export async function getLearningDocument(studentKey: string) {
  const collections = getCollections();
  if (!collections) return null;
  const studentKeyHash = getStudentKeyHash(studentKey);
  return (await collections).profiles.findOne({ studentKeyHash });
}

export async function getLearningAttempts(
  studentKey: string,
  legacyAttempts: LearningAttempt[] = [],
  studentName: string | null = null,
) {
  const collections = getCollections();
  if (!collections) return mergeAttempts(legacyAttempts, []);
  const connected = await collections;
  const studentKeyHash = getStudentKeyHash(studentKey);
  const migratedAttempts = mergeAttempts([], legacyAttempts);

  for (const attempt of migratedAttempts) {
    const alreadyStored = attempt.completionKey
      ? await connected.attempts.findOne({
          studentKeyHash,
          completionKey: attempt.completionKey,
        })
      : await connected.attempts.findOne({
          _id: `${studentKeyHash}:${attempt.id}`,
        });
    if (alreadyStored) continue;

    await connected.attempts.insertOne({
      ...attempt,
      _id: `${studentKeyHash}:${attempt.id}`,
      studentKeyHash,
      studentName: studentName ?? "Learner",
    });
  }

  if (legacyAttempts.length > 0) {
    await connected.profiles.updateOne(
      { studentKeyHash },
      { $unset: { attempts: "" } },
    );
  }

  const storedAttempts = await connected.attempts
    .find({ studentKeyHash })
    .sort({ createdAt: -1 })
    .limit(500)
    .toArray();
  return mergeAttempts([], storedAttempts);
}

export async function saveLearningAttempt(
  studentKey: string,
  attempt: Omit<LearningAttempt, "id" | "createdAt" | "xpEarned">,
  understoodConceptIds: string[],
  misunderstoodConceptIds: string[],
  conceptTitles: Record<string, string>,
  studentName: string,
) {
  const collections = getCollections();
  if (!collections) throw new Error("Learning storage is not configured.");
  const connected = await collections;

  const studentKeyHash = getStudentKeyHash(studentKey);
  const cleanStudentName = studentName.trim();
  if (!cleanStudentName || cleanStudentName.length > 60) {
    throw new Error("A display name between 1 and 60 characters is required.");
  }
  const existing = await connected.profiles.findOne({ studentKeyHash });
  const previousAttempts = await getLearningAttempts(
    studentKey,
    existing?.attempts ?? [],
    existing?.studentName ?? null,
  );
  const completionKey = attempt.completionKey?.trim();
  if (completionKey && previousAttempts.some(
    (savedAttempt) => savedAttempt.completionKey === completionKey,
  )) {
    return buildLearningProfile(
      studentKey,
      previousAttempts,
      existing?.conceptProgress ?? [],
      existing?.updatedAt ?? new Date().toISOString(),
      existing?.gamification,
      existing?.studentName ?? null,
    );
  }

  const now = new Date().toISOString();
  const completeAttempt: LearningAttempt = {
    ...attempt,
    id: randomUUID().replaceAll("-", ""),
    createdAt: now,
    xpEarned: 0,
  };

  const attempts = [...previousAttempts, completeAttempt].slice(-500);
  const concepts = new Map<string, ConceptProgress>(
    (existing?.conceptProgress ?? []).map((concept) => [concept.conceptId, concept]),
  );

  for (const conceptId of understoodConceptIds) {
    const current = concepts.get(conceptId);
    concepts.set(conceptId, {
      conceptId,
      title: conceptTitles[conceptId] ?? current?.title ?? conceptId,
      understoodCount: (current?.understoodCount ?? 0) + 1,
      misunderstoodCount: current?.misunderstoodCount ?? 0,
      lastSeenAt: now,
    });
  }

  for (const conceptId of misunderstoodConceptIds) {
    const current = concepts.get(conceptId);
    concepts.set(conceptId, {
      conceptId,
      title: conceptTitles[conceptId] ?? current?.title ?? conceptId,
      understoodCount: current?.understoodCount ?? 0,
      misunderstoodCount: (current?.misunderstoodCount ?? 0) + 1,
      lastSeenAt: now,
    });
  }

  const conceptProgress = [...concepts.values()];
  const gamification = existing?.gamification ?? {
    xp: 0,
    awardKeys: [],
    achievementUnlockedAt: {},
    streakRewardDate: null,
    recentXp: 0,
    recentXpDate: null,
  };
  const awardKeys = new Set(gamification.awardKeys);
  let attemptXpEarned = 0;

  if (completionKey) {
    const awardKey = `attempt:${completionKey}`;
    if (!awardKeys.has(awardKey)) {
      attemptXpEarned = calculateAttemptXp(completeAttempt, previousAttempts, conceptProgress);
      awardKeys.add(awardKey);
    }
  }

  const streak = calculateStreak(attempts.map((item) => item.createdAt));
  if (streak >= 2) {
    const streakAwardKey = `streak:${utcDateKey(now)}`;
    if (!awardKeys.has(streakAwardKey)) {
      attemptXpEarned += 10;
      awardKeys.add(streakAwardKey);
    }
  }

  const updatedGamification: GamificationDocument = {
    xp: gamification.xp + attemptXpEarned,
    awardKeys: [...awardKeys].slice(-1_000),
    achievementUnlockedAt: { ...gamification.achievementUnlockedAt },
    streakRewardDate: streak >= 2 ? utcDateKey(now) : gamification.streakRewardDate,
    recentXp:
      gamification.recentXpDate === utcDateKey(now)
        ? (gamification.recentXp ?? 0) + attemptXpEarned
        : attemptXpEarned,
    recentXpDate: utcDateKey(now),
  };

  const provisionalProfile = buildLearningProfile(
    studentKey,
    attempts,
    conceptProgress,
    now,
    updatedGamification,
    cleanStudentName,
  );
  for (const achievement of provisionalProfile.gamification.achievements) {
    if (
      achievement.unlocked &&
      !updatedGamification.achievementUnlockedAt[achievement.id]
    ) {
      updatedGamification.achievementUnlockedAt[achievement.id] = now;
      const achievementAwardKey = `achievement:${achievement.id}`;
      if (!awardKeys.has(achievementAwardKey)) {
        updatedGamification.xp += 50;
        attemptXpEarned += 50;
        updatedGamification.recentXp =
          (updatedGamification.recentXp ?? 0) + 50;
        awardKeys.add(achievementAwardKey);
      }
    }
  }
  completeAttempt.xpEarned = attemptXpEarned;
  updatedGamification.awardKeys = [...awardKeys].slice(-1_000);

  const attemptDocument: LearningAttemptDocument = {
    ...completeAttempt,
    _id: `${studentKeyHash}:${completeAttempt.id}`,
    studentKeyHash,
    studentName: cleanStudentName,
  };
  try {
    await connected.attempts.insertOne(attemptDocument);
  } catch (error) {
    if (
      typeof error !== "object" ||
      error === null ||
      !("code" in error) ||
      error.code !== 11000 ||
      !completionKey
    ) {
      throw error;
    }

    const savedProfile = await connected.profiles.findOne({ studentKeyHash });
    const savedAttempts = await getLearningAttempts(
      studentKey,
      savedProfile?.attempts ?? [],
      savedProfile?.studentName ?? null,
    );
    if (!savedAttempts.some((savedAttempt) => savedAttempt.completionKey === completionKey)) {
      throw error;
    }
    return buildLearningProfile(
      studentKey,
      savedAttempts,
      savedProfile?.conceptProgress ?? [],
      savedProfile?.updatedAt ?? new Date().toISOString(),
      savedProfile?.gamification,
      savedProfile?.studentName ?? null,
    );
  }

  await connected.profiles.updateOne(
    { studentKeyHash },
    {
      $set: {
        studentKeyHash,
        studentName: cleanStudentName,
        conceptProgress,
        updatedAt: now,
        gamification: updatedGamification,
      },
      $setOnInsert: { _id: studentKeyHash },
    },
    { upsert: true },
  );

  return buildLearningProfile(
    studentKey,
    attempts,
    conceptProgress,
    now,
    updatedGamification,
    cleanStudentName,
  );
}

export async function deleteLearningDocument(studentKey: string) {
  const collections = getCollections();
  if (!collections) throw new Error("Learning storage is not configured.");
  const connected = await collections;
  const studentKeyHash = getStudentKeyHash(studentKey);
  await Promise.all([
    connected.profiles.deleteOne({ studentKeyHash }),
    connected.attempts.deleteMany({ studentKeyHash }),
    connected.conversations.deleteMany({ studentKeyHash }),
  ]);
}

function classroomConversationDocumentId(studentKeyHash: string, conversationId: string) {
  return createHash("sha256")
    .update(`${studentKeyHash}:${conversationId}`)
    .digest("hex");
}

function validateClassroomConversation(value: unknown) {
  const parsed = ClassroomConversationSchema.safeParse(value);
  if (!parsed.success) throw new Error("A saved classroom conversation is invalid.");
  const lessonConceptIds = new Set(
    parsed.data.originalLessonContext.concepts.map((concept) => concept.id),
  );
  for (const turn of parsed.data.turns) {
    if (turn.relatedConceptIds.some((id) => !lessonConceptIds.has(id))) {
      throw new Error("A saved conversation references an unknown lesson concept.");
    }
    if (turn.conceptSignals?.some((signal) => !lessonConceptIds.has(signal.conceptId))) {
      throw new Error("A saved conversation contains an unknown learning signal.");
    }
    if (turn.graph && !isValidSmartGraph(turn.graph)) {
      throw new Error("A saved conversation contains an invalid graph.");
    }
    if (turn.diagram && !isValidConceptDiagram(turn.diagram)) {
      throw new Error("A saved conversation contains an invalid diagram.");
    }
  }
  return parsed.data;
}

export async function getClassroomConversations(studentKey: string) {
  const collections = getCollections();
  if (!collections) throw new Error("Learning storage is not configured.");
  const studentKeyHash = getStudentKeyHash(studentKey);
  const documents = await (await collections).conversations
    .find({ studentKeyHash })
    .sort({ updatedAt: -1 })
    .limit(20)
    .toArray();
  return documents.map((document) => {
    const { _id, studentKeyHash, ...conversation } = document;
    if (!_id || !studentKeyHash) {
      throw new Error("A saved classroom conversation is invalid.");
    }
    return validateClassroomConversation(conversation);
  });
}

export async function saveClassroomConversation(
  studentKey: string,
  conversation: ClassroomConversation,
) {
  const parsed = validateClassroomConversation(conversation);
  const collections = getCollections();
  if (!collections) throw new Error("Learning storage is not configured.");
  const connected = await collections;
  const studentKeyHash = getStudentKeyHash(studentKey);
  const _id = classroomConversationDocumentId(studentKeyHash, parsed.id);
  const updatedAt = new Date().toISOString();
  const saved = {
    ...parsed,
    updatedAt,
    _id,
    studentKeyHash,
  };
  const {
    _id: documentId,
    studentKeyHash: savedStudentKeyHash,
    ...fields
  } = saved;
  await connected.conversations.updateOne(
    { _id: documentId, studentKeyHash: savedStudentKeyHash },
    {
      $set: fields,
      $setOnInsert: { _id: documentId },
    },
    { upsert: true },
  );
  return ClassroomConversationSchema.parse(fields);
}

export async function deleteClassroomConversation(
  studentKey: string,
  conversationId: string,
) {
  const collections = getCollections();
  if (!collections) throw new Error("Learning storage is not configured.");
  const studentKeyHash = getStudentKeyHash(studentKey);
  const result = await (await collections).conversations.deleteOne({
    _id: classroomConversationDocumentId(studentKeyHash, conversationId),
    studentKeyHash,
  });
  return result.deletedCount > 0;
}

export async function deleteAllClassroomConversations(studentKey: string) {
  const collections = getCollections();
  if (!collections) throw new Error("Learning storage is not configured.");
  const studentKeyHash = getStudentKeyHash(studentKey);
  const result = await (await collections).conversations.deleteMany({ studentKeyHash });
  return result.deletedCount;
}

export async function getRevisionCards(studentKey: string) {
  const collections = getCollections();
  if (!collections) throw new Error("Learning storage is not configured.");
  const document = await (await collections).profiles.findOne({
    studentKeyHash: getStudentKeyHash(studentKey),
  });
  return [...(document?.revisionCards ?? [])].sort((left, right) =>
    left.dueAt.localeCompare(right.dueAt) || left.createdAt.localeCompare(right.createdAt),
  );
}

export async function addRevisionCards(
  studentKey: string,
  sourceKey: string,
  teacherId: RevisionCardProgress["teacherId"],
  cards: RevisionCard[],
) {
  const collections = getCollections();
  if (!collections) throw new Error("Learning storage is not configured.");
  const connected = await collections;
  const studentKeyHash = getStudentKeyHash(studentKey);
  const existing = await connected.profiles.findOne({ studentKeyHash });
  const saved = new Map((existing?.revisionCards ?? []).map((card) => [card.id, card]));
  const now = new Date().toISOString();

  for (const card of cards) {
    const id = createHash("sha256")
      .update(`${sourceKey}:${card.id}`)
      .digest("hex")
      .slice(0, 32);
    if (saved.has(id)) continue;
    saved.set(id, {
      ...card,
      id,
      teacherId,
      status: "new",
      intervalDays: 0,
      dueAt: now,
      timesReviewed: 0,
      lastReviewedAt: null,
      createdAt: now,
    });
  }

  const revisionCards = [...saved.values()].slice(-500);
  await connected.profiles.updateOne(
    { studentKeyHash },
    {
      $set: { studentKeyHash, revisionCards },
      $setOnInsert: { _id: studentKeyHash },
    },
    { upsert: true },
  );
  return revisionCards;
}

export async function reviewRevisionCard(
  studentKey: string,
  cardId: string,
  rating: "known" | "again",
) {
  const collections = getCollections();
  if (!collections) throw new Error("Learning storage is not configured.");
  const connected = await collections;
  const studentKeyHash = getStudentKeyHash(studentKey);
  const existing = await connected.profiles.findOne({ studentKeyHash });
  const revisionCards = [...(existing?.revisionCards ?? [])];
  const cardIndex = revisionCards.findIndex((card) => card.id === cardId);
  if (cardIndex < 0) return null;

  const card = revisionCards[cardIndex];
  if (!card) return null;
  const now = new Date();
  const intervals = [1, 3, 7, 14, 30];
  const intervalDays = rating === "again"
    ? 0
    : intervals.find((interval) => interval > card.intervalDays) ?? 30;
  const dueAt = new Date(now.getTime() + (
    rating === "again" ? 10 * 60 * 1000 : intervalDays * 24 * 60 * 60 * 1000
  )).toISOString();
  revisionCards[cardIndex] = {
    ...card,
    status: rating === "again" ? "needs_revision" : "mastered",
    intervalDays,
    dueAt,
    timesReviewed: card.timesReviewed + 1,
    lastReviewedAt: now.toISOString(),
  };
  await connected.profiles.updateOne(
    { studentKeyHash },
    { $set: { revisionCards } },
  );
  return revisionCards;
}

export async function prioritizeRevisionCards(
  studentKey: string,
  topic: string,
  conceptIds: string[],
) {
  const collections = getCollections();
  if (!collections) throw new Error("Learning storage is not configured.");
  const connected = await collections;
  const studentKeyHash = getStudentKeyHash(studentKey);
  const existing = await connected.profiles.findOne({ studentKeyHash });
  const now = new Date().toISOString();
  const weakConcepts = new Set(conceptIds);
  const revisionCards = (existing?.revisionCards ?? []).map((card) =>
    card.relatedTopic === topic && weakConcepts.has(card.conceptId)
      ? { ...card, status: "needs_revision" as const, intervalDays: 0, dueAt: now }
      : card,
  );
  await connected.profiles.updateOne(
    { studentKeyHash },
    { $set: { revisionCards } },
  );
  return revisionCards;
}
