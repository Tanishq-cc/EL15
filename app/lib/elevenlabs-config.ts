import "server-only";

import type { TeacherId } from "./teachers";

type VoiceIdEnvironmentVariable =
  | "ELEVENLABS_VOICE_ANGRY_PROFESSOR"
  | "ELEVENLABS_VOICE_DISAPPOINTED_PARENT"
  | "ELEVENLABS_VOICE_BOLLYWOOD_VILLAIN"
  | "ELEVENLABS_VOICE_OVEREXCITED_TEACHER";

type ElevenLabsTeacherProfile = {
  name: string;
  voiceIdEnvironmentVariable: VoiceIdEnvironmentVariable;
  voiceSettings: {
    stability: number;
    similarityBoost: number;
    style: number;
    useSpeakerBoost: boolean;
  };
};

export const elevenLabsTeacherProfiles: Record<TeacherId, ElevenLabsTeacherProfile> = {
  professor: {
    name: "Angry Professor",
    voiceIdEnvironmentVariable: "ELEVENLABS_VOICE_ANGRY_PROFESSOR",
    voiceSettings: {
      stability: 0.68,
      similarityBoost: 0.82,
      style: 0.48,
      useSpeakerBoost: true,
    },
  },
  parent: {
    name: "Disappointed Parent",
    voiceIdEnvironmentVariable: "ELEVENLABS_VOICE_DISAPPOINTED_PARENT",
    voiceSettings: {
      stability: 0.56,
      similarityBoost: 0.8,
      style: 0.62,
      useSpeakerBoost: true,
    },
  },
  villain: {
    name: "Bollywood Villain",
    voiceIdEnvironmentVariable: "ELEVENLABS_VOICE_BOLLYWOOD_VILLAIN",
    voiceSettings: {
      stability: 0.46,
      similarityBoost: 0.84,
      style: 0.72,
      useSpeakerBoost: true,
    },
  },
  coach: {
    name: "Overexcited Teacher",
    voiceIdEnvironmentVariable: "ELEVENLABS_VOICE_OVEREXCITED_TEACHER",
    voiceSettings: {
      stability: 0.38,
      similarityBoost: 0.78,
      style: 0.74,
      useSpeakerBoost: true,
    },
  },
};

export function getElevenLabsVoiceProfile(teacherId: TeacherId) {
  const profile = elevenLabsTeacherProfiles[teacherId];
  return {
    ...profile,
    voiceId: process.env[profile.voiceIdEnvironmentVariable]?.trim() || undefined,
  };
}
