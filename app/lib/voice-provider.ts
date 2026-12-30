import "server-only";

import { getFishVoiceConfiguration } from "./fish-config";
import type { TeacherId } from "./teachers";

const maximumAudioBytes = 12 * 1024 * 1024;

export class VoiceProviderError extends Error {
  constructor(
    readonly status: 502 | 503 | 504,
    readonly code:
      | "VOICE_NOT_CONFIGURED"
      | "VOICE_CREDITS_INSUFFICIENT"
      | "VOICE_ID_NOT_FOUND"
      | "VOICE_REQUEST_REJECTED"
      | "VOICE_PROVIDER_AUTH"
      | "VOICE_PROVIDER_PERMISSION"
      | "VOICE_PROVIDER_RATE_LIMITED"
      | "VOICE_PROVIDER_UNAVAILABLE"
      | "VOICE_PROVIDER_TIMEOUT"
      | "VOICE_RESPONSE_INVALID",
    message: string,
    readonly providerStatus?: number,
    readonly providerErrorCode?: string,
  ) {
    super(message);
    this.name = "VoiceProviderError";
  }
}

async function getFishProviderError(response: Response) {
  try {
    const body: unknown = await response.clone().json();
    if (typeof body !== "object" || body === null) return undefined;

    const reason =
      "reason" in body && typeof body.reason === "string"
        ? body.reason
        : "status" in body && typeof body.status === "string"
          ? body.status
          : undefined;
    const message =
      "message" in body && typeof body.message === "string"
        ? body.message
        : undefined;
    return { reason, message };
  } catch {
    return undefined;
  }
}

export function classifyFishProviderError(
  status: number,
  teacherName: string,
  providerError?: { reason?: string; message?: string },
) {
  const detail = providerError?.reason ?? providerError?.message;
  if (status === 401) {
    return new VoiceProviderError(
      503,
      "VOICE_PROVIDER_AUTH",
      "Fish Audio rejected the API key. Check FISH_API_KEY and account access.",
      status,
      detail,
    );
  }
  if (status === 402) {
    return new VoiceProviderError(
      503,
      "VOICE_CREDITS_INSUFFICIENT",
      "The Fish Audio account has insufficient API credit.",
      status,
      detail,
    );
  }
  if (status === 400 && /reference/i.test(detail ?? "")) {
    return new VoiceProviderError(
      502,
      "VOICE_ID_NOT_FOUND",
      `Fish Audio could not find or access the configured voice reference for ${teacherName}.`,
      status,
      detail,
    );
  }
  if (status === 400 || status === 422) {
    return new VoiceProviderError(
      502,
      "VOICE_REQUEST_REJECTED",
      `Fish Audio rejected the synthesis request for ${teacherName}. Check FISH_MODEL and the voice reference ID.`,
      status,
      detail,
    );
  }
  if (status === 429) {
    return new VoiceProviderError(
      503,
      "VOICE_PROVIDER_RATE_LIMITED",
      "Fish Audio is rate limiting voice requests. Try again shortly.",
      status,
      detail,
    );
  }
  return new VoiceProviderError(
    status >= 500 ? 503 : 502,
    "VOICE_PROVIDER_UNAVAILABLE",
    status >= 500
      ? "Fish Audio is temporarily unavailable."
      : "Fish Audio could not create audio for this request.",
    status,
    detail,
  );
}

async function readAudioBody(response: Response) {
  const contentLength = response.headers.get("content-length");
  if (contentLength && Number(contentLength) > maximumAudioBytes) {
    throw new VoiceProviderError(
      502,
      "VOICE_RESPONSE_INVALID",
      "Fish Audio returned an audio file that is too large.",
    );
  }
  if (!response.body) {
    throw new VoiceProviderError(
      502,
      "VOICE_RESPONSE_INVALID",
      "Fish Audio returned no audio.",
    );
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > maximumAudioBytes) {
      await reader.cancel();
      throw new VoiceProviderError(
        502,
        "VOICE_RESPONSE_INVALID",
        "Fish Audio returned an audio file that is too large.",
      );
    }
    chunks.push(value);
  }

  const audio = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    audio.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return audio;
}

