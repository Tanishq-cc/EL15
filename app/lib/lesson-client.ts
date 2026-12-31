"use client";

import type { AngerLevel } from "./lesson-selection";
import { ExplainResponseSchema, type ExplainRequestSchema } from "./ai-schemas";
import type { z } from "zod";
import { postAiJson } from "./client-ai";
import type { TeacherId } from "./teachers";

type ExplainRequest = z.input<typeof ExplainRequestSchema>;
type ExplainResponse = z.infer<typeof ExplainResponseSchema>;

const maximumCachedRequests = 4;
const lessonRequests = new Map<string, Promise<ExplainResponse>>();

function requestKey(request: ExplainRequest) {
  return JSON.stringify([
    request.topic,
    request.teacher,
    request.angerLevel,
    request.variation ?? 0,
  ]);
}

export function generateLesson(request: ExplainRequest) {
  const key = requestKey(request);
  const cachedRequest = lessonRequests.get(key);
  if (cachedRequest) {
    lessonRequests.delete(key);
    lessonRequests.set(key, cachedRequest);
    return cachedRequest;
  }

  const generated = postAiJson("/api/explain", request, ExplainResponseSchema);
  lessonRequests.set(key, generated);
  while (lessonRequests.size > maximumCachedRequests) {
    const oldestKey = lessonRequests.keys().next().value;
    if (oldestKey === undefined) break;
    lessonRequests.delete(oldestKey);
  }
  generated.catch(() => {
    if (lessonRequests.get(key) === generated) lessonRequests.delete(key);
  });
  return generated;
}

export function prefetchLesson(selection: {
  topic: string;
  teacherId: TeacherId;
  angerLevel: AngerLevel;
}) {
  return generateLesson({
    topic: selection.topic,
    teacher: selection.teacherId,
    angerLevel: selection.angerLevel,
    variation: 0,
  });
}
