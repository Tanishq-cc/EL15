"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { LoaderCircle, Play, Square } from "lucide-react";
import { getTeacherAudio } from "../lib/teacher-audio-client";
import type { TeacherId } from "../lib/teachers";

type PreviewStatus = "ready" | "loading" | "playing" | "error";

const previewText: Record<TeacherId, string> = {
  professor: "Pay attention. The key idea is simpler than you think. Let's examine it carefully.",
  parent: "I know you can understand this. Let me explain it one more time, nice and clearly.",
  villain: "And now, allow me to reveal the dramatic secret behind this idea.",
  coach: "This is the best topic ever! Let's jump in and learn something amazing together!",
};

let activePreviewOwner: symbol | null = null;
let stopActivePreview: (() => void) | null = null;

export default function TeacherVoicePreview({
  teacherId,
  teacherName,
  teacherColor,
}: {
  teacherId: TeacherId;
  teacherName: string;
  teacherColor: string;
}) {
  const [status, setStatus] = useState<PreviewStatus>("ready");
  const [message, setMessage] = useState("");
  const owner = useRef(Symbol("teacher-voice-preview"));
  const requestId = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  const releaseAudio = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    audioRef.current = null;
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    audioUrlRef.current = null;
  }, []);

  const stopOwnedPreview = useCallback((announce: boolean) => {
    if (activePreviewOwner !== owner.current) return;

    requestId.current += 1;
    releaseAudio();
    activePreviewOwner = null;
    stopActivePreview = null;
    if (announce) {
      setStatus("ready");
      setMessage("Voice preview stopped.");
    }
  }, [releaseAudio]);

  useEffect(() => () => {
    requestId.current += 1;
    releaseAudio();
    if (activePreviewOwner === owner.current) {
      activePreviewOwner = null;
      stopActivePreview = null;
    }
  }, [releaseAudio]);

  async function startPreview() {
    if (status === "loading" || status === "playing") {
      stopOwnedPreview(true);
      return;
    }

    stopActivePreview?.();
    releaseAudio();
    const currentRequestId = ++requestId.current;
    activePreviewOwner = owner.current;
    stopActivePreview = () => stopOwnedPreview(true);
    setStatus("loading");
    setMessage("");

    try {
      const blob = await getTeacherAudio(teacherId, 2, previewText[teacherId]);
      if (requestId.current !== currentRequestId) return;

      const audioUrl = URL.createObjectURL(blob);
      audioUrlRef.current = audioUrl;
      const audio = new Audio(audioUrl);
      audioRef.current = audio;
      audio.onended = () => {
        if (requestId.current !== currentRequestId) return;
        releaseAudio();
        activePreviewOwner = null;
        stopActivePreview = null;
        setStatus("ready");
        setMessage(`${teacherName} voice preview completed.`);
      };
      audio.onerror = () => {
        if (requestId.current !== currentRequestId) return;
        stopOwnedPreview(false);
        setStatus("error");
        setMessage("The generated voice audio could not be played.");
      };

      await audio.play();
      if (requestId.current === currentRequestId) setStatus("playing");
    } catch (error) {
      if (requestId.current !== currentRequestId) return;
      stopOwnedPreview(false);
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "Voice preview failed.");
    }
  }

  return (
    <div
      className="teacher-voice-preview"
      style={{ "--teacher-accent": teacherColor } as CSSProperties}
    >
      <button
        type="button"
        onClick={startPreview}
        aria-label={`${status === "playing" || status === "loading" ? "Stop" : "Test"} ${teacherName} voice`}
        aria-busy={status === "loading"}
      >
        {status === "loading"
          ? <LoaderCircle className="loading-spinner" size={14} />
          : status === "playing"
            ? <Square size={12} fill="currentColor" />
            : <Play size={13} fill="currentColor" />}
        {status === "loading" ? "GENERATING SAMPLE..." : status === "playing" ? "STOP PREVIEW" : "TEST VOICE"}
      </button>
      <p role="status" aria-live="polite">
        {message || (status === "ready" ? `Preview ${teacherName}'s Fish Audio voice` : "")}
      </p>
    </div>
  );
}
