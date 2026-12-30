import { handleAiPost } from "../../lib/ai-api";
import { explainTopic } from "../../lib/ai";
import { ExplainRequestSchema } from "../../lib/ai-schemas";

export const maxDuration = 60;

export function POST(request: Request) {
  return handleAiPost(request, ExplainRequestSchema, explainTopic);
}
