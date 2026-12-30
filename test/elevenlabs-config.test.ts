import { describe, expect, it } from "vitest";
import { elevenLabsTeacherProfiles } from "../app/lib/elevenlabs-config";

describe("ElevenLabs teacher profile mapping", () => {
  it.each([
    ["professor", "ELEVENLABS_VOICE_ANGRY_PROFESSOR"],
    ["parent", "ELEVENLABS_VOICE_DISAPPOINTED_PARENT"],
    ["villain", "ELEVENLABS_VOICE_BOLLYWOOD_VILLAIN"],
    ["coach", "ELEVENLABS_VOICE_OVEREXCITED_TEACHER"],
  ] as const)("maps %s only to its own server environment variable", (teacherId, envName) => {
    const profile = elevenLabsTeacherProfiles[teacherId];

    expect(profile.voiceIdEnvironmentVariable).toBe(envName);
    expect(profile.name).toBeTruthy();
    expect(profile.voiceSettings.style).toBeGreaterThan(0);
    expect(profile.voiceSettings.style).toBeLessThanOrEqual(1);
    expect(profile.voiceSettings.stability).toBeGreaterThan(0);
    expect(profile.voiceSettings.stability).toBeLessThanOrEqual(1);
  });
});
