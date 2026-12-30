import type { TeacherId } from "./teachers";

export type TeacherAnimationState =
  | "idle"
  | "talking"
  | "angry"
  | "furious"
  | "annoyed"
  | "eye-rolling"
  | "sarcastic"
  | "sarcastic-smirk"
  | "suspicious"
  | "shocked"
  | "frustrated"
  | "proud"
  | "happy"
  | "loving"
  | "loving-smile"
  | "sad"
  | "sighing"
  | "concerned"
  | "raised-eyebrows"
  | "head-shaking"
  | "surprised"
  | "celebrating"
  | "excited"
  | "extremely-excited"
  | "laughing"
  | "curious"
  | "confused"
  | "disappointed"
  | "thinking"
  | "neutral"
  | "evil-smile"
  | "sinister-grin"
  | "one-eyebrow-raised"
  | "menacing"
  | "dramatic-laughter"
  | "triumphant"
  | "huge-smile"
  | "wide-eyes"
  | "amazed";

export function getEvaluationAnimationState(
  score: number,
  teacherId: TeacherId,
  successfulRetry = false,
): TeacherAnimationState {
  if (successfulRetry || score >= 8) return "happy";
  if (score >= 4) {
    return teacherId === "parent" || teacherId === "villain" ? "thinking" : "confused";
  }
  return teacherId === "parent" || teacherId === "coach" ? "disappointed" : "angry";
}

export type ConversationEmotion =
  | "idle"
  | "talking"
  | "angry"
  | "sad"
  | "excited"
  | "surprised"
  | "confused"
  | "curious"
  | "sarcastic"
  | "happy"
  | "proud";

export function getPersonaExpression(
  teacherId: TeacherId,
  emotion: ConversationEmotion,
): TeacherAnimationState {
  if (emotion === "idle" || emotion === "talking") return emotion;

  const map: Record<TeacherId, Partial<Record<ConversationEmotion, TeacherAnimationState>>> = {
    professor: {
      angry: "furious",
      sad: "frustrated",
      excited: "proud",
      surprised: "shocked",
      confused: "suspicious",
      curious: "thinking",
      sarcastic: "sarcastic-smirk",
      happy: "proud",
      proud: "proud",
    },
    parent: {
      angry: "disappointed",
      sad: "sad",
      excited: "proud",
      surprised: "surprised",
      confused: "concerned",
      curious: "raised-eyebrows",
      sarcastic: "head-shaking",
      happy: "loving-smile",
      proud: "proud",
    },
    villain: {
      angry: "angry",
      sad: "disappointed",
      excited: "triumphant",
      surprised: "shocked",
      confused: "suspicious",
      curious: "one-eyebrow-raised",
      sarcastic: "sinister-grin",
      happy: "evil-smile",
      proud: "triumphant",
    },
    coach: {
      angry: "frustrated",
      sad: "concerned",
      excited: "extremely-excited",
      surprised: "wide-eyes",
      confused: "confused",
      curious: "curious",
      sarcastic: "surprised",
      happy: "huge-smile",
      proud: "celebrating",
    },
  };

  return map[teacherId][emotion] ?? "idle";
}
