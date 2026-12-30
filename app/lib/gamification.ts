import type {
  AchievementId,
  ConceptProgress,
  DailyChallenge,
  GamificationAchievement,
  GamificationProfile,
  LearningAttempt,
} from "./learning-types";

export type GamificationDocument = {
  xp: number;
  awardKeys: string[];
  achievementUnlockedAt: Partial<Record<AchievementId, string>>;
  streakRewardDate: string | null;
  recentXp?: number;
  recentXpDate?: string | null;
};

export const levelThresholds = [
  { name: "Rookie" as const, minXp: 0 },
  { name: "Curious Mind" as const, minXp: 300 },
  { name: "Brain Boss" as const, minXp: 750 },
  { name: "Genius" as const, minXp: 1_500 },
  { name: "Legendary Learner" as const, minXp: 3_000 },
];

export function utcDateKey(value: string | number | Date = new Date()) {
  return new Date(value).toISOString().slice(0, 10);
}

export function calculateStreak(attemptDates: string[], today = new Date()) {
  const uniqueDates = [...new Set(attemptDates.map((value) => utcDateKey(value)))].sort().reverse();
  if (!uniqueDates.length) return 0;

  const todayKey = utcDateKey(today);
  const yesterday = new Date(today);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const yesterdayKey = utcDateKey(yesterday);
  if (uniqueDates[0] !== todayKey && uniqueDates[0] !== yesterdayKey) return 0;

  let streak = 1;
  let previous = new Date(`${uniqueDates[0]}T00:00:00.000Z`);
  for (let index = 1; index < uniqueDates.length; index += 1) {
    const expectedPrevious = new Date(previous);
    expectedPrevious.setUTCDate(expectedPrevious.getUTCDate() - 1);
    if (new Date(`${uniqueDates[index]}T00:00:00.000Z`).getTime() !== expectedPrevious.getTime()) break;
    streak += 1;
    previous = new Date(`${uniqueDates[index]}T00:00:00.000Z`);
  }
  return streak;
}

export function getLevelForXp(xp: number) {
  let current = levelThresholds[0];
  let currentIndex = 0;
  for (let index = 0; index < levelThresholds.length; index += 1) {
    if (xp >= levelThresholds[index].minXp) {
      current = levelThresholds[index];
      currentIndex = index;
    }
  }
  const next = levelThresholds[currentIndex + 1];
  const levelXp = xp - current.minXp;
  const nextLevelXp = next ? next.minXp - current.minXp : levelXp;
  return {
    level: current.name,
    levelNumber: currentIndex + 1,
    levelXp,
    nextLevelXp,
    progressPercent: next
      ? Math.min(100, Math.round((levelXp / nextLevelXp) * 100))
      : 100,
  };
}

export function calculateAttemptXp(
  attempt: LearningAttempt,
  previousAttempts: LearningAttempt[],
  concepts: ConceptProgress[],
) {
  if (attempt.attemptType === "reteach") {
    const previousTopicAttempt = previousAttempts
      .filter((item) => item.topic === attempt.topic)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
    const improvement = previousTopicAttempt ? attempt.score - previousTopicAttempt.score : 0;
    const base = 25 + attempt.score * 3;
    const improvementBonus = improvement > 0 ? 25 : 0;
    const masteryBonus = concepts
      .filter((concept) => attempt.conceptIds.includes(concept.conceptId))
      .filter((concept) => concept.understoodCount >= 3)
      .length * 15;
    return base + improvementBonus + masteryBonus;
  }

  const previousTopicAttempts = previousAttempts
    .filter((item) => item.topic === attempt.topic)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  const previousBest = previousTopicAttempts.length
    ? Math.max(...previousTopicAttempts.map((item) => item.score))
    : 0;
  const base = 50 + attempt.score * 5;
  const improvementBonus = attempt.score > previousBest ? 30 : 0;
  const perfectBonus = attempt.score === 10 ? 50 : 0;
  const masteryBonus = concepts
    .filter((concept) => attempt.conceptIds.includes(concept.conceptId))
    .filter((concept) => concept.understoodCount >= 3)
    .length * 15;
  return base + improvementBonus + perfectBonus + masteryBonus;
}

const achievementDefinitions: Array<{
  id: AchievementId;
  name: string;
  description: string;
}> = [
  { id: "first_lesson", name: "First Lesson", description: "Complete and submit your first lesson." },
  { id: "five_lessons", name: "Five Lessons Completed", description: "Complete five graded lessons." },
  { id: "perfect_understanding", name: "Perfect Understanding", description: "Earn a score of 10 in an assessment." },
  { id: "comeback_learner", name: "Comeback Learner", description: "Improve a previous topic score." },
  { id: "seven_day_streak", name: "Seven-Day Streak", description: "Learn on seven consecutive days." },
  { id: "concept_master", name: "Concept Master", description: "Demonstrate mastery of at least one concept." },
  { id: "fearless_learner", name: "Fearless Learner", description: "Complete three focused reteach attempts." },
];

