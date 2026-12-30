import { afterEach, describe, expect, it, vi } from "vitest";
import {
  beginNamedLearningSession,
  getLearningStudentKey,
  learningStudentKeyStorage,
} from "../app/lib/learning-storage";

function createStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => values.delete(key),
    setItem: (key, value) => values.set(key, String(value)),
  };
}

describe("named learner profiles", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("isolates named profiles while leaving the existing anonymous profile untouched", () => {
    const localStorage = createStorage();
    const sessionStorage = createStorage();
    vi.stubGlobal("localStorage", localStorage);
    vi.stubGlobal("sessionStorage", sessionStorage);

    const oldAnonymousKey = "a".repeat(43);
    localStorage.setItem(learningStudentKeyStorage, oldAnonymousKey);

    beginNamedLearningSession("Ava");
    const avaKey = getLearningStudentKey();
    beginNamedLearningSession("ava");
    const sameAvaKey = getLearningStudentKey();
    beginNamedLearningSession("Sam");
    const samKey = getLearningStudentKey();

    expect(avaKey).not.toBe(oldAnonymousKey);
    expect(sameAvaKey).toBe(avaKey);
    expect(samKey).not.toBe(avaKey);
    expect(localStorage.getItem(learningStudentKeyStorage)).toBe(oldAnonymousKey);
    expect(sessionStorage.getItem("eli5-lesson-student-name")).toBe("Sam");
  });
});
