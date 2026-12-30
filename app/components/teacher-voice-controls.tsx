"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { LoaderCircle, Pause, Play, RotateCcw, Square, Volume2 } from "lucide-react";
import type { AngerLevel } from "../lib/lesson-selection";
import {
  assignTeacherVoices,
  formatTeacherSpeechText,
  getTeacherSpeechStyle,
} from "../lib/teacher-voices";
import { getTeacherAudio } from "../lib/teacher-audio-client";
import type { TeacherId } from "../lib/teachers";

type SpeechStatus =
  | "checking"
  | "ready"
  | "loading"
  | "unsupported"
  | "speaking"
  | "paused"
  | "fallback"
  | "error";
type PlaybackSource = "fish" | "browser" | null;

type TeacherVoiceControlsProps = {
  text: string;
  teacherId: TeacherId;
  teacherColor: string;
  angerLevel: AngerLevel;
  label: string;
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
  onSpeakingChange,
  className,
}: TeacherVoiceControlsProps) {
  const [status, setStatus] = useState<SpeechStatus>("checking");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [source, setSource] = useState<PlaybackSource>(null);
  const [fallbackReason, setFallbackReason] = useState("");
  const utteranceId = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const onSpeakingChangeRef = useRef(onSpeakingChange);

  useEffect(() => {
    onSpeakingChangeRef.current = onSpeakingChange;
  }, [onSpeakingChange]);

  useEffect(() => {
    let active = true;
    let synthesis: SpeechSynthesis | undefined;
    let updateVoices: (() => void) | undefined;

    queueMicrotask(() => {
      if (!active) return;
      if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
        setStatus("ready");
        return;
      }

      synthesis = window.speechSynthesis;
      updateVoices = () => setVoices(synthesis?.getVoices() ?? []);
      updateVoices();
      synthesis.addEventListener("voiceschanged", updateVoices);
      setStatus("ready");
    });

    return () => {
      active = false;
      if (synthesis && updateVoices) {
        synthesis.removeEventListener("voiceschanged", updateVoices);
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      utteranceId.current += 1;
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      audioRef.current?.pause();
      audioRef.current = null;
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
      onSpeakingChangeRef.current?.(false);
    };
  }, [text, teacherId, angerLevel]);

  const selectedVoice = assignTeacherVoices(voices).get(teacherId);
  const readableText = formatTeacherSpeechText(text, teacherId);
  const controlsReady = status !== "checking" && Boolean(readableText);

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

  function startBrowserSpeech(id: number, reason: string) {
    if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
      setSource(null);
      setFallbackReason(`${reason} Browser speech is not supported here.`);
      setStatus("unsupported");
      onSpeakingChangeRef.current?.(false);
      return;
    }

    releaseAudio();
    const synthesis = window.speechSynthesis;
    synthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(readableText);
    if (selectedVoice) {
      utterance.voice = selectedVoice;
      utterance.lang = selectedVoice.lang;
    }

    const style = getTeacherSpeechStyle(teacherId, angerLevel);
    utterance.rate = style.rate;
    utterance.pitch = style.pitch;
    utterance.volume = style.volume;
    utterance.onstart = () => {
      if (utteranceId.current !== id) return;
      setSource("browser");
      setStatus("speaking");
      onSpeakingChangeRef.current?.(true);
    };
    utterance.onend = () => {
      if (utteranceId.current !== id) return;
      setSource(null);
      setStatus("fallback");
      onSpeakingChangeRef.current?.(false);
    };
    utterance.onerror = (event) => {
      if (utteranceId.current !== id) return;
      setSource(null);
      setStatus(event.error === "canceled" ? "ready" : "error");
      onSpeakingChangeRef.current?.(false);
    };

    try {
      setSource("browser");
      setFallbackReason(reason);
      setStatus("fallback");
      synthesis.speak(utterance);
    } catch {
      setSource(null);
      setStatus("error");
      onSpeakingChangeRef.current?.(false);
    }
  }

  async function playFromBeginning() {
    if (!controlsReady || status === "loading") return;

    utteranceId.current += 1;
    const currentUtteranceId = utteranceId.current;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    releaseAudio();
    onSpeakingChangeRef.current?.(false);
    setSource(null);
    setFallbackReason("");
    setStatus("loading");

    try {
      const audioBlob = await getTeacherAudio(teacherId, angerLevel, readableText);
      if (utteranceId.current !== currentUtteranceId) return;

      const audioUrl = URL.createObjectURL(audioBlob);
      audioUrlRef.current = audioUrl;
      const audio = new Audio(audioUrl);
      audioRef.current = audio;
      setSource("fish");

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
        setSource(null);
        setStatus("ready");
        onSpeakingChangeRef.current?.(false);
      };
      audio.onerror = () => {
        if (utteranceId.current !== currentUtteranceId) return;
        startBrowserSpeech(currentUtteranceId, "AI voice audio could not be played.");
      };

      await audio.play();
    } catch (error) {
      if (utteranceId.current !== currentUtteranceId) return;
      const reason = error instanceof Error
        ? error.message
        : "AI voice generation failed.";
      startBrowserSpeech(currentUtteranceId, reason);
    }
  }

  function pause() {
    if (source === "fish" && audioRef.current) {
      audioRef.current.pause();
      return;
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.pause();
      setStatus("paused");
      onSpeakingChangeRef.current?.(false);
    }
  }

  function resume() {
    if (source === "fish" && audioRef.current) {
      void audioRef.current.play().catch(() => {
        startBrowserSpeech(utteranceId.current, "AI voice audio could not resume.");
      });
      return;
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.resume();
      setStatus("speaking");
      onSpeakingChangeRef.current?.(true);
    }
  }

  function stop() {
    utteranceId.current += 1;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    releaseAudio();
    setSource(null);
    setStatus(fallbackReason ? "fallback" : "ready");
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
        <button type="button" onClick={stop} disabled={status !== "speaking" && status !== "paused" && status !== "loading"} aria-label={`Stop ${label}`}>
          <Square size={12} fill="currentColor" /> STOP
        </button>
        <button type="button" onClick={playFromBeginning} disabled={!controlsReady || status === "loading"} aria-label={`Replay ${label}`}>
          <RotateCcw size={13} /> REPLAY
        </button>
      </div>

      <p className="voice-status" role="status" aria-live="polite">
        {status === "checking" && "Preparing voice playback…"}
        {status === "ready" && `${label} ready · AI voice first, browser fallback if unavailable`}
        {status === "loading" && <><LoaderCircle className="loading-spinner" size={14} /> Generating teacher voice…</>}
        {status === "unsupported" && fallbackReason}
        {status === "speaking" && `${label} is speaking${source === "browser" ? ` · browser voice fallback${fallbackReason ? ` · ${fallbackReason}` : ""}` : " · Fish Audio AI voice"}`}
        {status === "paused" && `${label} paused`}
        {status === "fallback" && `${fallbackReason || "Using browser speech synthesis."}${source === "browser" ? " Browser voice is active." : ""}`}
        {status === "error" && "Speech could not be played. Try replaying."}
      </p>
    </section>
  );
}
