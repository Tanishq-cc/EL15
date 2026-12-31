import { z } from "zod";
import { checkVoiceRateLimit, RateLimitStoreUnavailableError } from "../../lib/rate-limit";
import { VoiceProviderError, synthesizeTeacherVoiceStream } from "../../lib/voice-provider";

export const maxDuration = 300;

const maximumRequestBytes = 64 * 1024;
const noStoreHeaders = { "Cache-Control": "no-store" };
const VoiceRequestSchema = z.object({
  teacherId: z.enum(["professor", "parent", "villain", "coach"]),
  angerLevel: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  text: z.string().trim().min(1).max(8_000),
}).strict();

class VoiceRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "VoiceRequestError";
  }
}

async function readJsonBody(request: Request): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) {
    throw new VoiceRequestError(415, "INVALID_REQUEST", "Send voice details as JSON.");
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      throw new VoiceRequestError(400, "INVALID_REQUEST", "The request body is invalid.");
    }
    if (Number(contentLength) > maximumRequestBytes) {
      throw new VoiceRequestError(413, "REQUEST_TOO_LARGE", "The voice request is too large.");
    }
  }

  const reader = request.body?.getReader();
  if (!reader) throw new VoiceRequestError(400, "INVALID_REQUEST", "The request body is missing.");

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > maximumRequestBytes) {
      await reader.cancel();
      throw new VoiceRequestError(413, "REQUEST_TOO_LARGE", "The voice request is too large.");
    }
    chunks.push(value);
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    throw new VoiceRequestError(400, "INVALID_REQUEST", "The request body is not valid JSON.");
  }
}

function jsonError(
  status: number,
  code: string,
  message: string,
  retryAfter?: number,
  providerDetails?: { providerHttpStatus: number; providerErrorCode?: string },
) {
  const headers = new Headers(noStoreHeaders);
  if (retryAfter) headers.set("Retry-After", String(retryAfter));
  return Response.json({ error: { code, message, ...providerDetails } }, { status, headers });
}

export async function POST(request: Request) {
  try {
    if (!await checkVoiceRateLimit(request)) {
      throw new VoiceRequestError(
        429,
        "RATE_LIMITED",
        "Too many voice requests. Please wait a minute and try again.",
        60,
      );
    }

    const body = await readJsonBody(request);
    const parsed = VoiceRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new VoiceRequestError(
        400,
        "INVALID_REQUEST",
        "Choose a teacher and provide a non-empty explanation of up to 8,000 characters.",
      );
    }

    const audio = await synthesizeTeacherVoiceStream(
      parsed.data.teacherId,
      parsed.data.text,
      request.signal,
    );
    return new Response(audio, {
      headers: {
        ...noStoreHeaders,
        "Content-Type": "audio/mpeg",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (
      request.signal.aborted ||
      (
        typeof error === "object" &&
        error !== null &&
        "name" in error &&
        (error.name === "AbortError" || error.name === "ResponseAborted")
      )
    ) {
      return new Response(null, {
        status: 499,
        headers: noStoreHeaders,
      });
    }

    if (error instanceof VoiceRequestError) {
      return jsonError(error.status, error.code, error.message, error.retryAfterSeconds);
    }

    if (error instanceof VoiceProviderError) {
      return jsonError(
        error.status,
        error.code,
        error.message,
        undefined,
        error.providerStatus === undefined
          ? undefined
          : {
              providerHttpStatus: error.providerStatus,
              providerErrorCode: error.providerErrorCode,
            },
      );
    }

    if (error instanceof RateLimitStoreUnavailableError) {
      return jsonError(
        503,
        "RATE_LIMIT_UNAVAILABLE",
        error.reason === "not_configured"
          ? "Production voice service requires MONGODB_URI for shared rate limiting."
          : "The shared request limiter is temporarily unavailable.",
      );
    }

    console.error(
      "Unhandled voice route error:",
      error instanceof Error ? error.name : "UnknownError",
    );
    if (
      typeof error === "object" &&
      error !== null &&
      "name" in error &&
      error.name === "TimeoutError"
    ) {
      return jsonError(
        504,
        "VOICE_PROVIDER_TIMEOUT",
        "Fish Audio took too long to create the voice audio.",
      );
    }
    return jsonError(
      500,
      "VOICE_PROVIDER_UNAVAILABLE",
      "Fish Audio could not complete the voice request. Retry the audio in a moment.",
    );
  }
}
