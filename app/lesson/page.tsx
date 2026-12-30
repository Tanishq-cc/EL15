"use client";

import {
  useEffect,
  useState,
  useSyncExternalStore,
  useRef,
  type CSSProperties,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Lightbulb,
  LoaderCircle,
  RotateCcw,
  Sparkles,
  Zap,
  MessageCircle,
} from "lucide-react";
import LearningProgress from "../components/learning-progress";
import AnimatedTeacher from "../components/animated-teacher";
import LessonAudioControls from "../components/lesson-audio-controls";
import TeacherVoiceControls from "../components/teacher-voice-controls";
import VoiceConversation from "../components/voice-conversation";
import {
  ExplainResponseSchema,
  FollowUpResultSchema,
  type FollowUpResult,
  type ExplainResponse,
} from "../lib/ai-schemas";
import { AiRequestError, postAiJson } from "../lib/client-ai";
import {
  generatedLessonStorageKey,
  getGeneratedLessonSnapshot,
  getLessonSelectionSnapshot,
  getServerLessonSelectionSnapshot,
  lessonStorageUnavailable,
  parseGeneratedLesson,
  parseLessonSelection,
  subscribeToLessonSelection,
  type LessonSelection,
} from "../lib/lesson-selection";
import { teachers } from "../lib/teachers";
import { getLearningProfile } from "../lib/learning-storage";
import { demoModeStorageKey } from "../components/onboarding-demo";

type LessonPageState =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "invalid" }
  | { status: "unavailable" }
  | { status: "ready"; selection: LessonSelection };

const angerLabels = {
  1: "CALM",
  2: "HEATED",
  3: "FERAL",
} as const;

function getPageState(savedSelection: string | null): LessonPageState {
  if (savedSelection === null) return { status: "loading" };
  if (savedSelection === lessonStorageUnavailable) return { status: "unavailable" };
  if (!savedSelection) return { status: "missing" };

  const selection = parseLessonSelection(savedSelection);
  return selection ? { status: "ready", selection } : { status: "invalid" };
}

