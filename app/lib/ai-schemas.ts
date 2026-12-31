import { z } from "zod";

export const TeacherIdSchema = z.enum(["professor", "parent", "villain", "coach"]);
export const AngerLevelSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);

const ShortTextSchema = z.string().trim().min(1).max(400);

export const LessonConceptSchema = z.object({
  id: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(100),
  detail: z.string().trim().min(1).max(300),
}).strict();

const GraphPointSchema = z.object({
  x: z.union([z.number().finite(), z.string().trim().min(1).max(80)]),
  y: z.number().finite().min(-1_000_000).max(1_000_000),
}).strict();

export const SmartGraphSchema = z.object({
  type: z.enum(["line", "bar", "pie", "scatter", "function"]),
  title: z.string().trim().min(1).max(120),
  xAxisLabel: z.string().trim().min(1).max(80).nullable(),
  yAxisLabel: z.string().trim().min(1).max(80).nullable(),
  legend: z.string().trim().min(1).max(80).nullable(),
  dataNature: z.literal("illustrative"),
  equation: z.string().trim().min(1).max(40).nullable(),
  points: z.array(GraphPointSchema).min(3).max(20),
  teacherExplanation: z.string().trim().min(1).max(400),
  interpretation: z.string().trim().min(1).max(300),
  howToRead: z.string().trim().min(1).max(240),
}).strict();

const LessonContextFields = {
  explanation: z.string().trim().min(1).max(1800),
  analogy: z.object({
    label: z.string().trim().min(1).max(100),
    detail: z.string().trim().min(1).max(600),
  }).strict(),
  practicalExample: z.string().trim().min(1).max(600),
  takeaways: z.array(ShortTextSchema).min(3).max(3),
  concepts: z.array(LessonConceptSchema).min(3).max(3),
  graph: SmartGraphSchema.optional(),
  suggestedQuestions: z.array(ShortTextSchema).min(3).max(5).optional(),
  clarificationQuestion: z.string().trim().min(1).max(240).nullable().optional(),
  uncertaintyNote: z.string().trim().min(1).max(300).nullable().optional(),
};

export const LessonContextSchema = z.object(LessonContextFields).strict();

const LessonContextForModelSchema = z.object({
  ...LessonContextFields,
  explanation: z.string().trim().min(1).max(1800),
}).strict();

export const LessonSchema = z.object({
  ...LessonContextFields,
  explanation: z.string()
    .trim()
    .min(1)
    .max(1800)
    .refine((value) => value.split(/\s+/).length <= 150, "Explanation must be 150 words or fewer."),
  teacherDialogue: z.string().trim().min(1).max(300),
  comprehensionQuestion: z.string().trim().min(1).max(240),
}).strict();

export const ExplainRequestSchema = z.object({
  topic: z.string().trim().min(1).max(120),
  teacher: TeacherIdSchema,
  angerLevel: AngerLevelSchema,
  variation: z.number().int().min(0).max(20).optional(),
  learningProfile: z.object({
    averageScore: z.number().min(0).max(10),
    strongestTopics: z.array(z.string().trim().min(1).max(120)).max(5),
    improvementTopics: z.array(z.string().trim().min(1).max(120)).max(5),
    repeatedMisunderstandings: z.array(z.string().trim().min(1).max(100)).max(10),
  }).optional(),
}).strict();

export const ExplainModelOutputSchema = LessonContextForModelSchema.extend({
  graph: SmartGraphSchema.nullable().optional(),
  suggestedQuestions: z.array(ShortTextSchema).min(3).max(5),
  clarificationQuestion: z.string().trim().min(1).max(240).nullable(),
  uncertaintyNote: z.string().trim().min(1).max(300).nullable(),
  comprehensionQuestion: z.string().trim().min(1).max(240),
}).strict();

export const ExplainResponseSchema = z.object({
  topic: z.string().trim().min(1).max(120),
  teacher: TeacherIdSchema,
  angerLevel: AngerLevelSchema,
  lesson: LessonSchema,
  contextToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
}).strict();

export const GradeRequestSchema = z.object({
  topic: z.string().trim().min(1).max(120),
  teacher: TeacherIdSchema,
  angerLevel: AngerLevelSchema,
  originalLessonContext: LessonSchema,
  contextToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  studentExplanation: z.string().trim().min(1).max(2000),
  focusConceptId: z.string().trim().min(1).max(80).optional(),
}).strict();

export const GradeModelOutputSchema = z.object({
  score: z.number().int().min(0).max(10),
  correctPoints: z.array(ShortTextSchema).max(5),
  missingPoints: z.array(ShortTextSchema).max(5),
  incorrectPoints: z.array(ShortTextSchema).max(5),
  teacherReaction: z.string().trim().min(1).max(4_000),
  nextQuestion: z.string().trim().min(1).max(240),
  targetedConceptId: z.string().trim().max(80),
}).strict();

