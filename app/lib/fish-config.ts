import "server-only";

import type { TeacherId } from "./teachers";

type FishVoiceEnvironmentVariable =
  | "FISH_VOICE_ANGRY_PROFESSOR"
  | "FISH_VOICE_DISAPPOINTED_PARENT"
  | "FISH_VOICE_BOLLYWOOD_VILLAIN"
  | "FISH_VOICE_OVEREXCITED_TEACHER";

type FishTeacherProfile = {
  name: string;
  referenceIdEnvironmentVariable: FishVoiceEnvironmentVariable;
};

export const fishTeacherProfiles: Record<TeacherId, FishTeacherProfile> = {
  professor: {
    name: "Angry Professor",
    referenceIdEnvironmentVariable: "FISH_VOICE_ANGRY_PROFESSOR",
  },
  parent: {
    name: "Disappointed Parent",
    referenceIdEnvironmentVariable: "FISH_VOICE_DISAPPOINTED_PARENT",
  },
  villain: {
    name: "Bollywood Villain",
    referenceIdEnvironmentVariable: "FISH_VOICE_BOLLYWOOD_VILLAIN",
  },
  coach: {
    name: "Overexcited Teacher",
    referenceIdEnvironmentVariable: "FISH_VOICE_OVEREXCITED_TEACHER",
  },
};

export function getFishVoiceConfiguration(teacherId: TeacherId) {
  const profile = fishTeacherProfiles[teacherId];
  return {
    ...profile,
    referenceId: process.env[profile.referenceIdEnvironmentVariable]?.trim() || undefined,
  };
}
