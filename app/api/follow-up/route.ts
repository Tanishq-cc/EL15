import { handleAiPost } from "../../lib/ai-api";
import { answerFollowUp } from "../../lib/ai";
import { FollowUpRequestSchema } from "../../lib/ai-schemas";

export const maxDuration = 60;

export function POST(request: Request) {
  return handleAiPost(request, FollowUpRequestSchema, answerFollowUp);
}
