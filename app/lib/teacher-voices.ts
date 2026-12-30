import type { TeacherId } from "./teachers";
import type { AngerLevel } from "./lesson-selection";

type VoiceCharacteristic =
  | "deep"
  | "authoritative"
  | "mature"
  | "warm"
  | "expressive"
  | "theatrical"
  | "bright"
  | "energetic";

type VoiceDelivery = {
  pitch: number;
  rate: number;
  volume: number;
};

type TeacherVoiceProfile = {
  browser: {
    preferredLanguages: readonly string[];
    preferredVoiceNames: readonly string[];
    characteristics: readonly VoiceCharacteristic[];
    delivery: VoiceDelivery;
    angerAdjustments: Record<AngerLevel, VoiceDelivery>;
    paragraphPause: "standard" | "natural" | "dramatic";
  };
};

export const teacherVoiceProfiles: Record<TeacherId, TeacherVoiceProfile> = {
  professor: {
    browser: {
      preferredLanguages: ["en-US", "en-GB", "en"],
      preferredVoiceNames: ["daniel", "alex", "fred", "david", "guy", "rishi"],
      characteristics: ["deep", "authoritative"],
      delivery: { pitch: 0.76, rate: 1.08, volume: 1 },
      angerAdjustments: {
        1: { pitch: 1, rate: 0.96, volume: 0.96 },
        2: { pitch: 1.08, rate: 1.04, volume: 1 },
        3: { pitch: 1.18, rate: 1.12, volume: 1 },
      },
      paragraphPause: "standard",
    },
  },
  parent: {
    browser: {
      preferredLanguages: ["en-US", "en-GB", "en"],
      preferredVoiceNames: ["samantha", "karen", "moira", "victoria", "zira"],
      characteristics: ["mature", "warm", "expressive"],
      delivery: { pitch: 0.94, rate: 0.88, volume: 0.94 },
      angerAdjustments: {
        1: { pitch: 1, rate: 0.98, volume: 0.98 },
        2: { pitch: 1.06, rate: 1.04, volume: 1 },
        3: { pitch: 1.12, rate: 1.1, volume: 1 },
      },
      paragraphPause: "natural",
    },
  },
  villain: {
    browser: {
      preferredLanguages: ["en-US", "en-GB", "en"],
      preferredVoiceNames: ["zarvox", "fred", "daniel", "alex", "david"],
      characteristics: ["deep", "theatrical"],
      delivery: { pitch: 0.66, rate: 0.78, volume: 0.98 },
      angerAdjustments: {
        1: { pitch: 1.04, rate: 1.04, volume: 0.96 },
        2: { pitch: 1, rate: 0.96, volume: 1 },
        3: { pitch: 0.94, rate: 0.9, volume: 1 },
      },
      paragraphPause: "dramatic",
    },
  },
  coach: {
    browser: {
      preferredLanguages: ["en-US", "en-GB", "en"],
      preferredVoiceNames: ["junior", "tessa", "good news", "bubbles", "superstar", "samantha"],
      characteristics: ["bright", "energetic", "expressive"],
      delivery: { pitch: 1.24, rate: 1.16, volume: 1 },
      angerAdjustments: {
        1: { pitch: 1, rate: 1, volume: 0.98 },
        2: { pitch: 1.08, rate: 1.08, volume: 1 },
        3: { pitch: 1.16, rate: 1.16, volume: 1 },
      },
      paragraphPause: "standard",
    },
  },
};

const teacherOrder: TeacherId[] = ["professor", "parent", "villain", "coach"];
const characteristicNameHints: Record<VoiceCharacteristic, readonly string[]> = {
  deep: ["deep", "low", "male", "daniel", "fred", "david", "zarvox", "rishi"],
  authoritative: ["authoritative", "guy", "alex", "daniel", "fred"],
  mature: ["mature", "grandma", "grandpa", "karen", "moira", "samantha"],
  warm: ["warm", "samantha", "karen", "moira", "victoria"],
  expressive: ["expressive", "good news", "bubbles", "samantha", "tessa"],
  theatrical: ["theatrical", "zarvox", "trinoids", "bad news", "fred"],
  bright: ["bright", "junior", "tessa", "bubbles", "superstar"],
  energetic: ["energetic", "junior", "good news", "boing", "wobble"],
};

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function getTeacherSpeechStyle(teacherId: TeacherId, angerLevel: AngerLevel) {
  const profile = teacherVoiceProfiles[teacherId].browser;
  const adjustment = profile.angerAdjustments[angerLevel];

  return {
    pitch: clamp(profile.delivery.pitch * adjustment.pitch, 0.5, 2),
    rate: clamp(profile.delivery.rate * adjustment.rate, 0.5, 2),
    volume: clamp(profile.delivery.volume * adjustment.volume, 0, 1),
  };
}

export function formatTeacherSpeechText(text: string, teacherId: TeacherId) {
  const paragraphs = text.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  const pause = teacherVoiceProfiles[teacherId].browser.paragraphPause;

  if (pause === "natural") return paragraphs.join(" … ");
  if (pause === "dramatic") return paragraphs.join(" … … ");
  return paragraphs.join("\n\n");
}

function languageScore(voice: SpeechSynthesisVoice, preferredLanguages: readonly string[]) {
  const language = voice.lang.toLowerCase().replaceAll("_", "-");
  if (!language.startsWith("en-") && language !== "en") return -1_000;

  const preferredIndex = preferredLanguages.findIndex((preferred) =>
    preferred.toLowerCase() === language,
  );
  if (preferredIndex >= 0) return 300 - preferredIndex * 10;
  return 150;
}

function scoreVoice(profile: TeacherVoiceProfile["browser"], voice: SpeechSynthesisVoice) {
  const name = voice.name.toLocaleLowerCase();
  const language = languageScore(voice, profile.preferredLanguages);
  if (language < 0) return language;

  const preferredIndex = profile.preferredVoiceNames.findIndex((candidate) =>
    name.includes(candidate),
  );
  const preferredNameScore = preferredIndex >= 0 ? 500 - preferredIndex * 20 : 0;
  const characteristicScore = profile.characteristics.reduce((total, characteristic) => {
    const matchesHint = characteristicNameHints[characteristic].some((hint) =>
      name.includes(hint),
    );
    return total + (matchesHint ? 30 : 0);
  }, 0);

  return language + preferredNameScore + characteristicScore;
}

export function assignTeacherVoices(availableVoices: SpeechSynthesisVoice[]) {
  const englishVoices = availableVoices.filter((voice) => languageScore(
    voice,
    teacherVoiceProfiles.professor.browser.preferredLanguages,
  ) >= 0);
  const assignments = new Map<TeacherId, SpeechSynthesisVoice>();
  const usedVoiceUris = new Set<string>();

  for (const teacherId of teacherOrder) {
    const profile = teacherVoiceProfiles[teacherId].browser;
    const unassignedVoices = englishVoices.filter((voice) => !usedVoiceUris.has(voice.voiceURI));
    const candidates = unassignedVoices.length > 0 ? unassignedVoices : englishVoices;
    const selected = [...candidates].sort(
      (left, right) => scoreVoice(profile, right) - scoreVoice(profile, left),
    )[0];

    if (selected) {
      assignments.set(teacherId, selected);
      usedVoiceUris.add(selected.voiceURI);
    }
  }

  return assignments;
}
