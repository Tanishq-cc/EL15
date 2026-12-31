"use client";

import {
  useEffect,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type FormEvent,
} from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  LoaderCircle,
  Sparkles,
  Zap,
} from "lucide-react";
import EvaluationResults from "../components/evaluation-results";
import AnimatedTeacher from "../components/animated-teacher";
import TeacherVoiceControls from "../components/teacher-voice-controls";
import { getEvaluationAnimationState } from "../lib/teacher-animation";
import {
  GradeResultSchema,
  ReteachResultSchema,
  type GradeResult,
  type ReteachResult,
} from "../lib/ai-schemas";
import { AiRequestError, postAiJson } from "../lib/client-ai";
import {
  getGeneratedLessonSnapshot,
  getLessonSelectionSnapshot,
  getServerLessonSelectionSnapshot,
  getTeachBackAnswerSnapshot,
  lessonStorageUnavailable,
  parseGeneratedLesson,
  parseLessonSelection,
  subscribeToLessonSelection,
  studyWeakConceptsStorageKey,
  teachBackAnswerStorageKey,
  type LessonSelection,
} from "../lib/lesson-selection";
import { teachers } from "../lib/teachers";
import { recordLearningAttempt } from "../lib/learning-storage";
import { demoModeStorageKey } from "../components/onboarding-demo";
import LearningStageNav from "../components/learning-stage-nav";

type TeachBackPageState =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "invalid" }
  | { status: "unavailable" }
  | { status: "ready"; selection: LessonSelection };

const maximumAnswerLength = 2000;
const maximumReteachLength = 1000;

const submitLabels = {
  professor: "SUBMIT TO THE PROFESSOR",
  parent: "SHOW YOUR PARENT",
  villain: "FACE THE VILLAIN",
  coach: "LET'S CHECK IT!",
} as const;

function getPageState(savedSelection: string | null): TeachBackPageState {
  if (savedSelection === null) return { status: "loading" };
  if (savedSelection === lessonStorageUnavailable) return { status: "unavailable" };
  if (!savedSelection) return { status: "missing" };

  const selection = parseLessonSelection(savedSelection);
  return selection ? { status: "ready", selection } : { status: "invalid" };
}

