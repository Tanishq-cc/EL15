"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import {
  Bookmark,
  BookmarkCheck,
  Brain,
  LoaderCircle,
  Mic,
  MicOff,
  Plus,
  Send,
  Trash2,
  Volume2,
} from "lucide-react";
import type {
  ClassroomConversation,
  ClassroomConversationTurn,
  FollowUpResult,
  Lesson,
} from "../lib/ai-schemas";
import {
  FollowUpResultSchema,
  type FollowUpRequest,
} from "../lib/ai-schemas";
import {
  deleteAllClassroomConversations,
  deleteClassroomConversation,
  getClassroomConversations,
  saveClassroomConversation,
} from "../lib/classroom-conversation-client";
import { AiRequestError, postAiJson } from "../lib/client-ai";
import { addRevisionCards } from "../lib/learning-storage";
import type { AngerLevel } from "../lib/lesson-selection";
import { teachers, type Teacher, type TeacherId } from "../lib/teachers";
import ConceptDiagram from "./concept-diagram";
import SmartGraph from "./smart-graph";
import TeacherVoiceControls from "./teacher-voice-controls";

type ConversationState = "idle" | "listening" | "processing" | "speaking";
type FollowUpAction = NonNullable<FollowUpRequest["action"]>;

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

const quickActions: {
  action: FollowUpAction;
  label: string;
  question: (topic: string, concepts: Lesson["concepts"]) => string;
}[] = [
  {
    action: "simplify",
    label: "Explain more simply",
    question: (topic) => `Explain ${topic} again using simpler words and one familiar analogy.`,
  },
  {
    action: "example",
    label: "Give me an example",
    question: (topic) => `Give me one clear, practical example of ${topic}.`,
  },
  {
    action: "steps",
    label: "Explain step by step",
    question: (topic) => `Explain ${topic} as a short sequence of clear steps.`,
  },
  {
    action: "graph",
    label: "Show me a graph",
    question: (topic) => `Would a graph help explain ${topic}? If so, create one with correct illustrative values and labels.`,
  },
  {
    action: "diagram",
    label: "Create a diagram",
    question: (topic) => `Would a simple concept diagram help explain ${topic}? If so, show the key relationships.`,
  },
  {
    action: "compare",
    label: "Compare two concepts",
    question: (_topic, concepts) =>
      `Compare ${concepts[0]?.title ?? "the first concept"} and ${concepts[1]?.title ?? "the second concept"} from this lesson.`,
  },
  {
    action: "application",
    label: "Real-world application",
    question: (topic) => `Show a real-world application of ${topic}, distinguishing examples from verified live data.`,
  },
  {
    action: "quiz",
    label: "Test my understanding",
    question: (topic) => `Ask me one short question about ${topic}. Do not reveal the answer until I respond.`,
  },
];

function createConversation(
  topic: string,
  teacher: TeacherId,
  angerLevel: AngerLevel,
  lesson: Lesson,
  contextToken: string,
): ClassroomConversation {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    topic,
    teacher,
    angerLevel,
    originalLessonContext: lesson,
    contextToken,
    turns: [],
    createdAt: now,
    updatedAt: now,
  };
}

function createTurn(
  role: ClassroomConversationTurn["role"],
  text: string,
  relatedConceptIds: string[] = [],
): ClassroomConversationTurn {
  return {
    id: crypto.randomUUID(),
    role,
    text,
    savedForReview: false,
    relatedConceptIds,
  };
}

function teacherForId(id: TeacherId): Teacher {
  return teachers.find((teacher) => teacher.id === id) ?? teachers[0]!;
}

