"use client";

import { useEffect, useState } from "react";
import TeacherVoiceControls from "./teacher-voice-controls";
import type { AngerLevel } from "../lib/lesson-selection";
import type { TeacherId } from "../lib/teachers";
import { getTeacherAudio } from "../lib/teacher-audio-client";
import { formatTeacherSpeechText } from "../lib/teacher-voices";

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
  const [preparedText, setPreparedText] = useState("");
  const text = [
    teacherDialogue,
    `Today's topic is ${topic}.`,
    explanation,
    `Everyday analogy: ${analogy.label}. ${analogy.detail}`,
    `Practical example: ${practicalExample}`,
    `Three things to remember: ${takeaways.map((item, index) => `${index + 1}. ${item}`).join(" ")}`,
  ].join("\n\n");
  const speechText = formatTeacherSpeechText(text, teacherId);
  const isPreloading = Boolean(speechText && preparedText !== speechText);

  useEffect(() => {
    if (!speechText) return;
    let active = true;
    void getTeacherAudio(teacherId, angerLevel, speechText).then(
      () => {
        if (active) setPreparedText(speechText);
      },
      () => {
        if (active) setPreparedText(speechText);
      },
    );
    return () => {
      active = false;
    };
  }, [angerLevel, speechText, teacherId]);

  return (
    <TeacherVoiceControls
      text={text}
      teacherId={teacherId}
      teacherColor={teacherColor}
      angerLevel={angerLevel}
      preloading={isPreloading}
      label="lesson"
      onSpeakingChange={onSpeakingChange}
    />
  );
}
