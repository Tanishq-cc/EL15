import "server-only";

import { z } from "zod";
import {
  AiServiceError,
} from "./ai";
import { ApiErrorSchema } from "./ai-schemas";
import { checkAiRateLimit, RateLimitStoreUnavailableError } from "./rate-limit";

const maximumRequestBytes = 16 * 1024;
const noStoreHeaders = { "Cache-Control": "no-store" };

class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: z.infer<typeof ApiErrorSchema>["error"]["code"],
    readonly message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

async function readJsonBody(request: Request): Promise<unknown> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    throw new ApiRequestError(415, "INVALID_REQUEST", "Send the lesson details as JSON.");
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      throw new ApiRequestError(400, "INVALID_REQUEST", "The request body is invalid.");
    }
    if (Number(contentLength) > maximumRequestBytes) {
      throw new ApiRequestError(413, "REQUEST_TOO_LARGE", "The request is too large.");
    }
  }

  const reader = request.body?.getReader();
  if (!reader) throw new ApiRequestError(400, "INVALID_REQUEST", "The request body is missing.");

  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    byteLength += value.byteLength;
    if (byteLength > maximumRequestBytes) {
      await reader.cancel();
      throw new ApiRequestError(413, "REQUEST_TOO_LARGE", "The request is too large.");
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new ApiRequestError(400, "INVALID_REQUEST", "The request body is not valid JSON.");
  }
}

function errorResponse(
  status: number,
  code: z.infer<typeof ApiErrorSchema>["error"]["code"],
  message: string,
  retryAfterSeconds?: number,
) {
  const headers = new Headers(noStoreHeaders);
  if (retryAfterSeconds) headers.set("Retry-After", String(retryAfterSeconds));
  return Response.json({ error: { code, message } }, { status, headers });
}

function aiErrorResponse(error: AiServiceError) {
  switch (error.code) {
    case "AI_UNAVAILABLE":
      return errorResponse(
        503,
        error.code,
        "The AI classroom is not configured yet. Add the server-side Gemini API key and try again.",
      );
    case "AI_TIMEOUT":
      return errorResponse(504, error.code, "That took too long. Please try again.");
    case "AI_RESPONSE_INVALID":
      return errorResponse(
        502,
        error.code,
        "The AI returned a response we could not validate. Please try again.",
      );
    case "AI_PROVIDER_ERROR":
      if (error.providerStatus === 401 || error.providerStatus === 403) {
        return errorResponse(
          502,
          error.code,
          "Gemini rejected the configured API key or model access. Check your Gemini key and project permissions.",
        );
      }
      if (error.providerStatus === 429) {
        return errorResponse(
          503,
          error.code,
          "The Gemini project has reached its request quota. Check its limits or try again later.",
        );
      }
      if (error.providerStatus === 400) {
        return errorResponse(
          502,
          error.code,
          "Gemini rejected the request configuration. Check the model ID and API settings.",
        );
      }
      if (error.providerStatus && error.providerStatus >= 500) {
        return errorResponse(
          503,
          error.code,
          "Gemini is temporarily unavailable. Please retry in a moment.",
        );
      }
      return errorResponse(502, error.code, "The AI service could not complete that request. Please try again.");
    case "LESSON_CONTEXT_INVALID":
      return errorResponse(
        409,
        error.code,
        "This lesson session is out of date. Reload the lesson and try again.",
      );
  }
}

export async function handleAiPost<TSchema extends z.ZodType>(
  request: Request,
  schema: TSchema,
  handler: (input: z.output<TSchema>) => Promise<unknown>,
) {
  const rateLimitStartedAt = performance.now();
  let rateLimitDuration = 0;
  try {
    const isAllowed = await checkAiRateLimit(request);
    rateLimitDuration = performance.now() - rateLimitStartedAt;
    if (!isAllowed) {
      throw new ApiRequestError(
        429,
        "RATE_LIMITED",
        "Too many requests. Please wait a minute and try again.",
        60,
      );
    }

    const body = await readJsonBody(request);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new ApiRequestError(
        400,
        "INVALID_REQUEST",
        "Some lesson details are missing or invalid. Check them and try again.",
      );
    }

    const aiStartedAt = performance.now();
    const result = await handler(parsed.data);
    const headers = new Headers(noStoreHeaders);
    headers.set(
      "Server-Timing",
      `rate-limit;dur=${rateLimitDuration.toFixed(1)}, ai;dur=${(performance.now() - aiStartedAt).toFixed(1)}`,
    );
    return Response.json(result, { headers });
  } catch (error) {
    if (error instanceof ApiRequestError) {
      return errorResponse(error.status, error.code, error.message, error.retryAfterSeconds);
    }
    if (error instanceof AiServiceError) return aiErrorResponse(error);
    if (error instanceof RateLimitStoreUnavailableError) {
      if (error.reason === "not_configured") {
        return errorResponse(
          503,
          "RATE_LIMIT_UNAVAILABLE",
          "Production AI is not configured. Set MONGODB_URI to enable the shared rate limiter.",
        );
      }
      return errorResponse(
        503,
        "RATE_LIMIT_UNAVAILABLE",
        "The MongoDB rate limiter could not access its database. Check database permissions and try again.",
      );
    }

    console.error(
      "Unhandled AI route error:",
      error instanceof Error ? error.name : "UnknownError",
    );
    return errorResponse(
      500,
      "INTERNAL_ERROR",
      "The AI classroom hit an unexpected issue. Please try again.",
    );
  }
}
