import "server-only";

import { getFishVoiceConfiguration } from "./fish-config";
import type { TeacherId } from "./teachers";

const maximumAudioBytes = 12 * 1024 * 1024;
const voiceRequestTimeoutMs = 240_000;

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
  if (status === 403) {
    return new VoiceProviderError(
      503,
      "VOICE_PROVIDER_PERMISSION",
      "Fish Audio denied access to the configured model or voice reference. Check the account and model permissions.",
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

function limitAudioSize(
  body: ReadableStream<Uint8Array>,
  callerSignal: AbortSignal | undefined,
  timeoutSignal: AbortSignal,
) {
  const reader = body.getReader();
  let totalBytes = 0;
  let cancelled = callerSignal?.aborted ?? false;
  let timedOut = timeoutSignal.aborted;

  const removeAbortListeners = () => {
    callerSignal?.removeEventListener("abort", onCallerAbort);
    timeoutSignal.removeEventListener("abort", onTimeout);
  };
  const onCallerAbort = () => {
    cancelled = true;
    removeAbortListeners();
    void reader.cancel(callerSignal?.reason).catch(() => undefined);
  };
  const onTimeout = () => {
    timedOut = true;
    removeAbortListeners();
    void reader.cancel(timeoutSignal.reason).catch(() => undefined);
  };
  callerSignal?.addEventListener("abort", onCallerAbort, { once: true });
  timeoutSignal.addEventListener("abort", onTimeout, { once: true });

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (cancelled) {
          removeAbortListeners();
          controller.close();
          return;
        }
        if (timedOut) {
          removeAbortListeners();
          controller.error(new VoiceProviderError(
            504,
            "VOICE_PROVIDER_TIMEOUT",
            "Fish Audio took too long to finish the voice audio.",
          ));
          return;
        }
        const { done, value } = await reader.read();
        if (cancelled || callerSignal?.aborted) {
          removeAbortListeners();
          controller.close();
          return;
        }
        if (timedOut || timeoutSignal.aborted) {
          removeAbortListeners();
          controller.error(new VoiceProviderError(
            504,
            "VOICE_PROVIDER_TIMEOUT",
            "Fish Audio took too long to finish the voice audio.",
          ));
          return;
        }
        if (done) {
          removeAbortListeners();
          controller.close();
          return;
        }
        totalBytes += value.byteLength;
        if (totalBytes > maximumAudioBytes) {
          await reader.cancel();
          removeAbortListeners();
          controller.error(new VoiceProviderError(
            502,
            "VOICE_RESPONSE_INVALID",
            "Fish Audio returned an audio file that is too large.",
          ));
          return;
        }
        controller.enqueue(value);
      } catch (error) {
        if (cancelled || callerSignal?.aborted) {
          removeAbortListeners();
          controller.close();
          return;
        }
        if (timedOut || timeoutSignal.aborted) {
          removeAbortListeners();
          controller.error(new VoiceProviderError(
            504,
            "VOICE_PROVIDER_TIMEOUT",
            "Fish Audio took too long to finish the voice audio.",
          ));
          return;
        }
        removeAbortListeners();
        controller.error(error);
      }
    },
    cancel(reason) {
      removeAbortListeners();
      return reader.cancel(reason);
    },
  });
}

async function requestFishAudio(
  text: string,
  teacherName: string,
  referenceId: string,
  apiKey: string,
  model: string,
  signal?: AbortSignal,
) {
  let response: Response;
  const timeoutSignal = AbortSignal.timeout(voiceRequestTimeoutMs);
  const requestSignal = AbortSignal.any([
    signal ?? new AbortController().signal,
    timeoutSignal,
  ]);
  try {
    response = await fetch("https://api.fish.audio/v1/tts", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        model,
      },
      body: JSON.stringify({
        text,
        reference_id: referenceId,
        format: "mp3",
        latency: "low",
      }),
      cache: "no-store",
      signal: requestSignal,
    });
  } catch (error) {
    if (
      (error instanceof Error || error instanceof DOMException) &&
      error.name === "TimeoutError"
    ) {
      throw new VoiceProviderError(
        504,
        "VOICE_PROVIDER_TIMEOUT",
        "Fish Audio took too long to start the audio stream.",
      );
    }
    if (signal?.aborted) throw error;
    throw new VoiceProviderError(
      503,
      "VOICE_PROVIDER_UNAVAILABLE",
      "Fish Audio could not be reached. Retry the audio in a moment.",
    );
  }

  if (!response.ok) {
    const providerError = await getFishProviderError(response);
    console.error("Fish Audio TTS request failed:", {
      httpStatus: response.status,
      teacher: teacherName,
      providerError: {
        code: providerError?.reason ?? providerError?.message ?? "not_provided",
      },
    });
    throw classifyFishProviderError(response.status, teacherName, providerError);
  }

  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("audio/")) {
    throw new VoiceProviderError(
      502,
      "VOICE_RESPONSE_INVALID",
      "Fish Audio returned an unexpected audio response.",
    );
  }
  if (!response.body) {
    throw new VoiceProviderError(
      502,
      "VOICE_RESPONSE_INVALID",
      "Fish Audio returned no audio.",
    );
  }
  return limitAudioSize(response.body, signal, timeoutSignal);
}

function getVoiceRequestConfiguration(teacherId: TeacherId, text: string) {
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
  const referenceId = profile.referenceId;

  if (!apiKey) {
    throw new VoiceProviderError(
      503,
      "VOICE_NOT_CONFIGURED",
      "Fish Audio voice is not configured. Set FISH_API_KEY.",
    );
  }
  if (!referenceId) {
    throw new VoiceProviderError(
      503,
      "VOICE_NOT_CONFIGURED",
      `Fish Audio voice is not configured. Set ${profile.referenceIdEnvironmentVariable}.`,
    );
  }

  return { cleanText, profile, referenceId, apiKey, model };
}

export async function synthesizeTeacherVoiceStream(
  teacherId: TeacherId,
  text: string,
  signal?: AbortSignal,
) {
  const { cleanText, profile, referenceId, apiKey, model } =
    getVoiceRequestConfiguration(teacherId, text);

  return requestFishAudio(
    cleanText,
    profile.name,
    referenceId,
    apiKey,
    model,
    signal,
  );
}

export async function synthesizeTeacherVoice(teacherId: TeacherId, text: string) {
  const stream = await synthesizeTeacherVoiceStream(teacherId, text);
  return readAudioBody(new Response(stream, {
    headers: { "Content-Type": "audio/mpeg" },
  }));
}