function countWords(text: string) {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

export default function TeachBackPage() {
  const savedSelection = useSyncExternalStore(
    subscribeToLessonSelection,
    getLessonSelectionSnapshot,
    getServerLessonSelectionSnapshot,
  );
  const savedAnswer = useSyncExternalStore(
    subscribeToLessonSelection,
    getTeachBackAnswerSnapshot,
    getServerLessonSelectionSnapshot,
  );
  const savedLesson = useSyncExternalStore(
    subscribeToLessonSelection,
    getGeneratedLessonSnapshot,
    getServerLessonSelectionSnapshot,
  );
  const reduceMotion = useReducedMotion();
  const [answerOverride, setAnswerOverride] = useState<string | null>(null);
  const [evaluation, setEvaluation] = useState<GradeResult | null>(null);
  const [isTeacherSpeaking, setIsTeacherSpeaking] = useState(false);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [error, setError] = useState("");
  const [reteachOpen, setReteachOpen] = useState(false);
  const [reteachAnswer, setReteachAnswer] = useState("");
  const [reteachContent, setReteachContent] = useState<ReteachResult | null>(null);
  const [reteachEvaluation, setReteachEvaluation] = useState<GradeResult | null>(null);
  const [isLoadingReteach, setIsLoadingReteach] = useState(false);
  const [isReteachEvaluating, setIsReteachEvaluating] = useState(false);
  const [reteachError, setReteachError] = useState("");
  const [xpNotification, setXpNotification] = useState<number | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const pageState = getPageState(savedSelection);
  const selection = pageState.status === "ready" ? pageState.selection : undefined;
  const storedLesson = savedLesson === lessonStorageUnavailable
    ? null
    : parseGeneratedLesson(savedLesson ?? "");
  const lessonBundleMatches = Boolean(
    selection &&
    storedLesson &&
    storedLesson.topic === selection.topic &&
    storedLesson.teacher === selection.teacherId &&
    storedLesson.angerLevel === selection.angerLevel,
  );
  const lessonBundle = lessonBundleMatches ? storedLesson : null;
  const teacher = selection
    ? teachers.find((item) => item.id === selection.teacherId)
    : undefined;
  const answer = answerOverride
    ?? (savedAnswer === lessonStorageUnavailable ? "" : savedAnswer ?? "");
  const wordCount = countWords(answer);
  const successfulRetry = Boolean(reteachEvaluation && reteachEvaluation.score >= 7);
  const evaluationAnimation = evaluation && teacher
    ? getEvaluationAnimationState(evaluation.score, teacher.id)
    : "idle";
  const teacherAnimation = isTeacherSpeaking
    ? "talking"
    : successfulRetry
      ? "happy"
      : evaluationAnimation;

  useEffect(() => {
    queueMicrotask(() => {
      try {
        setDemoMode(sessionStorage.getItem(demoModeStorageKey) === "true");
      } catch {
        setDemoMode(false);
      }
    });
    if (reteachContent) {
      document.getElementById("reteach-answer")?.focus();
    }
  }, [reteachContent]);

  function clearEvaluation() {
    setEvaluation(null);
    setIsTeacherSpeaking(false);
    setReteachOpen(false);
    setReteachAnswer("");
    setReteachContent(null);
    setReteachEvaluation(null);
    setIsLoadingReteach(false);
    setReteachError("");
  }

  function handleAnswerChange(value: string) {
    setAnswerOverride(value);
    clearEvaluation();
    setError("");

    try {
      sessionStorage.setItem(teachBackAnswerStorageKey, value);
    } catch {
      setError("Your draft could not be saved in this tab. Check session storage and try again.");
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selection || !teacher || !lessonBundle) return;
    if (!answer.trim()) {
      setError("Write a short explanation before submitting.");
      return;
    }

    setError("");
    setIsEvaluating(true);
    try {
      sessionStorage.setItem(teachBackAnswerStorageKey, answer.trim());
    } catch {
      setError("Your answer could not be saved. Please allow session storage and try again.");
      setIsEvaluating(false);
      return;
    }

    try {
      const result = await postAiJson(
        "/api/grade",
        {
          topic: selection.topic,
          teacher: selection.teacherId,
          angerLevel: selection.angerLevel,
          originalLessonContext: lessonBundle.lesson,
          contextToken: lessonBundle.contextToken,
          studentExplanation: answer.trim(),
        },
        GradeResultSchema,
      );
      setEvaluation(result);
      try {
        sessionStorage.setItem(studyWeakConceptsStorageKey, JSON.stringify({
          contextToken: lessonBundle.contextToken,
          conceptIds: result.targetedConcept ? [result.targetedConcept.id] : [],
        }));
      } catch {
        setError("Your answer was checked, but Challenge Mode could not be unlocked in this tab.");
      }
      const understoodIds = result.score >= 7
        ? lessonBundle.lesson.concepts.map((concept) => concept.id)
        : [];
      const misunderstoodIds = result.targetedConcept
        ? [result.targetedConcept.id]
        : [];
      const conceptTitles = Object.fromEntries(
        lessonBundle.lesson.concepts.map((concept) => [concept.id, concept.title]),
      );
      const completionKey = `lesson:${lessonBundle.contextToken}`;
      if (!demoMode) void recordLearningAttempt({
        topic: selection.topic,
        score: result.score,
        teacherId: selection.teacherId,
        attemptType: "lesson",
        conceptIds: [...understoodIds, ...misunderstoodIds],
        understoodConceptIds: understoodIds,
        misunderstoodConceptIds: misunderstoodIds,
        conceptTitles,
        completionKey,
      }).then((profile) => {
        const xpEarned = profile?.attempts.find(
          (attempt) => attempt.completionKey === completionKey,
        )?.xpEarned;
        if (xpEarned !== undefined) setXpNotification(xpEarned);
      }).catch(() => {
        setError("Your score was calculated, but your progress could not be saved.");
      });
    } catch (requestError) {
      setError(
        requestError instanceof AiRequestError
          ? requestError.message
          : "Couldn't reach the AI classroom. Check your connection and try again.",
      );
    } finally {
      setIsEvaluating(false);
    }
  }

  function handleRetry() {
    clearEvaluation();
    requestAnimationFrame(() => document.getElementById("teach-back-answer")?.focus());
  }

  function answerNextQuestion() {
    requestAnimationFrame(() => {
      const answerField = document.getElementById("teach-back-answer");
      answerField?.scrollIntoView({ behavior: "smooth", block: "center" });
      answerField?.focus({ preventScroll: true });
    });
  }

  async function openReteaching() {
    if (!selection || !lessonBundle || !evaluation?.targetedConcept) return;
    setReteachOpen(true);
    setReteachAnswer("");
    setReteachContent(null);
    setReteachEvaluation(null);
    setReteachError("");
    setIsLoadingReteach(true);

    try {
      const result = await postAiJson(
        "/api/reteach",
        {
          topic: selection.topic,
          teacher: selection.teacherId,
          angerLevel: selection.angerLevel,
          originalLessonContext: lessonBundle.lesson,
          contextToken: lessonBundle.contextToken,
          misunderstoodConceptId: evaluation.targetedConcept.id,
        },
        ReteachResultSchema,
      );
      setReteachContent(result);
    } catch (requestError) {
      setReteachError(
        requestError instanceof AiRequestError
          ? requestError.message
          : "Couldn't prepare the focused explanation. Please try again.",
      );
    } finally {
      setIsLoadingReteach(false);
    }
  }

  async function handleReteachSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selection || !teacher || !lessonBundle || !evaluation?.targetedConcept) return;
    if (!reteachAnswer.trim()) {
      setReteachError("Write a short explanation of this concept before submitting.");
      return;
    }

    setReteachError("");
    setIsReteachEvaluating(true);
    try {
      const result = await postAiJson(
        "/api/grade",
        {
          topic: selection.topic,
          teacher: selection.teacherId,
          angerLevel: selection.angerLevel,
          originalLessonContext: lessonBundle.lesson,
          contextToken: lessonBundle.contextToken,
          studentExplanation: reteachAnswer.trim(),
          focusConceptId: evaluation.targetedConcept.id,
        },
        GradeResultSchema,
      );
      setReteachEvaluation(result);
      if (evaluation?.targetedConcept) {
        const completionKey = `reteach:${lessonBundle.contextToken}:${evaluation.targetedConcept.id}`;
        if (!demoMode) void recordLearningAttempt({
          topic: selection.topic,
          score: result.score,
          teacherId: selection.teacherId,
          attemptType: "reteach",
          conceptIds: [evaluation.targetedConcept.id],
          understoodConceptIds: result.score >= 7 ? [evaluation.targetedConcept.id] : [],
          misunderstoodConceptIds: result.score < 7 ? [evaluation.targetedConcept.id] : [],
          conceptTitles: {
            [evaluation.targetedConcept.id]: evaluation.targetedConcept.title,
          },
          completionKey,
        }).then((profile) => {
          const xpEarned = profile?.attempts.find(
            (attempt) => attempt.completionKey === completionKey,
          )?.xpEarned;
          if (xpEarned !== undefined) setXpNotification(xpEarned);
        }).catch(() => {
          setReteachError("Your score was calculated, but this concept's progress could not be saved.");
        });
      }
    } catch (requestError) {
      setReteachError(
        requestError instanceof AiRequestError
          ? requestError.message
          : "Couldn't check this concept. Please try again.",
      );
    } finally {
      setIsReteachEvaluating(false);
    }
  }

  return (
    <main className="lesson-shell teach-back-shell">
      {demoMode && (
        <div className="demo-mode-banner demo-mode-banner-page" role="status">
          <span>DEMO MODE</span>
          <p>AI results are live, but this run does not create learning history or XP.</p>
        </div>
      )}
      {xpNotification !== null && xpNotification > 0 && (
        <motion.button
          type="button"
          className="xp-reward-toast"
          initial={reduceMotion ? false : { opacity: 0, y: -14, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: -10 }}
          onAnimationComplete={() => {
            window.setTimeout(() => setXpNotification(null), 4_000);
          }}
          onClick={() => setXpNotification(null)}
          aria-live="polite"
        >
          <Zap size={16} fill="currentColor" />
          <span>REAL XP EARNED</span>
          <strong>+{xpNotification} XP</strong>
        </motion.button>
      )}
      <header className="site-header lesson-header">
        <Link className="wordmark" href="/" aria-label="ELI5?! home">
          <span>ELI5</span><b>?!</b>
        </Link>
        <LearningStageNav current="teach-back" />
        <Link className="lesson-back-link" href="/lesson">
          <ArrowLeft size={15} /> BACK TO LESSON
        </Link>
      </header>

      <section className="teach-back-content">
        {pageState.status === "loading" && (
          <div className="lesson-message" role="status">Finding your teacher&apos;s red pen...</div>
        )}
        {(pageState.status === "missing" || pageState.status === "invalid" || pageState.status === "unavailable") && (
          <motion.div
            className="lesson-message lesson-error-card"
            initial={reduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <p className="section-kicker"><span>NO NOTES, NO TEACHER</span> / NOT YET</p>
            <h1>
              {pageState.status === "missing"
                ? "You need a lesson before you can teach it back."
                : pageState.status === "unavailable"
                  ? "We couldn't access this tab's saved lesson."
                  : "Those saved lesson details don't look right."}
            </h1>
            <p>Go choose your topic and teacher, then come back and explain it in your own words.</p>
            <Link className="continue-button" href="/#topic">
              BACK TO CLASS <ArrowRight size={18} />
            </Link>
          </motion.div>
        )}
        {pageState.status === "ready" && selection && !lessonBundle && (
          <motion.div
            className="lesson-message lesson-error-card"
            role="alert"
            initial={reduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <p className="section-kicker"><span>ONE MORE STEP</span> / LESSON NEEDED</p>
            <h1>Your generated lesson isn&apos;t available in this tab.</h1>
            <p>Return to the lesson room to generate it again, then come back to teach it in your own words.</p>
            <Link className="continue-button" href="/lesson">
              REBUILD THE LESSON <ArrowRight size={18} />
            </Link>
          </motion.div>
        )}
        {pageState.status === "ready" && teacher && selection && lessonBundle && (
          <motion.section
            className={`teach-back-card ${teacher.className}`}
            style={{ "--teacher-accent": teacher.color } as CSSProperties}
            initial={reduceMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <div className="teach-back-heading">
              <div>
                <p className="section-kicker"><span>YOUR TURN</span> / TEACH IT BACK</p>
                <h1>Now explain it in your own words.</h1>
              </div>
              <div className="teach-back-topic"><BookOpen size={15} /> {selection.topic}</div>
            </div>
            <div className="teach-back-main">
              <div className="teach-back-teacher">
                <div className="teach-back-portrait">
                  <AnimatedTeacher teacher={teacher} state={teacherAnimation} />
                  <span>READY FOR YOUR EXPLANATION</span>
                </div>
                <div className="teach-back-character">
                  <p className="preview-kicker">YOUR VERY DRAMATIC AUDIENCE</p>
                  <h2>{teacher.name}</h2>
                  <p>{teacher.personality}</p>
                  <span className="teach-back-level">
                    <Zap size={13} fill="currentColor" /> LEVEL 0{selection.angerLevel}
                  </span>
                  <blockquote className="teach-back-challenge">
                    &ldquo;{teacher.challengeDialogue[selection.angerLevel - 1]}&rdquo;
                  </blockquote>
                </div>
              </div>
              <form className="teach-back-form" onSubmit={handleSubmit}>
                <label htmlFor="teach-back-answer">Your explanation of “{selection.topic}”</label>
                <p>Explain the main idea like you&apos;re teaching a friend. The AI checks ideas, not writing style.</p>
                <textarea
                  id="teach-back-answer"
                  value={answer}
                  onChange={(event) => handleAnswerChange(event.target.value)}
                  rows={7}
                  maxLength={maximumAnswerLength}
                  aria-describedby="answer-guidance answer-word-count"
                  placeholder="Start with the main idea, then tell us how it works..."
                />
                <div className="answer-guidance-row">
                  <p id="answer-guidance">
                    Any length is fine. Keep it under {maximumAnswerLength} characters.
                  </p>
                  <p id="answer-word-count" aria-live="polite">
                    {wordCount} {wordCount === 1 ? "word" : "words"}
                  </p>
                </div>
                {error && <p className="selection-error teach-back-error" role="alert">{error}</p>}
                <div className="teach-back-submit-row">
                  <p className="teach-back-ai-note">GEMINI AI / CONCEPTUAL FEEDBACK</p>
                  <button
                    className="continue-button teach-back-submit"
                    type="submit"
                    disabled={isEvaluating}
                  >
                    {isEvaluating ? (
                      <><LoaderCircle className="loading-spinner" size={16} /> CHECKING YOUR ANSWER...</>
                    ) : (
                      <>{submitLabels[teacher.id]} <ArrowRight size={17} /></>
                    )}
                  </button>
                </div>
              </form>
            </div>

            {evaluation && (
              <div className="teach-back-results-stack">
                <EvaluationResults
                  evaluation={evaluation}
                  teacher={teacher}
                  angerLevel={selection.angerLevel}
                  onRetry={handleRetry}
                  onAnswerNextQuestion={answerNextQuestion}
                  onTeachMissing={openReteaching}
                  onSpeakingChange={setIsTeacherSpeaking}
                />
                <section className="challenge-callout" aria-labelledby="challenge-callout-title">
                  <div>
                    <p className="section-kicker"><span>NEXT UP</span> / QUICK CHECK</p>
                    <h2 id="challenge-callout-title">Ready for the Challenge?</h2>
                    <p>{teacher.name} has a few questions based on this lesson. Your score helps focus the revision cards.</p>
                  </div>
                  <Link className="continue-button" href="/challenge">
                    START CHALLENGE <ArrowRight size={16} />
                  </Link>
                </section>
                {reteachOpen && evaluation.targetedConcept && (
                  <motion.section
                    className="reteach-card"
                    aria-labelledby="reteach-title"
                    initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                  >
                    <p className="section-kicker"><span>ONE IDEA, NOT THE WHOLE LESSON</span> / RE-TEACH</p>
                    <h2 id="reteach-title">{evaluation.targetedConcept.title}</h2>
                    {isLoadingReteach && (
                      <p className="lesson-room-message" role="status">
                        <LoaderCircle className="loading-spinner" size={16} /> Building a focused explanation...
                      </p>
                    )}
                    {reteachError && !reteachContent && (
                      <div className="reteach-request-error" role="alert">
                        <p>{reteachError}</p>
                        <button className="reteach-button" onClick={openReteaching} type="button">
                          TRY AGAIN <ArrowRight size={15} />
                        </button>
                      </div>
                    )}
                    {reteachContent && (
                      <>
                        <div className="reteach-teacher-row">
                          <div className="reteach-teacher-art">
                            <AnimatedTeacher
                              teacher={teacher}
                              state={isTeacherSpeaking
                                ? "talking"
                                : reteachEvaluation && reteachEvaluation.score >= 7
                                  ? "happy"
                                  : teacherAnimation}
                            />
                          </div>
                          <p>{teacher.name} is walking you through just this idea.</p>
                        </div>
                        <p className="reteach-explanation">{reteachContent.explanation}</p>
                        <div className="reteach-analogy">
                          <span><Sparkles size={14} /> A DIFFERENT EVERYDAY ANALOGY</span>
                          <h3>{reteachContent.analogy.title}</h3>
                          <p>{reteachContent.analogy.detail}</p>
                        </div>
                        <p className="reteach-example">
                          <strong>TRY IT IN REAL LIFE</strong> {reteachContent.practicalExample}
                        </p>
                        <p className="reteach-question">{reteachContent.followUpQuestion}</p>
                        <TeacherVoiceControls
                          text={[
                            reteachContent.explanation,
                            `A different everyday analogy: ${reteachContent.analogy.title}. ${reteachContent.analogy.detail}`,
                            `Practical example: ${reteachContent.practicalExample}`,
                            `Your turn: ${reteachContent.followUpQuestion}`,
                          ].join("\n\n")}
                          teacherId={teacher.id}
                          teacherColor={teacher.color}
                          angerLevel={selection.angerLevel}
                          label="focused re-teach"
                          onSpeakingChange={setIsTeacherSpeaking}
                        />
                        <form className="reteach-form" onSubmit={handleReteachSubmit}>
                          <label htmlFor="reteach-answer">
                            Now explain just “{evaluation.targetedConcept.title}” in your own words.
                          </label>
                          <textarea
                            id="reteach-answer"
                            value={reteachAnswer}
                            onChange={(event) => {
                              setReteachAnswer(event.target.value);
                              setReteachEvaluation(null);
                              setReteachError("");
                            }}
                            rows={4}
                            maxLength={maximumReteachLength}
                            placeholder="Focus on this one idea..."
                          />
                          <div className="teach-back-submit-row">
                            {reteachError && <p className="selection-error" role="alert">{reteachError}</p>}
                            <button
                              className="reteach-button"
                              type="submit"
                              disabled={isReteachEvaluating}
                            >
                              {isReteachEvaluating ? (
                                <><LoaderCircle className="loading-spinner" size={15} /> CHECKING...</>
                              ) : (
                                <>CHECK THIS CONCEPT <ArrowRight size={16} /></>
                              )}
                            </button>
                          </div>
                        </form>
                      </>
                    )}
                    {reteachEvaluation && (
                      <motion.div
                        className="reteach-evaluation"
                        role="status"
                        initial={reduceMotion ? false : { opacity: 0, y: 7 }}
                        animate={{ opacity: 1, y: 0 }}
                      >
                        <Check size={16} />
                        <p>
                          <strong>{reteachEvaluation.verdict}</strong>{" "}
                          {reteachEvaluation.correctPoints[0]
                            ?? reteachEvaluation.missingPoints[0]
                            ?? reteachEvaluation.incorrectPoints[0]
                            ?? "Your explanation covered this focused concept."}
                        </p>
                        <TeacherVoiceControls
                          text={[
                            `Focused retry score: ${reteachEvaluation.score} out of 10. ${reteachEvaluation.verdict}.`,
                            `What you got right: ${reteachEvaluation.correctPoints.join(". ") || "No key point matched yet."}`,
                            `What to add: ${reteachEvaluation.missingPoints.join(". ") || "No important point was missed."}`,
                            `Possible mix-ups: ${reteachEvaluation.incorrectPoints.join(". ") || "No incorrect assumptions were detected."}`,
                            reteachEvaluation.teacherReaction,
                            reteachEvaluation.nextQuestion,
                          ].join("\n\n")}
                          teacherId={teacher.id}
                          teacherColor={teacher.color}
                          angerLevel={selection.angerLevel}
                          label="focused retry feedback"
                          onSpeakingChange={setIsTeacherSpeaking}
                        />
                      </motion.div>
                    )}
                    <p className="reteach-disclaimer">
                      AI feedback can be imperfect. Use it as a guide, not a final grade.
                    </p>
                  </motion.section>
                )}
              </div>
            )}

            <div className="teach-back-footer">
              <Link className="lesson-restart-link" href="/lesson">
                <ArrowLeft size={14} /> RETURN TO LESSON
              </Link>
              {evaluation && (
                <button className="retry-button" onClick={handleRetry} type="button">
                  TRY AGAIN <ArrowRight size={15} />
                </button>
              )}
            </div>
          </motion.section>
        )}
      </section>
    </main>
  );
}
