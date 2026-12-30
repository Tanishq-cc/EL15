import type { AngerLevel } from "./lesson-selection";
import type { TeacherId } from "./teachers";

const maximumCachedRequests = 8;
const audioRequests = new Map<string, Promise<Blob>>();

async function createAudioRequest(
  teacherId: TeacherId,
  angerLevel: AngerLevel,
  text: string,
) {
  const response = await fetch("/api/voice", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ teacherId, angerLevel, text }),
    cache: "no-store",
  });

  if (!response.ok) {
    let message = `Voice request failed (${response.status}).`;
    try {
      const body: unknown = await response.json();
      if (
        typeof body === "object" &&
        body !== null &&
        "error" in body &&
        typeof body.error === "object" &&
        body.error !== null &&
        "message" in body.error &&
        typeof body.error.message === "string"
      ) {
        message = body.error.message;
        if (
          "providerHttpStatus" in body.error &&
          typeof body.error.providerHttpStatus === "number"
        ) {
          const providerErrorCode = "providerErrorCode" in body.error &&
            typeof body.error.providerErrorCode === "string"
            ? ` · ${body.error.providerErrorCode}`
            : "";
          message += ` (Voice provider HTTP ${body.error.providerHttpStatus}${providerErrorCode})`;
        }
      }
    } catch {
      // The response may not contain JSON; keep the safe status-based message.
    }
    throw new Error(message);
  }

  const audio = await response.blob();
  if (audio.size === 0 || !audio.type.startsWith("audio/")) {
    throw new Error("The voice provider returned an invalid audio file.");
  }
  return audio;
}

export function getTeacherAudio(
  teacherId: TeacherId,
  angerLevel: AngerLevel,
  text: string,
) {
  const cacheKey = JSON.stringify([teacherId, angerLevel, text]);
  const cachedRequest = audioRequests.get(cacheKey);
  if (cachedRequest) return cachedRequest;

  const request = createAudioRequest(teacherId, angerLevel, text);
  audioRequests.set(cacheKey, request);
  while (audioRequests.size > maximumCachedRequests) {
    const oldestKey = audioRequests.keys().next().value;
    if (oldestKey === undefined) break;
    audioRequests.delete(oldestKey);
  }
  request.catch(() => audioRequests.delete(cacheKey));
  return request;
}
