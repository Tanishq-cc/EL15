"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import {
  LoaderCircle,
  Mic,
  MicOff,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { AngerLevel } from "../lib/lesson-selection";
import type { Lesson, FollowUpResult } from "../lib/ai-schemas";
import type { Teacher } from "../lib/teachers";
import { FollowUpResultSchema } from "../lib/ai-schemas";
import { AiRequestError, postAiJson } from "../lib/client-ai";
import { getTeacherAudio } from "../lib/teacher-audio-client";

type ConversationState = "idle" | "listening" | "processing" | "speaking";
type ConversationTurn = { role: "student" | "teacher"; text: string };

type SpeechRecognitionEventLike = Event & {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      0: { transcript: string };
    };
  };
};

type SpeechRecognitionErrorEventLike = Event & {
  error: string;
};

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export default function VoiceConversation({
  teacher,
  angerLevel,
  topic,
  lesson,
  contextToken,
  onSpeakingChange,
}: {
  teacher: Teacher;
  angerLevel: AngerLevel;
  topic: string;
  lesson: Lesson;
  contextToken: string;
  onSpeakingChange: (speaking: boolean) => void;
}) {
  const [conversationState, setConversationState] = useState<ConversationState>("idle");
  const [liveTranscript, setLiveTranscript] = useState("");
  const [textQuestion, setTextQuestion] = useState("");
  const [error, setError] = useState("");
  const [history, setHistory] = useState<ConversationTurn[]>([]);
  const [muted, setMuted] = useState(false);
  const [submissionLocked, setSubmissionLocked] = useState(false);
  const [waveBars, setWaveBars] = useState<number[]>(() =>
    Array.from({ length: 18 }, () => 18),
  );
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const analyserFrameRef = useRef<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const requestIdRef = useRef(0);
  const submissionLockedRef = useRef(false);

  function releaseAudio() {
    if (analyserFrameRef.current !== null) {
      cancelAnimationFrame(analyserFrameRef.current);
      analyserFrameRef.current = null;
    }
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

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
      recognitionRef.current?.abort();
      recognitionRef.current = null;
      releaseAudio();
      if (audioContextRef.current) {
        void audioContextRef.current.close();
        audioContextRef.current = null;
      }
      onSpeakingChange(false);
    };
  }, [onSpeakingChange]);

  async function speakText(text: string) {
    releaseAudio();
    setConversationState("processing");
    onSpeakingChange(false);
    const blob = await getTeacherAudio(teacher.id, angerLevel, text);
    const url = URL.createObjectURL(blob);
    audioUrlRef.current = url;
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.volume = muted ? 0 : 1;

    try {
      const AudioContextConstructor =
        window.AudioContext ??
        (window as typeof window & {
          webkitAudioContext?: typeof AudioContext;
        }).webkitAudioContext;
      if (AudioContextConstructor) {
        const context = audioContextRef.current ?? new AudioContextConstructor();
        audioContextRef.current = context;
        if (context.state === "suspended") await context.resume();
        if (context.state === "running") {
          const source = context.createMediaElementSource(audio);
          const analyser = context.createAnalyser();
          analyser.fftSize = 64;
          analyser.smoothingTimeConstant = 0.75;
          source.connect(analyser);
          analyser.connect(context.destination);

          const frequencyData = new Uint8Array(analyser.frequencyBinCount);
          const updateVisualizer = () => {
            analyser.getByteFrequencyData(frequencyData);
            const nextBars = Array.from({ length: 18 }, (_, index) => {
              const dataIndex = Math.min(
                frequencyData.length - 1,
                Math.floor(index * frequencyData.length / 18),
              );
              return 8 + Math.round((frequencyData[dataIndex] / 255) * 38);
            });
            setWaveBars(nextBars);
            analyserFrameRef.current = requestAnimationFrame(updateVisualizer);
          };
          updateVisualizer();
        }
      }
    } catch {
      // Fish playback remains valid even if browser audio visualization is unsupported.
    }

    audio.onplay = () => {
      setConversationState("speaking");
      onSpeakingChange(true);
    };
    audio.onended = () => {
      releaseAudio();
      setWaveBars(Array.from({ length: 18 }, () => 18));
      setConversationState("idle");
      onSpeakingChange(false);
    };
    audio.onerror = () => {
      releaseAudio();
      setWaveBars(Array.from({ length: 18 }, () => 18));
      setConversationState("idle");
      onSpeakingChange(false);
      setError("Fish Audio could not play the teacher response.");
    };

    await audio.play();
  }

  async function submitQuestion(question: string) {
    const cleanQuestion = question.trim();
    if (!cleanQuestion || submissionLockedRef.current) return;
    submissionLockedRef.current = true;
    setSubmissionLocked(true);
    requestIdRef.current += 1;
    const requestId = requestIdRef.current;

    setLiveTranscript("");
    setTextQuestion("");
    setError("");
    setConversationState("processing");
    onSpeakingChange(false);

    const nextHistory: ConversationTurn[] = [
      ...history,
      { role: "student" as const, text: cleanQuestion },
    ].slice(-12);
    setHistory(nextHistory);

    try {
      const result = await postAiJson(
        "/api/follow-up",
        {
          topic,
          teacher: teacher.id,
          angerLevel,
          originalLessonContext: lesson,
          contextToken,
          question: cleanQuestion,
          conversationHistory: nextHistory,
        },
        FollowUpResultSchema,
      ) as FollowUpResult;

      if (requestIdRef.current !== requestId) return;
      setHistory((current) =>
        [...current, { role: "teacher" as const, text: result.answer }].slice(-12),
      );

      try {
        await speakText([result.speechBubble, result.answer].join("\n\n"));
      } catch (voiceError) {
        setConversationState("idle");
        onSpeakingChange(false);
        setError(
          voiceError instanceof Error
            ? voiceError.message
            : "The teacher response was created, but Fish Audio could not play it.",
        );
      }
    } catch (submissionError) {
      if (requestIdRef.current !== requestId) return;
      setConversationState("idle");
      setError(
        submissionError instanceof AiRequestError
          ? submissionError.message
          : "Couldn't send that question. Please try again.",
      );
    } finally {
      submissionLockedRef.current = false;
      setSubmissionLocked(false);
    }
  }

  function stopTeacher() {
    requestIdRef.current += 1;
    submissionLockedRef.current = false;
    setSubmissionLocked(false);
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    releaseAudio();
    setConversationState("idle");
    setLiveTranscript("");
    onSpeakingChange(false);
  }

  function replayLastAnswer() {
    const lastTeacherTurn = [...history].reverse().find((turn) => turn.role === "teacher");
    if (!lastTeacherTurn || submissionLockedRef.current) return;
    void speakText(lastTeacherTurn.text).catch((voiceError) => {
      setConversationState("idle");
      onSpeakingChange(false);
      setError(
        voiceError instanceof Error
          ? voiceError.message
          : "Fish Audio could not replay the response.",
      );
    });
  }

  function toggleMute() {
    setMuted((current) => {
      const nextMuted = !current;
      if (audioRef.current) audioRef.current.volume = nextMuted ? 0 : 1;
      return nextMuted;
    });
  }

  async function startListening() {
    if (submissionLockedRef.current || conversationState === "speaking") {
      stopTeacher();
    }
    if (!window.isSecureContext) {
      setError("Microphone voice input needs HTTPS or localhost. Open http://localhost:3000 or use the text box.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser cannot request the Mac microphone. Use Chrome or the text box.");
      return;
    }

    const SpeechRecognitionApi =
      (
        window as typeof window & {
          SpeechRecognition?: SpeechRecognitionConstructor;
          webkitSpeechRecognition?: SpeechRecognitionConstructor;
        }
      ).SpeechRecognition ??
      (
        window as typeof window & {
          SpeechRecognition?: SpeechRecognitionConstructor;
          webkitSpeechRecognition?: SpeechRecognitionConstructor;
        }
      ).webkitSpeechRecognition;

    if (!SpeechRecognitionApi) {
      setError("Voice recognition is not supported here. Use the text box below.");
      return;
    }

    setError("");
    try {
      const permissionStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      permissionStream.getTracks().forEach((track) => track.stop());
    } catch (permissionError) {
      setConversationState("idle");
      if (
        typeof permissionError === "object" &&
        permissionError !== null &&
        "name" in permissionError &&
        (permissionError.name === "NotAllowedError" ||
          permissionError.name === "PermissionDeniedError")
      ) {
        setError("Microphone permission was denied. Allow it in macOS System Settings and this browser, then retry.");
      } else if (
        typeof permissionError === "object" &&
        permissionError !== null &&
        "name" in permissionError &&
        permissionError.name === "NotFoundError"
      ) {
        setError("No Mac microphone was found. Connect or select an input device, then retry.");
      } else {
        setError("The Mac microphone could not start. Check browser permission and input settings.");
      }
      return;
    }

    setLiveTranscript("");
    const recognition = new SpeechRecognitionApi();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-US";
    recognitionRef.current = recognition;

    recognition.onstart = () => setConversationState("listening");
    recognition.onresult = (event) => {
      let interim = "";
      let finalText = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const transcript = event.results[index][0].transcript;
        if (event.results[index].isFinal) finalText += transcript;
        else interim += transcript;
      }
      setLiveTranscript(`${finalText}${interim}`.trim());
      if (finalText.trim()) void submitQuestion(finalText.trim());
    };
    recognition.onerror = (event) => {
      recognitionRef.current = null;
      setConversationState("idle");
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setError("Microphone permission was denied. Allow it or use the text box.");
      } else if (event.error === "no-speech") {
        setError("No speech was detected. Try again.");
      } else {
        setError("Voice recognition stopped. You can retry or type your question.");
      }
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      if (!submissionLockedRef.current) setConversationState("idle");
    };

    try {
      recognition.start();
    } catch {
      setConversationState("idle");
      setError("The microphone could not start. Check browser permission.");
    }
  }

  function handleTextSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitQuestion(textQuestion);
  }

  return (
    <section
      className="voice-conversation"
      style={{ "--teacher-accent": teacher.color } as CSSProperties}
      aria-label={`Talk to ${teacher.name}`}
    >
      <div className="voice-conversation-heading">
        <div>
          <span>LIVE CONVERSATION</span>
          <b>{conversationState === "idle"
            ? "READY"
            : conversationState === "listening"
              ? "LISTENING"
              : conversationState === "processing"
                ? "PROCESSING"
                : "SPEAKING"}</b>
        </div>
        <div className={`voice-waveform${conversationState === "speaking" ? " is-active" : ""}`} aria-label="Audio visualizer">
          {waveBars.map((height, index) => (
            <span
              key={index}
              style={{ height: `${conversationState === "speaking" ? height : 8}px` }}
            />
          ))}
        </div>
      </div>

      <div className="voice-conversation-controls" role="group" aria-label="Voice conversation controls">
        <button
          type="button"
          className={`microphone-button${conversationState === "listening" ? " is-listening" : ""}`}
          onClick={conversationState === "listening" ? stopTeacher : startListening}
          aria-label={conversationState === "listening" ? "Stop listening" : `Ask ${teacher.name} with the microphone`}
        >
          {conversationState === "listening"
            ? <MicOff size={18} />
            : <Mic size={18} />}
        </button>
        <button type="button" onClick={toggleMute} aria-label={muted ? "Unmute teacher" : "Mute teacher"}>
          {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          {muted ? "MUTE" : "SOUND"}
        </button>
        <button type="button" onClick={replayLastAnswer} disabled={history.every((turn) => turn.role !== "teacher")} aria-label="Replay last teacher answer">
          <RotateCcw size={15} /> REPLAY
        </button>
        <button type="button" onClick={stopTeacher} disabled={conversationState === "idle"} aria-label="Stop teacher speech">
          <Square size={13} fill="currentColor" /> STOP
        </button>
      </div>

      {(conversationState === "listening" || liveTranscript) && (
        <div className="live-transcription" role="status" aria-live="polite">
          <span>YOU&apos;RE SAYING</span>
          <p>{liveTranscript || "Listening…"}</p>
        </div>
      )}

      {conversationState === "processing" && (
        <p className="conversation-processing" role="status">
          <LoaderCircle className="loading-spinner" size={14} /> {teacher.name} is thinking…
        </p>
      )}

      {error && <p className="selection-error" role="alert">{error}</p>}

      <form className="conversation-text-fallback" onSubmit={handleTextSubmit}>
        <label htmlFor="conversation-question">TYPE A QUESTION INSTEAD</label>
        <div>
          <input
            id="conversation-question"
            value={textQuestion}
            onChange={(event) => setTextQuestion(event.target.value)}
            maxLength={600}
            placeholder="Ask a follow-up..."
            disabled={submissionLocked || conversationState === "processing"}
          />
          <button type="submit" disabled={submissionLocked || !textQuestion.trim()}>
            SEND
          </button>
        </div>
      </form>

      {history.length > 0 && (
        <ol className="conversation-history" aria-label="Conversation history">
          {history.map((turn, index) => (
            <li key={`${turn.role}-${index}`} className={`conversation-turn conversation-turn-${turn.role}`}>
              <span>{turn.role === "student" ? "YOU" : teacher.name.toUpperCase()}</span>
              <p>{turn.text}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
