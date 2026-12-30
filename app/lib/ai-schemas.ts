import { z } from "zod";

export const TeacherIdSchema = z.enum(["professor", "parent", "villain", "coach"]);
export const AngerLevelSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);

const ShortTextSchema = z.string().trim().min(1).max(400);

export const LessonConceptSchema = z.object({
  id: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(100),
  detail: z.string().trim().min(1).max(300),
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
  conversationHistory: z.array(z.object({
    role: z.enum(["student", "teacher"]),
    text: z.string().trim().min(1).max(1_800),
  }).strict()).max(12).optional(),
}).strict();

export const FollowUpResultSchema = z.object({
  answer: z.string().trim().min(1).max(1_800),
  speechBubble: z.string().trim().min(1).max(300),
  relatedConceptIds: z.array(z.string().trim().min(1).max(80)).max(3),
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