export const GradeResultSchema = z.object({
  score: z.number().int().min(0).max(10),
  verdict: z.enum([
    "NEEDS ANOTHER PASS",
    "PARTIALLY UNDERSTOOD",
    "MOSTLY UNDERSTOOD",
    "SOLID UNDERSTANDING",
  ]),
  correctPoints: z.array(ShortTextSchema).max(5),
  missingPoints: z.array(ShortTextSchema).max(5),
  incorrectPoints: z.array(ShortTextSchema).max(5),
  teacherReaction: z.string().trim().min(1).max(300),
  nextQuestion: z.string().trim().min(1).max(240),
  targetedConcept: LessonConceptSchema.nullable(),
}).strict();

export const ReteachRequestSchema = z.object({
  topic: z.string().trim().min(1).max(120),
  teacher: TeacherIdSchema,
  angerLevel: AngerLevelSchema,
  originalLessonContext: LessonSchema,
  contextToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  misunderstoodConceptId: z.string().trim().min(1).max(80),
}).strict();

export const ReteachResultSchema = z.object({
  explanation: z.string().trim().min(1).max(900),
  analogy: z.object({
    title: z.string().trim().min(1).max(100),
    detail: z.string().trim().min(1).max(600),
  }).strict(),
  practicalExample: z.string().trim().min(1).max(600),
  followUpQuestion: z.string().trim().min(1).max(240),
}).strict();

export const FollowUpRequestSchema = z.object({
  topic: z.string().trim().min(1).max(120),
  teacher: TeacherIdSchema,
  angerLevel: AngerLevelSchema,
  originalLessonContext: LessonSchema,
  contextToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  question: z.string().trim().min(1).max(600),
  action: z.enum([
    "question",
    "simplify",
    "example",
    "steps",
    "graph",
    "diagram",
    "compare",
    "application",
    "quiz",
  ]).optional(),
  comparisonConceptIds: z.array(z.string().trim().min(1).max(80)).length(2).optional(),
  learnerMemory: z.object({
    repeatedQuestions: z.array(z.string().trim().min(1).max(600)).max(3),
    strugglingConceptIds: z.array(z.string().trim().min(1).max(80)).max(3),
    understoodConceptIds: z.array(z.string().trim().min(1).max(80)).max(3),
  }).strict().optional(),
  conversationHistory: z.array(z.object({
    role: z.enum(["student", "teacher"]),
    text: z.string().trim().min(1).max(1_800),
  }).strict()).max(12).optional(),
}).strict().superRefine((request, context) => {
  if (request.action === "compare" && !request.comparisonConceptIds) {
    context.addIssue({
      code: "custom",
      path: ["comparisonConceptIds"],
      message: "Choose two lesson concepts to compare.",
    });
  }
});

export const ConceptDiagramSchema = z.object({
  title: z.string().trim().min(1).max(120),
  nodes: z.array(z.object({
    id: z.string().trim().min(1).max(40),
    label: z.string().trim().min(1).max(80),
    detail: z.string().trim().min(1).max(200),
  }).strict()).min(2).max(8),
  edges: z.array(z.object({
    from: z.string().trim().min(1).max(40),
    to: z.string().trim().min(1).max(40),
    label: z.string().trim().max(80).nullable(),
  }).strict()).min(1).max(12),
}).strict();

export const FollowUpResultSchema = z.object({
  answer: z.string().trim().min(1).max(1_800),
  speechBubble: z.string().trim().min(1).max(300),
  relatedConceptIds: z.array(z.string().trim().min(1).max(80)).max(3),
  graph: SmartGraphSchema.nullable().optional(),
  diagram: ConceptDiagramSchema.nullable().optional(),
  uncertaintyNote: z.string().trim().min(1).max(300).nullable().optional(),
  conceptSignals: z.array(z.object({
    conceptId: z.string().trim().min(1).max(80),
    signal: z.enum(["struggling", "understood", "neutral"]),
  }).strict()).max(3).optional(),
}).strict();

export const ClassroomConversationTurnSchema = z.object({
  id: z.string().uuid(),
  role: z.enum(["student", "teacher"]),
  text: z.string().trim().min(1).max(1_800),
  savedForReview: z.boolean(),
  relatedConceptIds: z.array(z.string().trim().min(1).max(80)).max(3),
  speechBubble: z.string().trim().min(1).max(300).optional(),
  graph: SmartGraphSchema.optional(),
  diagram: ConceptDiagramSchema.optional(),
  uncertaintyNote: z.string().trim().min(1).max(300).optional(),
  conceptSignals: z.array(z.object({
    conceptId: z.string().trim().min(1).max(80),
    signal: z.enum(["struggling", "understood", "neutral"]),
  }).strict()).max(3).optional(),
}).strict();

