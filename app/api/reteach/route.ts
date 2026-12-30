import { handleAiPost } from "../../lib/ai-api";
import { reteachConcept } from "../../lib/ai";
import { ReteachRequestSchema } from "../../lib/ai-schemas";

export const maxDuration = 60;

export function POST(request: Request) {
  return handleAiPost(request, ReteachRequestSchema, reteachConcept);
}
