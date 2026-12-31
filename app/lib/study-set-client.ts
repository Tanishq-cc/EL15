"use client";

import { StudySetSchema, type StudySet, type StudySetRequest } from "./ai-schemas";
import { postAiJson } from "./client-ai";

const maximumCachedRequests = 4;
const studySetRequests = new Map<string, Promise<StudySet>>();

function requestKey(request: StudySetRequest) {
  return JSON.stringify([
    request.contextToken,
    request.variation,
    request.weakConceptIds,
  ]);
}

export function generateStudySet(request: StudySetRequest) {
  const key = requestKey(request);
  const cachedRequest = studySetRequests.get(key);
  if (cachedRequest) {
    studySetRequests.delete(key);
    studySetRequests.set(key, cachedRequest);
    return cachedRequest;
  }

  const generated = postAiJson("/api/study-set", request, StudySetSchema);
  studySetRequests.set(key, generated);
  while (studySetRequests.size > maximumCachedRequests) {
    const oldestKey = studySetRequests.keys().next().value;
    if (oldestKey === undefined) break;
    studySetRequests.delete(oldestKey);
  }
  generated.catch(() => {
    if (studySetRequests.get(key) === generated) studySetRequests.delete(key);
  });
  return generated;
}
