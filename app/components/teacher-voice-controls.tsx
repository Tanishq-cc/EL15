"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { LoaderCircle, Pause, Play, RotateCcw, Square, Volume2 } from "lucide-react";
import type { AngerLevel } from "../lib/lesson-selection";
import { formatTeacherSpeechText } from "../lib/teacher-voices";
import { cancelTeacherAudio, getTeacherAudio } from "../lib/teacher-audio-client";
import type { TeacherId } from "../lib/teachers";

type SpeechStatus =
  | "ready"
  | "loading"
  | "speaking"
  | "paused"
  | "error";

type TeacherVoiceControlsProps = {
  text: string;
  teacherId: TeacherId;
  teacherColor: string;
  angerLevel: AngerLevel;
  label: string;
  preloading?: boolean;
  onSpeakingChange?: (speaking: boolean) => void;
  className?: string;
};

export default function TeacherVoiceControls({
  text,
  teacherId,
  angerLevel,
  ...props
}: TeacherVoiceControlsProps) {
  return (
    <TeacherVoicePlayer
      key={`${teacherId}:${angerLevel}:${text}`}
      text={text}
      teacherId={teacherId}
      angerLevel={angerLevel}
      {...props}
    />
  );
}

function TeacherVoicePlayer({
  text,
  teacherId,
  teacherColor,
  angerLevel,
  label,
  preloading = false,
  onSpeakingChange,
  className,
}: TeacherVoiceControlsProps) {
  const [status, setStatus] = useState<SpeechStatus>("ready");
  const [errorMessage, setErrorMessage] = useState("");
  const utteranceId = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const playbackRate = 1.2;
  const onSpeakingChangeRef = useRef(onSpeakingChange);
  const readableText = useMemo(
    () => formatTeacherSpeechText(text, teacherId),
    [teacherId, text],
  );

  useEffect(() => {
    onSpeakingChangeRef.current = onSpeakingChange;
  }, [onSpeakingChange]);

  useEffect(() => {
    return () => {
      utteranceId.current += 1;
      cancelTeacherAudio(teacherId, angerLevel, readableText);
      audioRef.current?.pause();
      audioRef.current = null;
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
      onSpeakingChangeRef.current?.(false);
    };
  }, [angerLevel, readableText, teacherId]);

  const controlsReady = Boolean(readableText);

  function releaseAudio() {
    const audio = audioRef.current;
    if (audio) {
      audio.onplay = null;
      audio.onpause = null;
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    audioRef.current = null;
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    audioUrlRef.current = null;
  }

  function reportFishAudioError(id: number, reason: string) {
    if (utteranceId.current !== id) return;
    cancelTeacherAudio(teacherId, angerLevel, readableText);
    releaseAudio();
    setErrorMessage(reason);
    setStatus("error");
    onSpeakingChangeRef.current?.(false);
  }

  async function playFromBeginning() {
    if (!controlsReady || status === "loading") return;

    utteranceId.current += 1;
    const currentUtteranceId = utteranceId.current;

    releaseAudio();
    onSpeakingChangeRef.current?.(false);
    setErrorMessage("");
    setStatus("loading");

    try {
      const audioBlob = await getTeacherAudio(teacherId, angerLevel, readableText);
      if (utteranceId.current !== currentUtteranceId) return;

      const audioUrl = URL.createObjectURL(audioBlob);
      audioUrlRef.current = audioUrl;
      const audio = new Audio(audioUrl);
      audio.playbackRate = playbackRate;
      audio.preservesPitch = true;
      audioRef.current = audio;

      audio.onplay = () => {
        if (utteranceId.current !== currentUtteranceId) return;
        setStatus("speaking");
        onSpeakingChangeRef.current?.(true);
      };
      audio.onpause = () => {
        if (utteranceId.current !== currentUtteranceId || audio.ended) return;
        setStatus("paused");
        onSpeakingChangeRef.current?.(false);
      };
      audio.onended = () => {
        if (utteranceId.current !== currentUtteranceId) return;
        releaseAudio();
        setStatus("ready");
        onSpeakingChangeRef.current?.(false);
      };
      audio.onerror = () => {
        if (utteranceId.current !== currentUtteranceId) return;
        reportFishAudioError(
          currentUtteranceId,
          "Fish Audio could not play the complete audio. Retry playback.",
        );
      };

      await audio.play();
    } catch (error) {
      if (utteranceId.current !== currentUtteranceId) return;
      const reason = error instanceof Error
        ? error.message
        : "Fish Audio could not generate the lesson audio.";
      reportFishAudioError(currentUtteranceId, reason);
    }
  }

  function pause() {
    audioRef.current?.pause();
  }

  function resume() {
    void audioRef.current?.play().catch(() => {
      reportFishAudioError(utteranceId.current, "Fish Audio could not resume playback. Retry the audio.");
    });
  }

  function stop() {
    utteranceId.current += 1;
    cancelTeacherAudio(teacherId, angerLevel, readableText);
    releaseAudio();
    setErrorMessage("");
    setStatus("ready");
    onSpeakingChangeRef.current?.(false);
  }

  return (
    <section
      className={`teacher-voice-controls${className ? ` ${className}` : ""}`}
      style={{ "--teacher-accent": teacherColor } as CSSProperties}
      aria-label={`${label} voice controls`}
    >
      <div className="voice-transport" role="group" aria-label={`${label} playback`}>
        <button type="button" onClick={playFromBeginning} disabled={!controlsReady || status === "speaking" || status === "paused" || status === "loading"} aria-label={`Play ${label}`}>
          <Play size={13} fill="currentColor" /> PLAY
        </button>
        <button type="button" onClick={pause} disabled={status !== "speaking"} aria-label={`Pause ${label}`}>
          <Pause size={13} /> PAUSE
        </button>
        <button type="button" onClick={resume} disabled={status !== "paused"} aria-label={`Resume ${label}`}>
          <Volume2 size={13} /> RESUME
        </button>
        <button type="button" onClick={stop} disabled={status !== "speaking" && status !== "paused" && status !== "loading" && !preloading} aria-label={`Stop ${label}`}>
          <Square size={12} fill="currentColor" /> STOP
        </button>
        <button type="button" onClick={playFromBeginning} disabled={!controlsReady || status === "loading"} aria-label={`Replay ${label}`}>
          <RotateCcw size={13} /> {status === "error" ? "RETRY FISH AUDIO" : "REPLAY"}
        </button>
      </div>

      <p
        className="voice-status"
        role={status === "error" ? "alert" : "status"}
        aria-live={status === "error" ? "assertive" : "polite"}
      >
        {status === "ready" && `${label} ready · Fish Audio only · ${playbackRate}× speed`}
        {(status === "loading" || preloading) && <><LoaderCircle className="loading-spinner" size={14} /> Preparing Fish Audio voice…</>}
        {status === "speaking" && `${label} is speaking · Fish Audio · ${playbackRate}× speed`}
        {status === "paused" && `${label} paused`}
        {status === "error" && (errorMessage || "Fish Audio could not complete playback. Retry Fish Audio.")}
      </p>
    </section>
  );
}
