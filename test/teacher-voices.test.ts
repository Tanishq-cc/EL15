import { describe, expect, it } from "vitest";
import {
  assignTeacherVoices,
  formatTeacherSpeechText,
  getTeacherSpeechStyle,
  teacherVoiceProfiles,
} from "../app/lib/teacher-voices";

function voice(name: string, lang = "en-US"): SpeechSynthesisVoice {
  return {
    name,
    lang,
    voiceURI: name,
    default: false,
    localService: true,
  };
}

describe("teacher speech voice assignment", () => {
  it("defines independent browser and anger-level profiles for each teacher", () => {
    const profiles = Object.values(teacherVoiceProfiles).map((profile) => profile.browser);

    expect(profiles).toHaveLength(4);
    expect(new Set(profiles.map((profile) => profile.delivery.pitch)).size).toBe(4);
    expect(new Set(profiles.map((profile) => profile.delivery.rate)).size).toBe(4);
    expect(new Set(profiles.map((profile) => profile.delivery.volume)).size).toBeGreaterThan(1);
    expect(profiles.every((profile) =>
      profile.preferredVoiceNames.length > 0 &&
      profile.preferredLanguages.includes("en-US") &&
      profile.angerAdjustments[1] &&
      profile.angerAdjustments[2] &&
      profile.angerAdjustments[3],
    )).toBe(true);
  });

  it("chooses distinct character-matched English voices when available", () => {
    const voices = [
      voice("Samantha"),
      voice("Daniel", "en-GB"),
      voice("Fred"),
      voice("Good News"),
      voice("Junior"),
      voice("Alice", "it-IT"),
    ];

    const assigned = assignTeacherVoices(voices);

    expect(assigned.get("professor")?.name).toBe("Daniel");
    expect(assigned.get("parent")?.name).toBe("Samantha");
    expect(assigned.get("villain")?.name).toBe("Fred");
    expect(assigned.get("coach")?.name).toBe("Junior");
    expect(new Set([...assigned.values()].map((item) => item.voiceURI)).size).toBe(4);
  });

  it("falls back to available English voices and never assigns a non-English voice", () => {
    const assigned = assignTeacherVoices([
      voice("French Voice", "fr-FR"),
      voice("English One"),
      voice("English Two", "en-GB"),
    ]);

    expect([...assigned.values()].every((item) => item.lang.startsWith("en"))).toBe(true);
    expect(assigned.get("professor")?.name).toBe("English One");
    expect(assigned.get("parent")?.name).toBe("English Two");
  });

  it("returns no assignment when the device has no English speech voice", () => {
    expect(assignTeacherVoices([voice("French Voice", "fr-FR")]).size).toBe(0);
  });

  it.each(["professor", "parent", "villain", "coach"] as const)(
    "changes the %s voice delivery at every anger level",
    (teacher) => {
      const calm = getTeacherSpeechStyle(teacher, 1);
      const heated = getTeacherSpeechStyle(teacher, 2);
      const feral = getTeacherSpeechStyle(teacher, 3);

      expect(calm).not.toEqual(heated);
      expect(heated).not.toEqual(feral);
    },
  );

  it("makes the villain delivery slower and the coach delivery brighter and faster", () => {
    const villain = getTeacherSpeechStyle("villain", 2);
    const coach = getTeacherSpeechStyle("coach", 2);

    expect(villain.rate).toBeLessThan(1);
    expect(villain.pitch).toBeLessThan(1);
    expect(coach.rate).toBeGreaterThan(1);
    expect(coach.pitch).toBeGreaterThan(1);
    expect(villain.volume).toBeGreaterThan(0);
    expect(villain.volume).toBeLessThanOrEqual(1);
  });

  it("adds persona-specific pauses between spoken sections", () => {
    const narration = "The key idea.\n\nA practical example.";

    expect(formatTeacherSpeechText(narration, "professor")).toContain("\n\n");
    expect(formatTeacherSpeechText(narration, "parent")).toContain(" … ");
    expect(formatTeacherSpeechText(narration, "villain")).toContain(" … … ");
  });
});