function sourceKeyFor(conversationId: string, turnId: string) {
  return crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${conversationId}:${turnId}`),
  ).then((digest) =>
    [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, 43),
  );
}

function learnerMemoryFor(conversation: ClassroomConversation) {
  const questionCounts = new Map<string, { question: string; count: number }>();
  const signals = new Map<string, "struggling" | "understood">();

  for (const turn of conversation.turns) {
    if (turn.role === "student") {
      const key = turn.text.toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      const previous = questionCounts.get(key);
      questionCounts.set(key, {
        question: turn.text,
        count: (previous?.count ?? 0) + 1,
      });
    }
    for (const item of turn.conceptSignals ?? []) {
      if (item.signal === "neutral") continue;
      signals.set(item.conceptId, item.signal);
    }
  }

  return {
    repeatedQuestions: [...questionCounts.values()]
      .filter((item) => item.count > 1)
      .sort((left, right) => right.count - left.count)
      .slice(0, 3)
      .map((item) => item.question),
    strugglingConceptIds: [...signals]
      .filter(([, signal]) => signal === "struggling")
      .map(([id]) => id)
      .slice(0, 3),
    understoodConceptIds: [...signals]
      .filter(([, signal]) => signal === "understood")
      .map(([id]) => id)
      .slice(0, 3),
  };
}

export default function VoiceConversation({
  teacher,
  angerLevel,
  topic,
  lesson,
  contextToken,
  persistent,
  onActivityChange,
  onSpeakingChange,
}: {
  teacher: Teacher;
  angerLevel: AngerLevel;
  topic: string;
  lesson: Lesson;
  contextToken: string;
  persistent: boolean;
  onActivityChange: (activity: ConversationState) => void;
  onSpeakingChange: (speaking: boolean) => void;
}) {
  const [conversation, setConversation] = useState<ClassroomConversation | null>(null);
  const [savedConversations, setSavedConversations] = useState<ClassroomConversation[]>([]);
  const [conversationState, setConversationState] = useState<ConversationState>("idle");
  const [liveTranscript, setLiveTranscript] = useState("");
  const [textQuestion, setTextQuestion] = useState("");
  const [error, setError] = useState("");
  const [persistenceError, setPersistenceError] = useState("");
  const [isLoadingHistory, setIsLoadingHistory] = useState(persistent);
  const [isSavingCard, setIsSavingCard] = useState<string | null>(null);
  const [savedCardIds, setSavedCardIds] = useState<string[]>([]);
  const [playbackTurn, setPlaybackTurn] = useState<ClassroomConversationTurn | null>(null);
  const conversationRef = useRef<ClassroomConversation | null>(null);
  const lessonRef = useRef(lesson);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const requestIdRef = useRef(0);
  const submissionLockedRef = useRef(false);
  const activityRef = useRef<ConversationState>("idle");
  const activityCallbackRef = useRef(onActivityChange);
  const speakingCallbackRef = useRef(onSpeakingChange);

  function setActivity(activity: ConversationState) {
    activityRef.current = activity;
    setConversationState(activity);
    activityCallbackRef.current(activity);
    speakingCallbackRef.current(activity === "speaking");
  }

  function commitConversation(next: ClassroomConversation) {
    conversationRef.current = next;
    setConversation(next);
    setSavedConversations((current) => [
      next,
      ...current.filter((item) => item.id !== next.id),
    ].slice(0, 20));
  }

  async function persistConversation(next: ClassroomConversation) {
    if (!persistent) return true;
    try {
      const saved = await saveClassroomConversation(next);
      if (conversationRef.current?.id === saved.id) commitConversation(saved);
      setPersistenceError("");
      return true;
    } catch (saveError) {
      setPersistenceError(
        saveError instanceof Error
          ? saveError.message
          : "This conversation could not be saved.",
      );
      return false;
    }
  }

  useEffect(() => {
    lessonRef.current = lesson;
    activityCallbackRef.current = onActivityChange;
    speakingCallbackRef.current = onSpeakingChange;
  }, [lesson, onActivityChange, onSpeakingChange]);

  function createNewConversation() {
    const next = createConversation(topic, teacher.id, angerLevel, lessonRef.current, contextToken);
    commitConversation(next);
    setError("");
    setPlaybackTurn(null);
    setTextQuestion("");
    void persistConversation(next);
  }

  useEffect(() => {
    let active = true;
    const freshConversation = createConversation(
      topic,
      teacher.id,
      angerLevel,
      lessonRef.current,
      contextToken,
    );
    conversationRef.current = freshConversation;
    setConversation(freshConversation);
    setError("");
    setPersistenceError("");

    if (!persistent) {
      setIsLoadingHistory(false);
      return () => {
        active = false;
        requestIdRef.current += 1;
        recognitionRef.current?.abort();
      };
    }

    setIsLoadingHistory(true);
    void getClassroomConversations()
      .then((conversations) => {
        if (!active) return;
        const sameClass = conversations.filter((item) =>
          item.topic === topic && item.teacher === teacher.id,
        );
        setSavedConversations(sameClass);
        const latest = sameClass[0] ?? freshConversation;
        conversationRef.current = latest;
        setConversation(latest);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setPersistenceError(
          loadError instanceof Error
            ? loadError.message
            : "Saved conversations are unavailable.",
        );
      })
      .finally(() => {
        if (active) setIsLoadingHistory(false);
      });

    return () => {
      active = false;
      requestIdRef.current += 1;
      recognitionRef.current?.abort();
      recognitionRef.current = null;
    };
  }, [angerLevel, contextToken, persistent, teacher.id, topic]);

  useEffect(() => () => {
    requestIdRef.current += 1;
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    activityCallbackRef.current("idle");
    speakingCallbackRef.current(false);
  }, []);

  const activeConversation = conversation ?? createConversation(
    topic,
    teacher.id,
    angerLevel,
    lesson,
    contextToken,
  );
  const activeTeacher = teacherForId(activeConversation.teacher);
  const activeLesson = activeConversation.originalLessonContext;
  const suggestedQuestions = activeLesson.suggestedQuestions?.length
    ? activeLesson.suggestedQuestions
    : [activeLesson.comprehensionQuestion, ...activeLesson.takeaways.slice(0, 2)];
  const learnerMemory = learnerMemoryFor(activeConversation);
  const conceptTitle = (id: string) =>
    activeLesson.concepts.find((concept) => concept.id === id)?.title ?? id;

  async function submitQuestion(
    question: string,
    action: FollowUpAction = "question",
    comparisonConceptIds?: string[],
  ) {
    const cleanQuestion = question.trim();
    if (!cleanQuestion || submissionLockedRef.current || cleanQuestion.length > 600) return;
    submissionLockedRef.current = true;
    requestIdRef.current += 1;
    const requestId = requestIdRef.current;
    const base = conversationRef.current ?? activeConversation;
    const studentTurn = createTurn("student", cleanQuestion);
    const withQuestion: ClassroomConversation = {
      ...base,
      turns: [...base.turns, studentTurn].slice(-40),
      updatedAt: new Date().toISOString(),
    };

    setPlaybackTurn(null);
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    setLiveTranscript("");
    setTextQuestion("");
    setError("");
    setActivity("processing");
    commitConversation(withQuestion);
    await persistConversation(withQuestion);

    try {
      const result = await postAiJson(
        "/api/follow-up",
        {
          topic: base.topic,
          teacher: base.teacher,
          angerLevel: base.angerLevel,
          originalLessonContext: base.originalLessonContext,
          contextToken: base.contextToken,
          question: cleanQuestion,
          action,
          comparisonConceptIds,
          learnerMemory: learnerMemoryFor(withQuestion),
          conversationHistory: withQuestion.turns.slice(-12).map(({ role, text }) => ({
            role,
            text,
          })),
        },
        FollowUpResultSchema,
      ) as FollowUpResult;
      if (requestIdRef.current !== requestId) return;

      const teacherTurn: ClassroomConversationTurn = {
        ...createTurn("teacher", result.answer, result.relatedConceptIds),
        speechBubble: result.speechBubble,
        conceptSignals: result.conceptSignals ?? [],
        ...(result.graph ? { graph: result.graph } : {}),
        ...(result.diagram ? { diagram: result.diagram } : {}),
        ...(result.uncertaintyNote ? { uncertaintyNote: result.uncertaintyNote } : {}),
      };
      const latest = conversationRef.current ?? withQuestion;
      const completed: ClassroomConversation = {
        ...latest,
        turns: latest.turns.map((turn) => turn.id === studentTurn.id
          ? { ...turn, relatedConceptIds: result.relatedConceptIds }
          : turn).concat(teacherTurn).slice(-40),
        updatedAt: new Date().toISOString(),
      };
      commitConversation(completed);
      await persistConversation(completed);
    } catch (submissionError) {
      if (requestIdRef.current !== requestId) return;
      setError(
        submissionError instanceof AiRequestError
          ? submissionError.message
          : submissionError instanceof Error
            ? submissionError.message
            : "Couldn't send that question. Please try again.",
      );
    } finally {
      if (requestIdRef.current === requestId) {
        submissionLockedRef.current = false;
        setActivity("idle");
      }
    }
  }

  function handleTextSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitQuestion(textQuestion);
  }

  function askQuickAction(action: typeof quickActions[number]) {
    const conceptIds = action.action === "compare"
      ? activeLesson.concepts.slice(0, 2).map((concept) => concept.id)
      : undefined;
    void submitQuestion(action.question(activeConversation.topic, activeLesson.concepts), action.action, conceptIds);
  }

  function askSuggestedQuestion(question: string) {
    void submitQuestion(question);
  }

  function toggleSavedTurn(turnId: string) {
    const current = conversationRef.current;
    if (!current) return;
    const updated: ClassroomConversation = {
      ...current,
      turns: current.turns.map((turn) => turn.id === turnId
        ? { ...turn, savedForReview: !turn.savedForReview }
        : turn),
      updatedAt: new Date().toISOString(),
    };
    commitConversation(updated);
    void persistConversation(updated);
  }

  async function saveAnswerAsRevisionCard(turn: ClassroomConversationTurn) {
    const current = conversationRef.current;
    if (!current || turn.role !== "teacher") return;
    const turnIndex = current.turns.findIndex((item) => item.id === turn.id);
    const question = [...current.turns.slice(0, turnIndex)]
      .reverse()
      .find((item) => item.role === "student");
    if (!question) {
      setError("Ask a question before converting an answer to a revision card.");
      return;
    }

    setIsSavingCard(turn.id);
    setError("");
    try {
      const sourceKey = await sourceKeyFor(current.id, turn.id);
      await addRevisionCards(sourceKey, current.teacher, [{
        id: turn.id,
        front: question.text.slice(0, 240),
        back: turn.text.slice(0, 600),
        example: null,
        relatedTopic: current.topic,
        conceptId: turn.relatedConceptIds[0] ?? activeLesson.concepts[0]?.id ?? "teacher-answer",
        difficulty: "medium",
      }]);
      setSavedCardIds((ids) => ids.includes(turn.id) ? ids : [...ids, turn.id]);
    } catch (cardError) {
      setError(cardError instanceof Error
        ? cardError.message
        : "The answer could not be added to revision cards.");
    } finally {
      setIsSavingCard(null);
    }
  }

  async function clearCurrentConversation() {
    const current = conversationRef.current;
    if (!current) return;
    if (persistent) {
      try {
        await deleteClassroomConversation(current.id);
      } catch (deleteError) {
        setPersistenceError(
          deleteError instanceof Error
            ? deleteError.message
            : "This conversation could not be cleared.",
        );
        return;
      }
    }
    setSavedConversations((items) => items.filter((item) => item.id !== current.id));
    createNewConversation();
  }

  async function clearConversationHistory() {
    if (persistent) {
      try {
        await deleteAllClassroomConversations();
      } catch (deleteError) {
        setPersistenceError(
          deleteError instanceof Error
            ? deleteError.message
            : "Conversation history could not be deleted.",
        );
        return;
      }
    }
    setSavedConversations([]);
    createNewConversation();
  }

  function selectConversation(id: string) {
    const selected = savedConversations.find((item) => item.id === id);
    if (!selected) return;
    conversationRef.current = selected;
    setConversation(selected);
    setPlaybackTurn(null);
    setError("");
  }

  function stopListening() {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setLiveTranscript("");
    setActivity("idle");
  }

  async function startListening() {
    if (conversationState === "processing") return;
    if (conversationState === "listening") {
      stopListening();
      return;
    }
    setPlaybackTurn(null);

    if (!window.isSecureContext) {
      setError("Microphone voice input needs HTTPS or localhost. Use the text box below.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser cannot request microphone access. Use the text box below.");
      return;
    }

    const speechWindow = window as typeof window & {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const SpeechRecognitionApi =
      speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognitionApi) {
      setError("Voice recognition is not supported in this browser. Use the text box below.");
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
      if (
        typeof permissionError === "object" &&
        permissionError !== null &&
        "name" in permissionError &&
        (permissionError.name === "NotAllowedError" ||
          permissionError.name === "PermissionDeniedError")
      ) {
        setError("Microphone permission was denied. Allow it in your browser settings or type your question.");
      } else if (
        typeof permissionError === "object" &&
        permissionError !== null &&
        "name" in permissionError &&
        permissionError.name === "NotFoundError"
      ) {
        setError("No microphone was found. Connect or select one, or type your question.");
      } else {
        setError("The microphone could not start. Check browser permission and input settings.");
      }
      return;
    }

    setLiveTranscript("");
    const recognition = new SpeechRecognitionApi();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-US";
    recognitionRef.current = recognition;
    recognition.onstart = () => setActivity("listening");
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
      setActivity("idle");
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setError("Microphone permission was denied. Allow it or type your question.");
      } else if (event.error === "no-speech") {
        setError("No speech was detected. Try again.");
      } else {
        setError("Voice recognition stopped. You can retry or type your question.");
      }
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      if (!submissionLockedRef.current) setActivity("idle");
    };

    try {
      recognition.start();
    } catch {
      setActivity("idle");
      setError("The microphone could not start. Check browser permission.");
    }
  }

  function askWithCurrentTeacher() {
    const lastTeacherTurn = playbackTurn;
    if (lastTeacherTurn) {
      setPlaybackTurn(null);
    }
  }

  return (
    <section
      className="voice-conversation"
      style={{ "--teacher-accent": activeTeacher.color } as CSSProperties}
      aria-label={`Interactive classroom with ${activeTeacher.name}`}
    >
      <header className="classroom-chat-heading">
        <div>
          <p className="lesson-card-label"><Brain size={14} /> ASK YOUR TEACHER ANYTHING</p>
          <p className="classroom-chat-topic">{activeConversation.topic}</p>
        </div>
        <div className="classroom-chat-transport" role="group" aria-label="Conversation actions">
          <button
            type="button"
            onClick={createNewConversation}
            disabled={conversationState === "processing" || isLoadingHistory}
          >
            <Plus size={14} /> NEW
          </button>
          <button
            type="button"
            onClick={() => void clearCurrentConversation()}
            disabled={conversationState === "processing" || isLoadingHistory}
          >
            <Trash2 size={13} /> CLEAR
          </button>
          {persistent && (
            <button
              type="button"
              onClick={() => void clearConversationHistory()}
              disabled={conversationState === "processing" || isLoadingHistory}
            >
              CLEAR HISTORY
            </button>
          )}
        </div>
      </header>

      {persistent && (
        <div className="classroom-conversation-picker">
          <label htmlFor="saved-conversations">PREVIOUS CONVERSATIONS</label>
          <select
            id="saved-conversations"
            value={savedConversations.some((item) => item.id === activeConversation.id)
              ? activeConversation.id
              : ""}
            onChange={(event) => selectConversation(event.target.value)}
            disabled={
              isLoadingHistory ||
              conversationState === "processing" ||
              savedConversations.length === 0
            }
          >
            <option value="">
              {isLoadingHistory
                ? "Loading conversation history…"
                : savedConversations.length
                  ? "Select a conversation"
                  : "No saved conversations yet"}
            </option>
            {savedConversations.map((item) => (
              <option key={item.id} value={item.id}>
                {new Date(item.updatedAt).toLocaleString()} · {item.turns.find((turn) => turn.role === "student")?.text.slice(0, 55) || "New conversation"}
              </option>
            ))}
          </select>
        </div>
      )}

      {activeLesson.clarificationQuestion && (
        <div className="classroom-clarification" role="note">
          <strong>Quick clarification</strong>
          <p>{activeLesson.clarificationQuestion}</p>
          <span>The lesson uses a provisional interpretation. Tell the teacher what you meant.</span>
        </div>
      )}

      <div className="classroom-quick-actions" role="group" aria-label="Quick teacher actions">
        {quickActions.map((action) => (
          <button
            key={action.action}
            type="button"
            onClick={() => askQuickAction(action)}
            disabled={conversationState === "processing" || isLoadingHistory}
          >
            {action.label}
          </button>
        ))}
      </div>

      <div className="classroom-suggested-questions" aria-label="Suggested questions">
        <span>TRY ASKING</span>
        {suggestedQuestions.map((question) => (
          <button
            key={question}
            type="button"
            onClick={() => askSuggestedQuestion(question)}
            disabled={conversationState === "processing" || isLoadingHistory}
          >
            {question}
          </button>
        ))}
      </div>

      {(learnerMemory.repeatedQuestions.length > 0 ||
        learnerMemory.strugglingConceptIds.length > 0 ||
        learnerMemory.understoodConceptIds.length > 0) && (
        <aside className="classroom-learning-memory" aria-label="Learning memory">
          <span>LEARNING MEMORY</span>
          {learnerMemory.repeatedQuestions.length > 0 && (
            <p><strong>Asked again:</strong> {learnerMemory.repeatedQuestions.join("; ")}</p>
          )}
          {learnerMemory.strugglingConceptIds.length > 0 && (
            <p><strong>Needs another look:</strong> {learnerMemory.strugglingConceptIds.map(conceptTitle).join(", ")}</p>
          )}
          {learnerMemory.understoodConceptIds.length > 0 && (
            <p><strong>Understood:</strong> {learnerMemory.understoodConceptIds.map(conceptTitle).join(", ")}</p>
          )}
        </aside>
      )}

      <ol className="conversation-history" aria-label="Teacher conversation" aria-live="polite">
        {activeConversation.turns.length === 0 && (
          <li className="conversation-empty-state">
            <p>Ask a follow-up, try a quick action, or pick a suggested question. Your teacher will keep the lesson context.</p>
          </li>
        )}
        {activeConversation.turns.map((turn) => (
          <li
            key={turn.id}
            className={`conversation-turn conversation-turn-${turn.role}${turn.graph || turn.diagram ? " has-visual" : ""}`}
            style={{ "--teacher-accent": activeTeacher.color } as CSSProperties}
          >
            <span>{turn.role === "student" ? "YOU" : activeTeacher.name.toUpperCase()}</span>
            {turn.speechBubble && <strong className="conversation-speech-bubble">{turn.speechBubble}</strong>}
            <p>{turn.text}</p>
            {turn.uncertaintyNote && (
              <p className="conversation-uncertainty"><strong>NOTE:</strong> {turn.uncertaintyNote}</p>
            )}
            {turn.graph && (
              <SmartGraph
                graph={turn.graph}
                teacher={activeTeacher}
                angerLevel={activeConversation.angerLevel}
              />
            )}
            {turn.diagram && <ConceptDiagram diagram={turn.diagram} />}
            <div className="conversation-turn-actions">
              <button type="button" onClick={() => toggleSavedTurn(turn.id)}>
                {turn.savedForReview ? <BookmarkCheck size={13} /> : <Bookmark size={13} />}
                {turn.savedForReview ? "SAVED" : turn.role === "student" ? "SAVE QUESTION" : "SAVE ANSWER"}
              </button>
              {turn.role === "teacher" && (
                <>
                  <button type="button" onClick={() => setPlaybackTurn(turn)}>
                    <Volume2 size={13} /> PLAY ANSWER
                  </button>
                  <button
                    type="button"
                    onClick={() => void saveAnswerAsRevisionCard(turn)}
                    disabled={isSavingCard === turn.id || savedCardIds.includes(turn.id)}
                  >
                    {isSavingCard === turn.id
                      ? <><LoaderCircle className="loading-spinner" size={13} /> SAVING CARD</>
                      : savedCardIds.includes(turn.id)
                        ? <><BookmarkCheck size={13} /> CARD SAVED</>
                        : <><Brain size={13} /> MAKE REVISION CARD</>}
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ol>

      {playbackTurn && (
        <div className="conversation-playback">
          <TeacherVoiceControls
            key={`${playbackTurn.id}:${activeTeacher.id}:${activeConversation.angerLevel}`}
            text={[playbackTurn.speechBubble, playbackTurn.text].filter(Boolean).join("\n\n")}
            teacherId={activeTeacher.id}
            teacherColor={activeTeacher.color}
            angerLevel={activeConversation.angerLevel}
            label="teacher answer"
            onSpeakingChange={(speaking) => {
              if (speaking) setActivity("speaking");
              else if (activityRef.current === "speaking") setActivity("idle");
            }}
          />
          <button type="button" onClick={askWithCurrentTeacher} aria-label="Close teacher playback">
            STOP AUDIO
          </button>
        </div>
      )}

      {conversationState === "listening" && (
        <div className="live-transcription" role="status" aria-live="polite">
          <span>YOU&apos;RE SAYING</span>
          <p>{liveTranscript || "Listening…"}</p>
        </div>
      )}
      {conversationState === "processing" && (
        <p className="conversation-processing" role="status">
          <LoaderCircle className="loading-spinner" size={14} /> {activeTeacher.name} is thinking…
        </p>
      )}

      {error && <p className="selection-error" role="alert">{error}</p>}
      {persistenceError && (
        <div className="conversation-save-warning" role="alert">
          <p>{persistenceError}</p>
          {persistent && conversation && (
            <button type="button" onClick={() => void persistConversation(conversation)}>
              RETRY SAVE
            </button>
          )}
        </div>
      )}

      <div className="conversation-input-area">
        <button
          type="button"
          className={`microphone-button${conversationState === "listening" ? " is-listening" : ""}`}
          onClick={() => void startListening()}
        disabled={conversationState === "processing" || isLoadingHistory}
          aria-label={conversationState === "listening" ? "Stop recording" : "Ask with microphone"}
          title={conversationState === "listening" ? "Stop recording" : "Ask with microphone"}
        >
          {conversationState === "listening" ? <MicOff size={17} /> : <Mic size={17} />}
        </button>
        <form className="conversation-text-fallback" onSubmit={handleTextSubmit}>
          <label className="sr-only" htmlFor="conversation-question">Ask your teacher a question</label>
          <div>
            <input
              id="conversation-question"
              value={textQuestion}
              onChange={(event) => setTextQuestion(event.target.value)}
              maxLength={600}
              placeholder={`Ask ${activeTeacher.name} a follow-up…`}
              disabled={conversationState === "processing" || isLoadingHistory}
            />
            <button
              type="submit"
              disabled={conversationState === "processing" || isLoadingHistory || !textQuestion.trim()}
              aria-label="Send question"
            >
              <Send size={14} />
            </button>
          </div>
        </form>
      </div>
      <div className="classroom-chat-status" role="status" aria-live="polite">
        {conversationState === "listening" && "Recording · Speak now or tap the microphone to stop."}
        {conversationState === "processing" && "Your teacher is preparing a lesson-grounded answer."}
        {conversationState === "idle" && "Fish Audio playback is user-controlled; use text if microphone recognition is unavailable."}
        {conversationState === "speaking" && "Your teacher is speaking. Ask another question to interrupt."}
      </div>
    </section>
  );
}
