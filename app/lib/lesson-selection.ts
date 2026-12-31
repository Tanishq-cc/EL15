import { isTeacherId, type TeacherId } from "./teachers";
import { ExplainResponseSchema, type ExplainResponse } from "./ai-schemas";

export const lessonSelectionStorageKey = "eli5-lesson-selection";
export const teachBackAnswerStorageKey = "eli5-teachback-answer";
export const generatedLessonStorageKey = "eli5-generated-lesson";
export const studyWeakConceptsStorageKey = "eli5-study-weak-concepts";
export const lessonStorageUnavailable = "__lesson_session_storage_unavailable__";

export type AngerLevel = 1 | 2 | 3;

export type LessonSelection = {
  topic: string;
  teacherId: TeacherId;
  angerLevel: AngerLevel;
};

export function subscribeToLessonSelection(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

export function getLessonSelectionSnapshot() {
  try {
    return sessionStorage.getItem(lessonSelectionStorageKey) ?? "";
  } catch {
    return lessonStorageUnavailable;
  }
}

export function getTeachBackAnswerSnapshot() {
  try {
    return sessionStorage.getItem(teachBackAnswerStorageKey) ?? "";
  } catch {
    return lessonStorageUnavailable;
  }
}

export function getGeneratedLessonSnapshot() {
  try {
    return sessionStorage.getItem(generatedLessonStorageKey) ?? "";
  } catch {
    return lessonStorageUnavailable;
  }
}

export function getServerLessonSelectionSnapshot() {
  return null;
}

export function parseGeneratedLesson(value: string): ExplainResponse | null {
  try {
    const decoded: unknown = JSON.parse(value);
    const parsed = ExplainResponseSchema.safeParse(decoded);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isAngerLevel(value: unknown): value is AngerLevel {
  return value === 1 || value === 2 || value === 3;
}

export function parseLessonSelection(value: string): LessonSelection | null {
  let decoded: unknown;

  try {
    decoded = JSON.parse(value);
  } catch {
    return null;
  }

  if (!isRecord(decoded)) return null;

  const topic = decoded.topic;
  const teacherId = decoded.teacherId;
  const angerLevel = decoded.angerLevel;

  if (
    typeof topic !== "string" ||
    !topic.trim() ||
    !isTeacherId(teacherId) ||
    !isAngerLevel(angerLevel)
  ) {
    return null;
  }

  return { topic: topic.trim(), teacherId, angerLevel };
}
