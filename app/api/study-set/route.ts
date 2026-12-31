import { handleAiPost } from "../../lib/ai-api";
import { generateStudySet } from "../../lib/ai";
import { StudySetRequestSchema } from "../../lib/ai-schemas";

export const maxDuration = 60;

export function POST(request: Request) {
  return handleAiPost(request, StudySetRequestSchema, generateStudySet);
}