export function achievementUnlocked(
  id: AchievementId,
  attempts: LearningAttempt[],
  concepts: ConceptProgress[],
  streak: number,
) {
  const lessonAttempts = attempts.filter((attempt) => attempt.attemptType === "lesson");
  switch (id) {
    case "first_lesson":
      return lessonAttempts.length >= 1;
    case "five_lessons":
      return lessonAttempts.length >= 5;
    case "perfect_understanding":
      return attempts.some((attempt) => attempt.score === 10);
    case "comeback_learner": {
      const topicAttempts = new Map<string, LearningAttempt[]>();
      for (const attempt of attempts) {
        topicAttempts.set(attempt.topic, [...(topicAttempts.get(attempt.topic) ?? []), attempt]);
      }
      return [...topicAttempts.values()].some((topicAttempt) => {
        const ordered = [...topicAttempt].sort((left, right) =>
          left.createdAt.localeCompare(right.createdAt),
        );
        return ordered.some((attempt, index) =>
          index > 0 && attempt.score > ordered[index - 1].score,
        );
      });
    }
    case "seven_day_streak":
      return streak >= 7;
    case "concept_master":
      return concepts.some((concept) =>
        concept.understoodCount >= 3 && concept.understoodCount > concept.misunderstoodCount,
      );
    case "fearless_learner":
      return attempts.filter((attempt) => attempt.attemptType === "reteach").length >= 3;
  }
}

export function buildDailyChallenges(
  attempts: LearningAttempt[],
  concepts: ConceptProgress[],
  today = new Date(),
): DailyChallenge[] {
  const todayKey = utcDateKey(today);
  const todayAttempts = attempts.filter((attempt) => utcDateKey(attempt.createdAt) === todayKey);
  const todayLessonConceptIds = new Set(todayAttempts.flatMap((attempt) => attempt.conceptIds));
  const knownIds = new Set(concepts.filter((concept) => concept.understoodCount > 0).map((concept) => concept.conceptId));
  const newConceptCount = [...todayLessonConceptIds].filter((id) => !knownIds.has(id)).length;

  const improveCount = todayAttempts.filter((attempt) => {
    const prior = attempts
      .filter((item) => item.topic === attempt.topic && item.createdAt < attempt.createdAt)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
    return Boolean(prior && attempt.score > prior.score);
  }).length;

  const teacherChallengeCount = todayAttempts.filter((attempt) =>
    attempt.attemptType === "lesson",
  ).length;
  const difficultTopicCount = todayAttempts.filter((attempt) =>
    attempt.attemptType === "reteach" ||
    attempt.score < 7,
  ).length;
  const latestTeacherAttempt = todayAttempts
    .concat(attempts)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
  const teacherChallengeCopy: Record<
    "professor" | "parent" | "villain" | "coach",
    { title: string; description: string }
  > = {
    professor: {
      title: "Professor Challenge",
      description: "Explain the core idea clearly, step by step.",
    },
    parent: {
      title: "Parent Challenge",
      description: "Explain the lesson carefully and reassure the process.",
    },
    villain: {
      title: "Villain Challenge",
      description: "Reveal the lesson as a dramatic, clever plot twist.",
    },
    coach: {
      title: "Coach Challenge",
      description: "Teach the big idea with energy and a real example.",
    },
  };
  const teacherChallenge =
    teacherChallengeCopy[latestTeacherAttempt?.teacherId ?? "professor"];

  return [
    {
      id: "new-concept",
      title: "Learn One New Concept",
      description: "Complete a real concept check today.",
      progress: Math.min(1, newConceptCount),
      target: 1,
      completed: newConceptCount >= 1,
    },
    {
      id: "improve-score",
      title: "Improve A Previous Score",
      description: "Beat your previous score on a topic.",
      progress: Math.min(1, improveCount),
      target: 1,
      completed: improveCount >= 1,
    },
    {
      id: "teacher-challenge",
      title: teacherChallenge.title,
      description: teacherChallenge.description,
      progress: Math.min(1, teacherChallengeCount),
      target: 1,
      completed: teacherChallengeCount >= 1,
    },
    {
      id: "simple-explanation",
      title: "Explain It Simply",
      description: "Complete a difficult or focused retry.",
      progress: Math.min(1, difficultTopicCount),
      target: 1,
      completed: difficultTopicCount >= 1,
    },
  ];
}

export function buildAchievements(
  attempts: LearningAttempt[],
  concepts: ConceptProgress[],
  streak: number,
  unlockedAt: Partial<Record<AchievementId, string>>,
): GamificationAchievement[] {
  const nowFallback = attempts.length
    ? [...attempts].sort((left, right) =>
        right.createdAt.localeCompare(left.createdAt),
      )[0].createdAt
    : "";
  return achievementDefinitions.map((achievement) => {
    const unlocked = achievementUnlocked(
      achievement.id,
      attempts,
      concepts,
      streak,
    );
    return {
      ...achievement,
      unlocked,
      unlockedAt: unlocked ? unlockedAt[achievement.id] ?? nowFallback : null,
    };
  });
}

export function buildGamificationProfile(
  gamification: GamificationDocument,
  attempts: LearningAttempt[],
  concepts: ConceptProgress[],
  now = new Date(),
): GamificationProfile {
  const streak = calculateStreak(attempts.map((attempt) => attempt.createdAt), now);
  const level = getLevelForXp(gamification.xp);
  const todayKey = utcDateKey(now);
  const recentXp =
    gamification.recentXpDate === todayKey
      ? gamification.recentXp ?? 0
      : 0;

  return {
    xp: gamification.xp,
    level: level.level,
    levelNumber: level.levelNumber,
    levelXp: level.levelXp,
    nextLevelXp: level.nextLevelXp,
    progressPercent: level.progressPercent,
    streakRewardDate: gamification.streakRewardDate,
    achievements: buildAchievements(
      attempts,
      concepts,
      streak,
      gamification.achievementUnlockedAt,
    ),
    dailyChallenges: buildDailyChallenges(attempts, concepts, now),
    recentXp,
  };
}

