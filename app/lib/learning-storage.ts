"use client";

import type { LearningProfile } from "./learning-types";

export const learningStudentKeyStorage = "eli5-learning-student-key";
const namedProfilesStorage = "eli5-learning-named-profiles";
const activeStudentKeyStorage = "eli5-active-learning-student-key";
const lessonStudentNameStorage = "eli5-lesson-student-name";

type LocalNamedProfile = {
  name: string;
  studentKey: string;
};

function isStudentKey(value: string | null): value is string {
  return value !== null && /^[A-Za-z0-9_-]{43}$/.test(value);
}

function createStudentKey() {
  return globalThis.crypto.randomUUID().replaceAll("-", "") +
    globalThis.crypto.randomUUID().replaceAll("-", "").slice(0, 11);
}

function readNamedProfiles(): LocalNamedProfile[] {
  const stored = localStorage.getItem(namedProfilesStorage);
  if (!stored) return [];

  const parsed: unknown = JSON.parse(stored);
  if (
    !Array.isArray(parsed) ||
    parsed.some((profile) =>
      typeof profile !== "object" ||
      profile === null ||
      !("name" in profile) ||
      typeof profile.name !== "string" ||
      !("studentKey" in profile) ||
      typeof profile.studentKey !== "string" ||
      !isStudentKey(profile.studentKey),
    )
  ) {
    throw new Error("Saved learner profiles are invalid. Clear this browser's learning profile data and try again.");
  }
  return parsed;
}

export function getLearningStudentKey() {
  try {
    const activeStudentKey = localStorage.getItem(activeStudentKeyStorage);
    if (isStudentKey(activeStudentKey)) return activeStudentKey;
    const existing = localStorage.getItem(learningStudentKeyStorage);
    if (isStudentKey(existing)) return existing;
    const created = createStudentKey();
    localStorage.setItem(learningStudentKeyStorage, created);
    return created;
  } catch {
    return "";
  }
}

export function beginNamedLearningSession(name: string) {
  const cleanName = name.trim();
  if (!cleanName || cleanName.length > 60) {
    throw new Error("Enter a display name between 1 and 60 characters.");
  }

  const profiles = readNamedProfiles();
  const existing = profiles.find(
    (profile) => profile.name.trim().toLowerCase() === cleanName.toLowerCase(),
  );
  const profile = existing ?? { name: cleanName, studentKey: createStudentKey() };
  const updatedProfiles = existing
    ? profiles.map((item) => item === existing ? { ...item, name: cleanName } : item)
    : [...profiles, profile];

  localStorage.setItem(namedProfilesStorage, JSON.stringify(updatedProfiles));
  localStorage.setItem(activeStudentKeyStorage, profile.studentKey);
  sessionStorage.setItem(lessonStudentNameStorage, cleanName);
}

function getLessonStudentName() {
  try {
    return sessionStorage.getItem(lessonStudentNameStorage)?.trim() ?? "";
  } catch {
    return "";
  }
}

export async function getLearningProfile(): Promise<LearningProfile | null> {
  const studentKey = getLearningStudentKey();
  if (!studentKey) return null;
  const response = await fetch("/api/learning", {
    headers: { "x-eli5-student-key": studentKey },
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Learning history could not be loaded.");
  const payload: unknown = await response.json();
  if (typeof payload !== "object" || payload === null || !("profile" in payload)) {
    throw new Error("Learning history returned an unreadable response.");
  }
  return payload.profile as LearningProfile | null;
}

export async function recordLearningAttempt(body: {
  studentName?: string;
  topic: string;
  score: number;
  teacherId: "professor" | "parent" | "villain" | "coach";
  attemptType: "lesson" | "reteach";
  conceptIds: string[];
  understoodConceptIds?: string[];
  misunderstoodConceptIds?: string[];
  conceptTitles?: Record<string, string>;
  completionKey?: string;
}) {
  const studentKey = getLearningStudentKey();
  if (!studentKey) return null;
  const response = await fetch("/api/learning", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-eli5-student-key": studentKey,
    },
    body: JSON.stringify({
      ...body,
      studentName: getLessonStudentName() || body.studentName,
    }),
  });
  if (!response.ok) throw new Error("Learning progress could not be saved.");
  const payload: unknown = await response.json();
  return payload && typeof payload === "object" && "profile" in payload
    ? payload.profile as LearningProfile
    : null;
}

export async function deleteLearningProfile() {
  const studentKey = getLearningStudentKey();
  if (!studentKey) return;
  const response = await fetch("/api/learning", {
    method: "DELETE",
    headers: { "x-eli5-student-key": studentKey },
  });
  if (!response.ok) throw new Error("Learning history could not be deleted.");
  try {
    if (!isStudentKey(localStorage.getItem(activeStudentKeyStorage))) {
      localStorage.removeItem(learningStudentKeyStorage);
    }
  } catch {
    // The server record was deleted; the local profile can be cleared later.
  }
}