export const ClassroomConversationSchema = z.object({
  id: z.string().uuid(),
  topic: z.string().trim().min(1).max(120),
  teacher: TeacherIdSchema,
  angerLevel: AngerLevelSchema,
  originalLessonContext: LessonSchema,
  contextToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  turns: z.array(ClassroomConversationTurnSchema).max(40),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}).strict();

export const ChallengeQuestionSchema = z.object({
  id: z.string().trim().min(1).max(80),
  type: z.enum(["multiple-choice", "true-false", "short-answer"]),
  prompt: z.string().trim().min(1).max(300),
  difficulty: z.enum(["easy", "medium", "hard"]),
  conceptId: z.string().trim().min(1).max(80),
  choices: z.array(z.string().trim().min(1).max(160)).max(4).optional(),
  answer: z.string().trim().min(1).max(200),
  acceptedAnswers: z.array(z.string().trim().min(1).max(200)).max(4).optional(),
  explanation: z.string().trim().min(1).max(400),
  applicationQuestion: z.boolean(),
}).strict();

export const RevisionCardSchema = z.object({
  id: z.string().trim().min(1).max(80),
  front: z.string().trim().min(1).max(240),
  back: z.string().trim().min(1).max(600),
  example: z.string().trim().max(300).nullable(),
  relatedTopic: z.string().trim().min(1).max(120),
  conceptId: z.string().trim().min(1).max(80),
  difficulty: z.enum(["easy", "medium", "hard"]),
}).strict();

export const RevisionCardProgressSchema = RevisionCardSchema.extend({
  teacherId: TeacherIdSchema,
  status: z.enum(["new", "mastered", "needs_revision"]),
  intervalDays: z.number().int().min(0).max(365),
  dueAt: z.iso.datetime(),
  timesReviewed: z.number().int().min(0).max(10_000),
  lastReviewedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
}).strict();

export const StudySetSchema = z.object({
  questions: z.array(ChallengeQuestionSchema).min(3).max(5),
  cards: z.array(RevisionCardSchema).min(3).max(8),
}).strict();

export const StudySetRequestSchema = z.object({
  topic: z.string().trim().min(1).max(120),
  teacher: TeacherIdSchema,
  angerLevel: AngerLevelSchema,
  originalLessonContext: LessonSchema,
  contextToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  weakConceptIds: z.array(z.string().trim().min(1).max(80)).max(3),
  previousQuestionPrompts: z.array(z.string().trim().min(1).max(300)).max(5).optional(),
  variation: z.number().int().min(0).max(20),
}).strict();

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.enum([
      "INVALID_REQUEST",
      "REQUEST_TOO_LARGE",
      "RATE_LIMITED",
      "RATE_LIMIT_UNAVAILABLE",
      "AI_UNAVAILABLE",
      "AI_TIMEOUT",
      "AI_RESPONSE_INVALID",
      "AI_PROVIDER_ERROR",
      "LESSON_CONTEXT_INVALID",
      "INTERNAL_ERROR",
    ]),
    message: z.string().min(1).max(240),
  }).strict(),
}).strict();

export type TeacherIdValue = z.infer<typeof TeacherIdSchema>;
export type LessonConcept = z.infer<typeof LessonConceptSchema>;
export type LessonContext = z.infer<typeof LessonContextSchema>;
export type Lesson = z.infer<typeof LessonSchema>;
export type ExplainRequest = z.infer<typeof ExplainRequestSchema>;
export type ExplainResponse = z.infer<typeof ExplainResponseSchema>;
export type GradeRequest = z.infer<typeof GradeRequestSchema>;
export type GradeResult = z.infer<typeof GradeResultSchema>;
export type ReteachRequest = z.infer<typeof ReteachRequestSchema>;
export type ReteachResult = z.infer<typeof ReteachResultSchema>;
export type FollowUpRequest = z.infer<typeof FollowUpRequestSchema>;
export type FollowUpResult = z.infer<typeof FollowUpResultSchema>;
export type ConceptDiagram = z.infer<typeof ConceptDiagramSchema>;
export type ClassroomConversation = z.infer<typeof ClassroomConversationSchema>;
export type ClassroomConversationTurn = z.infer<typeof ClassroomConversationTurnSchema>;
export type SmartGraph = z.infer<typeof SmartGraphSchema>;
export type ChallengeQuestion = z.infer<typeof ChallengeQuestionSchema>;
export type RevisionCard = z.infer<typeof RevisionCardSchema>;
export type StudySet = z.infer<typeof StudySetSchema>;
export type StudySetRequest = z.infer<typeof StudySetRequestSchema>;