function splitFishText(text: string, maximumLength = 600) {
  const normalized = text.trim();
  if (normalized.length <= maximumLength) return [normalized];

  const chunks: string[] = [];
  let remaining = normalized;
  while (remaining.length > maximumLength) {
    const window = remaining.slice(0, maximumLength);
    const sentenceBreak = Math.max(
      window.lastIndexOf(". "),
      window.lastIndexOf("? "),
      window.lastIndexOf("! "),
      window.lastIndexOf("\n"),
    );
    const breakIndex = sentenceBreak > maximumLength * 0.55
      ? sentenceBreak + 1
      : window.lastIndexOf(" ");
    const end = breakIndex > 0 ? breakIndex : maximumLength;
    chunks.push(remaining.slice(0, end).trim());
    remaining = remaining.slice(end).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

export async function synthesizeTeacherVoice(teacherId: TeacherId, text: string) {
  const cleanText = text.trim();
  if (!cleanText) {
    throw new VoiceProviderError(
      502,
      "VOICE_REQUEST_REJECTED",
      "Voice text must not be empty.",
    );
  }

  const apiKey = process.env.FISH_API_KEY?.trim();
  const model = process.env.FISH_MODEL?.trim() || "s3-pro-free";
  const profile = getFishVoiceConfiguration(teacherId);

  if (!apiKey) {
    throw new VoiceProviderError(
      503,
      "VOICE_NOT_CONFIGURED",
      "Fish Audio voice is not configured. Set FISH_API_KEY.",
    );
  }
  if (!profile.referenceId) {
    throw new VoiceProviderError(
      503,
      "VOICE_NOT_CONFIGURED",
      `Fish Audio voice is not configured. Set ${profile.referenceIdEnvironmentVariable}.`,
    );
  }

  const chunks = splitFishText(cleanText);
  const audioChunks: Uint8Array[] = [];

  for (const [chunkIndex, chunk] of chunks.entries()) {
    let response: Response;
    try {
      response = await fetch("https://api.fish.audio/v1/tts", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          model,
        },
        body: JSON.stringify({
          text: chunk,
          reference_id: profile.referenceId,
          format: "mp3",
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(90_000),
      });
    } catch (error) {
      if (
        (error instanceof Error || error instanceof DOMException) &&
        error.name === "TimeoutError"
      ) {
        throw new VoiceProviderError(
          504,
          "VOICE_PROVIDER_TIMEOUT",
          `Fish Audio took too long to create lesson chunk ${chunkIndex + 1}.`,
        );
      }
      throw new VoiceProviderError(
        503,
        "VOICE_PROVIDER_UNAVAILABLE",
        "Fish Audio could not be reached. Try again or use browser speech.",
      );
    }

    if (!response.ok) {
      const providerError = await getFishProviderError(response);
      console.error("Fish Audio TTS request failed:", {
        httpStatus: response.status,
        teacher: profile.name,
        chunk: chunkIndex + 1,
        providerError: {
          code: providerError?.reason ?? providerError?.message ?? "not_provided",
        },
      });
      throw classifyFishProviderError(
        response.status,
        profile.name,
        providerError,
      );
    }

    const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
    if (!contentType.startsWith("audio/")) {
      throw new VoiceProviderError(
        502,
        "VOICE_RESPONSE_INVALID",
        "Fish Audio returned an unexpected audio response.",
      );
    }
    audioChunks.push(await readAudioBody(response));
  }

  const combinedLength = audioChunks.reduce((total, chunk) => total + chunk.byteLength, 0);
  const combinedAudio = new Uint8Array(combinedLength);
  let offset = 0;
  for (const chunk of audioChunks) {
    combinedAudio.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combinedAudio;
}
