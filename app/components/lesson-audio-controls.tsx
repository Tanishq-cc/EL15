"use client";

import TeacherVoiceControls from "./teacher-voice-controls";
import type { AngerLevel } from "../lib/lesson-selection";
import type { TeacherId } from "../lib/teachers";

type LessonAudioControlsProps = {
  topic: string;
  explanation: string;
  teacherDialogue: string;
  analogy: { label: string; detail: string };
  practicalExample: string;
  takeaways: string[];
  teacherId: TeacherId;
  teacherColor: string;
  angerLevel: AngerLevel;
  onSpeakingChange?: (speaking: boolean) => void;
};

export default function LessonAudioControls({
  topic,
  explanation,
  teacherDialogue,
  analogy,
  practicalExample,
  takeaways,
  teacherId,
  teacherColor,
  angerLevel,
  onSpeakingChange,
}: LessonAudioControlsProps) {
  const text = [
    teacherDialogue,
    `Today's topic is ${topic}.`,
    explanation,
    `Everyday analogy: ${analogy.label}. ${analogy.detail}`,
    `Practical example: ${practicalExample}`,
    `Three things to remember: ${takeaways.map((item, index) => `${index + 1}. ${item}`).join(" ")}`,
  ].join("\n\n");

  return (
    <TeacherVoiceControls
      text={text}
      teacherId={teacherId}
      teacherColor={teacherColor}
      angerLevel={angerLevel}
      label="lesson"
      onSpeakingChange={onSpeakingChange}
    />
  );
}
