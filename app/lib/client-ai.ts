import { ApiErrorSchema } from "./ai-schemas";
import type { z } from "zod";

export class AiRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiRequestError";
  }
}

export async function postAiJson<TSchema extends z.ZodType>(
  url: string,
  body: unknown,
  responseSchema: TSchema,
): Promise<z.output<TSchema>> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new AiRequestError("The AI service returned an unreadable response. Please try again.");
  }

  if (!response.ok) {
    const error = ApiErrorSchema.safeParse(payload);
    throw new AiRequestError(
      error.success
        ? error.data.error.message
        : "The AI service could not complete that request. Please try again.",
    );
  }

  const parsed = responseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AiRequestError("The AI service returned an unexpected response. Please try again.");
  }
  return parsed.data;
}
