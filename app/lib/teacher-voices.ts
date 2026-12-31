import type { TeacherId } from "./teachers";

const paragraphSeparators: Record<TeacherId, string> = {
  professor: "\n\n",
  parent: " … ",
  villain: " … … ",
  coach: "\n\n",
};

export function formatTeacherSpeechText(text: string, teacherId: TeacherId) {
  return text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .join(paragraphSeparators[teacherId]);
}