export default function LessonPage() {
  const router = useRouter();
  const savedSelection = useSyncExternalStore(
    subscribeToLessonSelection,
    getLessonSelectionSnapshot,
    getServerLessonSelectionSnapshot,
  );
  const savedLesson = useSyncExternalStore(
    subscribeToLessonSelection,
    getGeneratedLessonSnapshot,
    getServerLessonSelectionSnapshot,
  );
  const reduceMotion = useReducedMotion();
  const [isTeacherSpeaking, setIsTeacherSpeaking] = useState(false);
  const [variation, setVariation] = useState(0);
  const [completedConcepts, setCompletedConcepts] = useState<string[]>([]);
  const [lessonOverride, setLessonOverride] = useState<ExplainResponse | null>(null);
  const [lessonOverrideVariation, setLessonOverrideVariation] = useState<number | null>(null);
  const [generationError, setGenerationError] = useState<{ key: string; message: string } | null>(null);
  const [followUpQuestion, setFollowUpQuestion] = useState("");
  const [followUpResult, setFollowUpResult] = useState<FollowUpResult | null>(null);
  const [followUpError, setFollowUpError] = useState("");
  const [isAskingFollowUp, setIsAskingFollowUp] = useState(false);
  const learningProfileRef = useRef<Awaited<ReturnType<typeof getLearningProfile>>>(null);
  const [demoMode, setDemoMode] = useState(false);
  const pageState = getPageState(savedSelection);
  const selection = pageState.status === "ready" ? pageState.selection : undefined;
  const cachedLesson = savedLesson === lessonStorageUnavailable
    ? null
    : parseGeneratedLesson(savedLesson ?? "");
  const cachedLessonMatches = Boolean(
    selection &&
    cachedLesson &&
    cachedLesson.topic === selection.topic &&
    cachedLesson.teacher === selection.teacherId &&
    cachedLesson.angerLevel === selection.angerLevel,
  );
  const lessonBundle = lessonOverride ?? (cachedLessonMatches ? cachedLesson : null);
  const teacher = selection
    ? teachers.find((item) => item.id === selection.teacherId)
    : undefined;
  const lesson = lessonBundle?.lesson;
  const lessonProgress = lesson
    ? Math.round(
        ((completedConcepts.length + (followUpResult ? 1 : 0)) /
          (lesson.concepts.length + 1)) *
          100,
      )
    : 0;
  const topic = selection?.topic;
  const teacherId = selection?.teacherId;
  const angerLevel = selection?.angerLevel;
  const lessonOverrideMatches = Boolean(
    selection &&
    lessonOverride &&
    lessonOverride.topic === selection.topic &&
    lessonOverride.teacher === selection.teacherId &&
    lessonOverride.angerLevel === selection.angerLevel,
  );
  const generationKey = selection
    ? JSON.stringify([selection.topic, selection.teacherId, selection.angerLevel, variation])
    : "";
  const currentGenerationError = generationError?.key === generationKey
    ? generationError.message
    : "";
  const hasLessonForCurrentVariation = variation === 0
    ? cachedLessonMatches || (lessonOverrideMatches && lessonOverrideVariation === 0)
    : lessonOverrideMatches && lessonOverrideVariation === variation;
  const isGenerating = pageState.status === "ready" &&
    Boolean(selection) &&
    !currentGenerationError &&
    !hasLessonForCurrentVariation;

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        setDemoMode(sessionStorage.getItem(demoModeStorageKey) === "true");
      } catch {
        setDemoMode(false);
      }
    });
    void getLearningProfile()
      .then((profile) => {
        if (active) {
          learningProfileRef.current = profile;
        }
      })
      .catch(() => {
        if (active) learningProfileRef.current = null;
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!topic || !teacherId || !angerLevel) return;
    if (variation === 0 && cachedLessonMatches) return;

    let cancelled = false;

    void (async () => {
      try {
        const generated = await postAiJson(
          "/api/explain",
          {
            topic,
            teacher: teacherId,
            angerLevel,
            variation,
            learningProfile: learningProfileRef.current
              ? {
                  averageScore: learningProfileRef.current.averageScore,
                  strongestTopics: learningProfileRef.current.strongestTopics.map((item) => item.topic),
                  improvementTopics: learningProfileRef.current.improvementTopics.map((item) => item.topic),
                  repeatedMisunderstandings: learningProfileRef.current.concepts
                    .filter((concept) => concept.misunderstoodCount >= 2)
                    .map((concept) => concept.title),
                }
              : undefined,
          },
          ExplainResponseSchema,
        );
        if (cancelled) return;
        try {
          sessionStorage.setItem(generatedLessonStorageKey, JSON.stringify(generated));
        } catch {
          throw new AiRequestError(
            "The lesson couldn't be saved in this tab. Check session storage and try again.",
          );
        }
        setLessonOverride(generated);
        setLessonOverrideVariation(variation);
        setCompletedConcepts([]);
      } catch (error) {
        if (!cancelled) {
          setGenerationError(
            {
              key: JSON.stringify([topic, teacherId, angerLevel, variation]),
              message: error instanceof AiRequestError
                ? error.message
                : "Couldn't reach the AI classroom. Check your connection and try again.",
            },
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [angerLevel, cachedLessonMatches, topic, teacherId, variation]);

  function toggleConcept(conceptId: string) {
    setCompletedConcepts((current) =>
      current.includes(conceptId)
        ? current.filter((item) => item !== conceptId)
        : [...current, conceptId],
    );
  }

  async function handleFollowUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = followUpQuestion.trim();
    if (!question || !selection || !lesson) return;

    setIsAskingFollowUp(true);
    setFollowUpError("");
    try {
      const result = await postAiJson(
        "/api/follow-up",
        {
          topic: selection.topic,
          teacher: selection.teacherId,
          angerLevel: selection.angerLevel,
          originalLessonContext: lesson,
          contextToken: lessonBundle?.contextToken,
          question,
        },
        FollowUpResultSchema,
      );
      setFollowUpResult(result);
      setFollowUpQuestion("");
    } catch (error) {
      setFollowUpError(
        error instanceof AiRequestError
          ? error.message
          : "Couldn't reach the teacher. Try your follow-up again.",
      );
    } finally {
      setIsAskingFollowUp(false);
    }
  }

  function explainAgain() {
    setGenerationError(null);
    setFollowUpResult(null);
    setFollowUpError("");
    setFollowUpQuestion("");
    setVariation((current) => current + 1);
  }

  function handleContinueToTeachBack() {
    if (selection) router.push("/teach-back");
  }

  return (
    <main className="lesson-shell">
      <header className="site-header lesson-header">
        <Link className="wordmark" href="/" aria-label="ELI5?! home">
          <span>ELI5</span><b>?!</b>
        </Link>
        <Link className="lesson-back-link" href="/#teachers">
          <ArrowLeft size={15} /> CHANGE TEACHER
        </Link>
      </header>

      <section className="lesson-room" aria-label="Interactive lesson room">
        {pageState.status === "loading" && (
          <div className="lesson-message lesson-room-message" role="status">
            <Sparkles size={18} /> Getting the classroom ready...
          </div>
        )}
        {pageState.status === "ready" && !lesson && !currentGenerationError && (
          <div className="lesson-message lesson-room-message" role="status" aria-live="polite">
            <LoaderCircle className="loading-spinner" size={18} /> Building your AI lesson...
          </div>
        )}
        {pageState.status === "ready" && !lesson && currentGenerationError && (
          <motion.div
            className="lesson-message lesson-error-card"
            role="alert"
            initial={reduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <p className="section-kicker"><span>THE CLASSROOM IS PAUSED</span> / AI UNAVAILABLE</p>
            <h1>We couldn&apos;t prepare this lesson.</h1>
            <p>{currentGenerationError}</p>
            <button className="continue-button" type="button" onClick={explainAgain} disabled={isGenerating}>
              {isGenerating
                ? <><LoaderCircle className="loading-spinner" size={16} /> TRYING AGAIN...</>
                : <>RETRY LESSON <ArrowRight size={18} /></>}
            </button>
          </motion.div>
        )}
        {(pageState.status === "missing" || pageState.status === "invalid" || pageState.status === "unavailable") && (
          <motion.div
            className="lesson-message lesson-error-card"
            initial={reduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <p className="section-kicker"><span>HOLD THAT THOUGHT</span> / NO LESSON YET</p>
            <h1>
              {pageState.status === "missing"
                ? "You haven't picked a lesson."
                : pageState.status === "unavailable"
                  ? "We couldn't access this tab's saved lesson."
                  : "Those lesson details don't look right."}
            </h1>
            <p>Head back to the classroom, pick your topic and teacher, then try again.</p>
            <Link className="continue-button" href="/#topic">
              BACK TO CLASS <ArrowRight size={18} />
            </Link>
          </motion.div>
        )}
        {pageState.status === "ready" && teacher && lesson && selection && (
          <>
            {demoMode && (
              <div className="demo-mode-banner" role="status">
                <span>DEMO MODE</span>
                <p>Guided sample lesson only. This run will not create real learning history or achievements.</p>
              </div>
            )}
            <div className="lesson-room-toolbar">
              <div>
                <p className="section-kicker"><span>ISSUE NO. 02</span> / THE EXPLANATION ROOM</p>
                <h1>LESSON <span>IN SESSION</span></h1>
              </div>
              <div className="lesson-toolbar-status">
                <span className="lesson-topic-pill"><BookOpen size={14} /> {selection.topic}</span>
                <div className="classroom-progress" aria-label={`Lesson progress ${lessonProgress}%`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={lessonProgress}>
                  <span style={{ width: `${lessonProgress}%` }} />
                </div>
                <b>{lessonProgress}% CLASSROOM PROGRESS</b>
              </div>
            </div>

            <div className="lesson-room-grid">
              <aside
                className="lesson-profile"
                style={{ "--teacher-accent": teacher.color } as CSSProperties}
                aria-label="Your teacher"
              >
                <div className="profile-portrait">
                  <AnimatedTeacher
                    teacher={teacher}
                    state={isTeacherSpeaking
                      ? "talking"
                      : isAskingFollowUp
                        ? "thinking"
                        : followUpResult
                          ? "happy"
                          : "idle"}
                  />
                  <span>YOUR TEACHER</span>
                  <span className="profile-burst" aria-hidden="true">!</span>
                </div>
                <div className="profile-copy">
                  <p className="profile-kicker">PROFESSOR OF THE OBVIOUS</p>
                  <h2>{teacher.name}</h2>
                  <p className="profile-personality">{teacher.personality}</p>
                </div>
                <div className="profile-anger">
                  <div className="profile-anger-heading">
                    <span>ANGER LEVEL</span>
                    <b>0{selection.angerLevel} / {angerLabels[selection.angerLevel]}</b>
                  </div>
                  <div className="profile-anger-track" aria-label={`Anger level ${selection.angerLevel} of 3`}>
                    <span style={{ width: `${selection.angerLevel * 33.333}%` }} />
                  </div>
                </div>
                <div className={`teacher-speech teacher-speech-level-${selection.angerLevel}`} aria-live="polite">
                  <span className="speech-label"><Zap size={12} fill="currentColor" /> {followUpResult ? "FOLLOW-UP ANSWER" : variation === 0 ? "TEACHER SAYS" : "NEW ANGLE"}</span>
                  <motion.p
                    key={`${teacher.id}-${variation}-${selection.angerLevel}-${followUpResult?.speechBubble ?? ""}`}
                    initial={reduceMotion ? false : { opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    &ldquo;{followUpResult?.speechBubble ?? lesson.teacherDialogue}&rdquo;
                  </motion.p>
                </div>
              </aside>

              <section className="lesson-main" aria-labelledby="lesson-topic-heading">
                {currentGenerationError && (
                  <p className="selection-error" role="alert">{currentGenerationError}</p>
                )}
                <div className="lesson-main-heading">
                  <p className="section-kicker"><span>THE BIG IDEA</span> / KEEP UP</p>
                  <h2 id="lesson-topic-heading">{selection.topic}</h2>
                  <p className="lesson-main-deck">The short version. You can handle this.</p>
                  <LessonAudioControls
                    key={`${selection.topic}-${teacher.id}-${selection.angerLevel}-${variation}`}
                    topic={selection.topic}
                    explanation={lesson.explanation}
                    teacherDialogue={lesson.teacherDialogue}
                    analogy={lesson.analogy}
                    practicalExample={lesson.practicalExample}
                    takeaways={lesson.takeaways}
                    teacherId={teacher.id}
                    teacherColor={teacher.color}
                    angerLevel={selection.angerLevel}
                    onSpeakingChange={setIsTeacherSpeaking}
                  />
                  <form className="classroom-follow-up" onSubmit={handleFollowUp}>
                    <label htmlFor="follow-up-question">
                      <MessageCircle size={15} /> ASK YOUR TEACHER
                    </label>
                    <div className="follow-up-input-row">
                      <input
                        id="follow-up-question"
                        value={followUpQuestion}
                        onChange={(event) => setFollowUpQuestion(event.target.value)}
                        maxLength={600}
                        placeholder={`What else do you want ${teacher.name} to explain?`}
                        disabled={isAskingFollowUp}
                      />
                      <button type="submit" disabled={isAskingFollowUp || !followUpQuestion.trim()}>
                        {isAskingFollowUp
                          ? <><LoaderCircle className="loading-spinner" size={14} /> THINKING...</>
                          : <>ASK <ArrowRight size={14} /></>}
                      </button>
                    </div>
                    {followUpError && <p className="selection-error" role="alert">{followUpError}</p>}
                  </form>
                  {followUpResult && (
                    <motion.article
                      className="follow-up-response"
                      initial={reduceMotion ? false : { opacity: 0, y: 10, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.28 }}
                      aria-live="polite"
                    >
                      <div className="follow-up-bubble" style={{ "--teacher-accent": teacher.color } as CSSProperties}>
                        <span>{teacher.name.toUpperCase()} ANSWERS</span>
                        <p>&ldquo;{followUpResult.speechBubble}&rdquo;</p>
                      </div>
                      <p className="follow-up-answer">{followUpResult.answer}</p>
                      {followUpResult.relatedConceptIds.length > 0 && (
                        <div className="follow-up-concepts">
                          {followUpResult.relatedConceptIds.map((conceptId) => {
                            const concept = lesson.concepts.find((item) => item.id === conceptId);
                            return concept ? (
                              <button
                                type="button"
                                key={conceptId}
                                onClick={() => toggleConcept(conceptId)}
                              >
                                {completedConcepts.includes(conceptId) ? <Check size={12} /> : <Sparkles size={12} />}
                                {concept.title}
                              </button>
                            ) : null;
                          })}
                        </div>
                      )}
                      <TeacherVoiceControls
                        key={`${teacher.id}-follow-up-${followUpResult.speechBubble}`}
                        text={[followUpResult.speechBubble, followUpResult.answer].join("\n\n")}
                        teacherId={teacher.id}
                        teacherColor={teacher.color}
                        angerLevel={selection.angerLevel}
                        label="follow-up answer"
                        onSpeakingChange={setIsTeacherSpeaking}
                      />
                    </motion.article>
                  )}
                  {lessonBundle && (
                    <VoiceConversation
                      key={`${teacher.id}-${lessonBundle.contextToken}`}
                      teacher={teacher}
                      angerLevel={selection.angerLevel}
                      topic={selection.topic}
                      lesson={lesson}
                      contextToken={lessonBundle.contextToken}
                      onSpeakingChange={setIsTeacherSpeaking}
                    />
                  )}
                </div>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    className="lesson-content-stack"
                    key={variation}
                    initial={reduceMotion ? false : { opacity: 0, y: 9 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduceMotion ? undefined : { opacity: 0, y: -7 }}
                    transition={{ duration: 0.23 }}
                    aria-live="polite"
                  >
                    <article className="explanation-card">
                      <div className="lesson-card-label"><span>01</span> EXPLANATION</div>
                      <p>{lesson.explanation}</p>
                    </article>
                    <div className="lesson-example-grid">
                      <article className="lesson-example-card analogy-card">
                        <div className="lesson-card-label"><Lightbulb size={14} /> EVERYDAY ANALOGY</div>
                        <h3>{lesson.analogy.label}</h3>
                        <p>{lesson.analogy.detail}</p>
                      </article>
                      <article className="lesson-example-card practical-card">
                        <div className="lesson-card-label"><Zap size={14} /> PUT IT TO WORK</div>
                        <h3>Try this in real life</h3>
                        <p>{lesson.practicalExample}</p>
                      </article>
                    </div>
                    <article className="lesson-takeaways">
                      <div className="lesson-card-label"><Check size={14} /> THREE THINGS TO REMEMBER</div>
                      <ol>
                        {lesson.takeaways.map((takeaway, index) => (
                          <li key={takeaway}><span>0{index + 1}</span>{takeaway}</li>
                        ))}
                      </ol>
                    </article>
                  </motion.div>
                </AnimatePresence>
              </section>

              <LearningProgress
                concepts={lesson.concepts}
                completedConcepts={completedConcepts}
                onToggle={toggleConcept}
              />

              <nav className="lesson-controls" aria-label="Lesson controls">
                <div className="controls-context">
                  <span className="controls-dot" />
                  <span>One idea at a time. You&apos;ve got this.</span>
                </div>
                <div className="lesson-control-buttons">
                  <button
                    className="explain-again-button"
                    onClick={explainAgain}
                    type="button"
                    disabled={isGenerating}
                  >
                    {isGenerating
                      ? <><LoaderCircle className="loading-spinner" size={16} /> GENERATING...</>
                      : <><RotateCcw size={16} /> EXPLAIN IT AGAIN</>}
                  </button>
                  <button className="understand-button" onClick={handleContinueToTeachBack} type="button">
                    I THINK I UNDERSTAND <ArrowRight size={17} />
                  </button>
                </div>
              </nav>
            </div>
            <Link className="lesson-change-teacher" href="/#teachers">
              <ArrowLeft size={14} /> CHANGE TEACHER
            </Link>
          </>
        )}
      </section>
    </main>
  );
}
