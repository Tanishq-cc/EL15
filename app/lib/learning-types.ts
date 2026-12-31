export type MasteryLevel = "Beginner" | "Learning" | "Improving" | "Mastered";

export type LearningAttempt = {
  id: string;
  topic: string;
  score: number;
  xpEarned?: number;
  teacherId: "professor" | "parent" | "villain" | "coach";
  attemptType: "lesson" | "reteach";
  conceptIds: string[];
  createdAt: string;
  completionKey?: string;
};

export type AchievementId =
  | "first_lesson"
  | "five_lessons"
  | "perfect_understanding"
  | "comeback_learner"
  | "seven_day_streak"
  | "concept_master"
  | "fearless_learner";

export type GamificationAchievement = {
  id: AchievementId;
  name: string;
  description: string;
  unlocked: boolean;
  unlockedAt: string | null;
};

export type DailyChallenge = {
  id: "new-concept" | "improve-score" | "teacher-challenge" | "simple-explanation";
  title: string;
  description: string;
  progress: number;
  target: number;
  completed: boolean;
};

export type GamificationProfile = {
  xp: number;
  level: "Rookie" | "Curious Mind" | "Brain Boss" | "Genius" | "Legendary Learner";
  levelNumber: number;
  levelXp: number;
  nextLevelXp: number;
  progressPercent: number;
  streakRewardDate: string | null;
  achievements: GamificationAchievement[];
  dailyChallenges: DailyChallenge[];
  recentXp: number;
};

export type TopicProgress = {
  topic: string;
  attempts: number;
  bestScore: number;
  latestScore: number;
  averageScore: number;
  mastery: MasteryLevel;
  lastAttemptAt: string;
};

export type ConceptProgress = {
  conceptId: string;
  title: string;
  understoodCount: number;
  misunderstoodCount: number;
  lastSeenAt: string;
};

export type RevisionCardProgress = {
  id: string;
  front: string;
  back: string;
  example: string | null;
  relatedTopic: string;
  conceptId: string;
  difficulty: "easy" | "medium" | "hard";
  teacherId: "professor" | "parent" | "villain" | "coach";
  status: "new" | "mastered" | "needs_revision";
  intervalDays: number;
  dueAt: string;
  timesReviewed: number;
  lastReviewedAt: string | null;
  createdAt: string;
};

export type LearningProfile = {
  studentKey: string;
  studentName: string | null;
  attempts: LearningAttempt[];
  topics: TopicProgress[];
  concepts: ConceptProgress[];
  streak: number;
  totalLessons: number;
  averageScore: number;
  strongestTopics: TopicProgress[];
  improvementTopics: TopicProgress[];
  updatedAt: string;
  gamification: GamificationProfile;
};
