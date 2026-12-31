"use client";

import {
  useEffect,
  useMemo,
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
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import LearningStageNav from "../components/learning-stage-nav";
import TeacherVoiceControls from "../components/teacher-voice-controls";
import {
  StudySetSchema,
  type StudySet,
} from "../lib/ai-schemas";
import {
  isChallengeAnswerCorrect,
  summarizeChallenge,
  type ChallengeAnswerResult,
} from "../lib/challenge-utils";
import {
  getGeneratedLessonSnapshot,
  getLessonSelectionSnapshot,
  getServerLessonSelectionSnapshot,
  lessonStorageUnavailable,
  parseGeneratedLesson,
  parseLessonSelection,
  studyWeakConceptsStorageKey,
  subscribeToLessonSelection,
} from "../lib/lesson-selection";
import { addRevisionCards, prioritizeRevisionCards } from "../lib/learning-storage";
import { demoModeStorageKey } from "../components/onboarding-demo";
import { generateStudySet } from "../lib/study-set-client";
import { teachers } from "../lib/teachers";

type QuestionResult = ChallengeAnswerResult & {
  answer: string;
};

function teacherFeedback(teacherId: string, correct: boolean) {
  if (correct) {
    switch (teacherId) {
      case "professor": return "Precisely. The evidence is right there.";
      case "parent": return "That's it. I knew you could work that out.";
      case "villain": return "Aha! The plot twist is yours.";
      default: return "Yes! That connection is spot on!";
    }
  }
  switch (teacherId) {
    case "professor": return "Not quite. No panic; let's inspect the key idea.";
    case "parent": return "Not this time, but you're safe to try again and learn it.";
    case "villain": return "A clever twist, but here's the clue that changes the scene.";
    default: return "Not yet, but that's exactly what practice is for!";
  }
}

function studyCacheKey(contextToken: string, variation: number, weakConceptIds: string[]) {
  return `eli5-study-set:${contextToken}:${variation}:${[...weakConceptIds].sort().join(",")}`;
}

export default function ChallengePage() {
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
  const selection = useMemo(
    () => savedSelection && savedSelection !== lessonStorageUnavailable
      ? parseLessonSelection(savedSelection)
      : null,
    [savedSelection],
  );
  const storedLesson = useMemo(
    () => savedLesson && savedLesson !== lessonStorageUnavailable
      ? parseGeneratedLesson(savedLesson)
      : null,
    [savedLesson],
  );
  const lessonBundle = storedLesson &&
      selection &&
      storedLesson.topic === selection.topic &&
      storedLesson.teacher === selection.teacherId &&
      storedLesson.angerLevel === selection.angerLevel
    ? storedLesson
    : null;
  const teacher = selection
    ? teachers.find((item) => item.id === selection.teacherId)
    : undefined;
  const contextToken = lessonBundle?.contextToken ?? "";
  const [access, setAccess] = useState<"loading" | "ready" | "locked">("loading");
  const [weakConceptIds, setWeakConceptIds] = useState<string[]>([]);
  const [demoMode, setDemoMode] = useState(false);
  const [studySet, setStudySet] = useState<StudySet | null>(null);
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [variation, setVariation] = useState(0);
  const [previousQuestionPrompts, setPreviousQuestionPrompts] = useState<string[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [results, setResults] = useState<QuestionResult[]>([]);
  const [questionAnswered, setQuestionAnswered] = useState(false);
  const [isComplete, setIsComplete] = useState(false);

  useEffect(() => {
    if (!contextToken || !lessonBundle) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const saved = sessionStorage.getItem(studyWeakConceptsStorageKey);
        if (!saved) {
          setAccess("locked");
          return;
        }
        const parsed: unknown = JSON.parse(saved);
        if (
          typeof parsed !== "object" ||
          parsed === null ||
          !("contextToken" in parsed) ||
          parsed.contextToken !== contextToken ||
          !("conceptIds" in parsed) ||
          !Array.isArray(parsed.conceptIds)
        ) {
          setAccess("locked");
          return;
        }
        const knownIds = new Set(lessonBundle.lesson.concepts.map((concept) => concept.id));
        setWeakConceptIds(parsed.conceptIds.filter(
          (id): id is string => typeof id === "string" && knownIds.has(id),
        ));
        setAccess("ready");
      } catch {
        setAccess("locked");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [contextToken, lessonBundle]);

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
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (
      access !== "ready" ||
      !selection ||
      !lessonBundle ||
      !teacher ||
      !contextToken
    ) return;

    let cancelled = false;
    const cacheKey = studyCacheKey(contextToken, variation, weakConceptIds);
    queueMicrotask(() => {
      if (cancelled) return;
      setGenerating(true);
      setGenerationError("");
      setSaveError("");
      setStudySet(null);

      void (async () => {
        try {
          let generated: StudySet | null = null;
          try {
            const cachedValue = sessionStorage.getItem(cacheKey);
            if (cachedValue) {
              const parsed = StudySetSchema.safeParse(JSON.parse(cachedValue));
              if (parsed.success) generated = parsed.data;
            }
          } catch {
            setSaveError("This tab could not cache the challenge. It can still be completed, but refreshing may generate it again.");
          }

          generated ??= await generateStudySet({
            topic: selection.topic,
            teacher: selection.teacherId,
            angerLevel: selection.angerLevel,
            originalLessonContext: lessonBundle.lesson,
            contextToken,
            weakConceptIds,
            previousQuestionPrompts,
            variation,
          });
          if (cancelled) return;
          setStudySet(generated);
          try {
            sessionStorage.setItem(cacheKey, JSON.stringify(generated));
          } catch {
            setSaveError("This tab could not cache the challenge. It can still be completed, but refreshing may generate it again.");
          }

          try {
            if (variation === 0 && !demoMode) {
              await addRevisionCards(contextToken, selection.teacherId, generated.cards);
            }
          } catch (error) {
            if (!cancelled) {
              setSaveError(error instanceof Error
                ? error.message
                : "Revision cards were generated but could not be saved.");
            }
          }
        } catch (error) {
          if (!cancelled) {
            setGenerationError(error instanceof Error
                ? error.message
                : "The AI classroom could not prepare this challenge.");
          }
        } finally {
          if (!cancelled) setGenerating(false);
        }
      })();
    });

    return () => {
      cancelled = true;
    };
  }, [
    access,
    contextToken,
    demoMode,
    lessonBundle,
    selection,
    teacher,
    variation,
    weakConceptIds,
    previousQuestionPrompts,
  ]);

  const question = studySet?.questions[questionIndex];
  const currentResult = results.at(-1);
  const summary = summarizeChallenge(results);
  const score = summary.score;
  const weakConcepts = lessonBundle?.lesson.concepts.filter((concept) =>
    results.some((result) => !result.correct && result.question.conceptId === concept.id),
  ) ?? [];

  function submitAnswer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!question || !answer.trim() || questionAnswered) return;
    const result = {
      question,
      answer: answer.trim(),
      correct: isChallengeAnswerCorrect(question, answer),
    };
    setResults((current) => [...current, result]);
    setQuestionAnswered(true);
  }

  function advanceQuestion() {
    if (!studySet || !currentResult) return;
    if (questionIndex + 1 < studySet.questions.length) {
      setQuestionIndex((current) => current + 1);
      setQuestionAnswered(false);
      setAnswer("");
      return;
    }

    setIsComplete(true);
    const missedConceptIds = summary.weakConceptIds;
    const updatedWeakConcepts = [...new Set([...weakConceptIds, ...missedConceptIds])].slice(0, 3);
    setWeakConceptIds(updatedWeakConcepts);
    try {
      sessionStorage.setItem(studyWeakConceptsStorageKey, JSON.stringify({
        contextToken,
        conceptIds: updatedWeakConcepts,
      }));
    } catch {
      setSaveError("Your challenge score is ready, but the revision focus could not be saved in this tab.");
    }
    if (missedConceptIds.length && !demoMode && selection) {
      void prioritizeRevisionCards(selection.topic, missedConceptIds).catch((error: unknown) => {
        setSaveError(error instanceof Error
          ? error.message
          : "Cards for missed concepts could not be moved to the front of revision.");
      });
    }
  }

  function retryChallenge() {
    if (variation >= 20) {
      setGenerationError("This lesson has reached the retry limit. Return to the lesson and generate a fresh explanation to start again.");
      return;
    }
    setPreviousQuestionPrompts(studySet?.questions.map((item) => item.prompt) ?? []);
    setVariation((current) => current + 1);
    setQuestionIndex(0);
    setAnswer("");
    setResults([]);
    setQuestionAnswered(false);
    setIsComplete(false);
  }

  const pageLoading = savedSelection === null;
  const pageMissing = !pageLoading && (!selection || !lessonBundle || !teacher);

  return (
    <main className="lesson-shell study-shell">
      <header className="site-header lesson-header">
        <Link className="wordmark" href="/" aria-label="ELI5?! home">
          <span>ELI5</span><b>?!</b>
        </Link>
        <LearningStageNav current="challenge" />
        <Link className="lesson-back-link" href="/teach-back">
          <ArrowLeft size={15} /> BACK TO TEACH-BACK
        </Link>
      </header>

      <section className="study-content" aria-labelledby="challenge-title">
        <div className="study-heading">
          <p className="section-kicker"><span>ISSUE NO. 03</span> / THE QUICK CHECK</p>
          <h1 id="challenge-title">CHALLENGE <span>MODE</span></h1>
          {selection && (
            <p className="study-topic-pill"><BookOpen size={14} /> {selection.topic}</p>
          )}
          {demoMode && <p className="study-demo-note">DEMO MODE · Challenge scores and cards are not saved.</p>}
        </div>

        {pageLoading && (
          <div className="study-state" role="status">Finding your lesson...</div>
        )}
        {pageMissing && (
          <div className="study-state study-empty-state">
            <h2>This challenge needs a completed lesson.</h2>
            <p>Finish your teach-back first, and {teacher?.name ?? "your teacher"} will prepare questions from that lesson.</p>
            <Link className="continue-button" href={lessonBundle ? "/teach-back" : "/lesson"}>
              RETURN TO LESSON <ArrowRight size={16} />
            </Link>
          </div>
        )}
        {!pageMissing && access === "loading" && (
          <div className="study-state" role="status">Checking your completed lesson...</div>
        )}
        {!pageMissing && access === "locked" && (
          <div className="study-state study-empty-state">
            <h2>Complete your teach-back to unlock this challenge.</h2>
            <p>This keeps every question tied to an actual lesson and your teacher&apos;s feedback.</p>
            <Link className="continue-button" href="/teach-back">
              GO TO TEACH-BACK <ArrowRight size={16} />
            </Link>
          </div>
        )}
        {generating && (
          <div className="study-state" role="status">
            <LoaderCircle className="loading-spinner" size={18} />
            {teacher?.name} is building questions and revision cards from this lesson...
          </div>
        )}
        {generationError && (
          <div className="study-state study-error-state" role="alert">
            <h2>The challenge could not be prepared.</h2>
            <p>{generationError}</p>
            <button type="button" className="continue-button" onClick={retryChallenge}>
              TRY AGAIN <RotateCcw size={15} />
            </button>
          </div>
        )}
        {saveError && <p className="selection-error study-save-error" role="alert">{saveError}</p>}

        {selection && teacher && lessonBundle && question && !isComplete && !generating && !generationError && (
          <motion.section
            className="challenge-question-card"
            style={{ "--teacher-accent": teacher.color } as CSSProperties}
            aria-labelledby="challenge-question"
            initial={reduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <div className="challenge-progress-heading">
              <span>QUESTION {questionIndex + 1} / {studySet?.questions.length}</span>
              <span className={`difficulty-badge difficulty-${question.difficulty}`}>{question.difficulty}</span>
              <span>{question.type.replace("-", " ")}</span>
            </div>
            <div
              className="challenge-progress-track"
              role="progressbar"
              aria-label="Challenge questions completed"
              aria-valuemin={0}
              aria-valuemax={studySet?.questions.length ?? 1}
              aria-valuenow={results.length}
            >
              <span style={{ width: `${((questionIndex + (questionAnswered ? 1 : 0)) / (studySet?.questions.length ?? 1)) * 100}%` }} />
            </div>
            <h2 id="challenge-question">{question.prompt}</h2>
            {!questionAnswered ? (
              <form className="challenge-answer-form" onSubmit={submitAnswer}>
                {question.type === "multiple-choice" && (
                  <div className="challenge-choice-list" role="group" aria-label="Answer choices">
                    {(question.choices ?? []).map((choice) => (
                      <button
                        key={choice}
                        type="button"
                        aria-pressed={answer === choice}
                        className={answer === choice ? "is-selected" : ""}
                        onClick={() => setAnswer(choice)}
                      >
                        <span>{String.fromCharCode(65 + (question.choices ?? []).indexOf(choice))}</span>
                        {choice}
                      </button>
                    ))}
                  </div>
                )}
                {question.type === "true-false" && (
                  <div className="challenge-choice-list challenge-binary-choice" role="group" aria-label="True or false">
                    {["True", "False"].map((choice) => (
                      <button
                        key={choice}
                        type="button"
                        aria-pressed={answer === choice}
                        className={answer === choice ? "is-selected" : ""}
                        onClick={() => setAnswer(choice)}
                      >
                        {choice}
                      </button>
                    ))}
                  </div>
                )}
                {question.type === "short-answer" && (
                  <label className="challenge-short-answer">
                    <span>Your short answer</span>
                    <textarea
                      value={answer}
                      onChange={(event) => setAnswer(event.target.value)}
                      maxLength={500}
                      rows={3}
                      autoComplete="off"
                    />
                  </label>
                )}
                <button className="continue-button" type="submit" disabled={!answer.trim()}>
                  CHECK ANSWER <ArrowRight size={16} />
                </button>
              </form>
            ) : currentResult && (
              <div className={`challenge-feedback ${currentResult.correct ? "is-correct" : "is-incorrect"}`} role="status">
                <div className="challenge-feedback-heading">
                  {currentResult.correct ? <Check size={17} /> : <X size={17} />}
                  <strong>{currentResult.correct ? "CORRECT" : "NOT QUITE"}</strong>
                </div>
                <p className="challenge-teacher-voice">{teacherFeedback(teacher.id, currentResult.correct)}</p>
                <p><strong>Correct answer:</strong> {question.answer}</p>
                <p>{question.explanation}</p>
                <p className="challenge-concept-tested">
                  <Sparkles size={14} /> Tested concept: {lessonBundle.lesson.concepts.find((concept) => concept.id === question.conceptId)?.title ?? question.conceptId}
                </p>
                <TeacherVoiceControls
                  text={`${teacherFeedback(teacher.id, currentResult.correct)} The correct answer is ${question.answer}. ${question.explanation}`}
                  teacherId={teacher.id}
                  teacherColor={teacher.color}
                  angerLevel={selection.angerLevel}
                  label="challenge feedback"
                />
                <button className="continue-button" type="button" onClick={advanceQuestion}>
                  {questionIndex + 1 === studySet?.questions.length ? "SEE YOUR SCORE" : "NEXT QUESTION"}
                  <ArrowRight size={16} />
                </button>
              </div>
            )}
          </motion.section>
        )}

        {selection && teacher && lessonBundle && isComplete && studySet && (
          <motion.section
            className="challenge-results-card"
            aria-labelledby="challenge-results-title"
            initial={reduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <p className="section-kicker"><span>CHALLENGE COMPLETE</span> / {teacher.name.toUpperCase()}</p>
            <h2 id="challenge-results-title">
              {score} <small>/ {results.length}</small>
            </h2>
            <p className="challenge-performance">
              {score === results.length
                ? "A clean sweep. The core ideas are sticking."
                : score >= Math.ceil(results.length / 2)
                  ? "Good progress. A little review will make the tricky parts stick."
                  : "This is useful practice. The review cards will bring the missed ideas back sooner."}
            </p>
            {weakConcepts.length > 0 ? (
              <div className="challenge-weak-concepts">
                <h3>Concepts to revisit</h3>
                {weakConcepts.map((concept) => (
                  <Link key={concept.id} href={`/lesson#concept-${encodeURIComponent(concept.id)}`}>
                    <span><strong>{concept.title}</strong><small>{concept.detail}</small></span>
                    <ArrowRight size={15} />
                  </Link>
                ))}
              </div>
            ) : (
              <p className="challenge-mastered-note">No weak concepts showed up in this round. Keep reviewing to keep them fresh.</p>
            )}
            <div className="challenge-result-actions">
              <button type="button" className="retry-button" onClick={retryChallenge}>
                <RotateCcw size={15} /> NEW QUESTIONS
              </button>
              <Link className="continue-button" href="/revision">
                REVIEW CARDS <ArrowRight size={15} />
              </Link>
            </div>
          </motion.section>
        )}

        <div className="study-footer-links">
          <Link href="/lesson"><ArrowLeft size={14} /> LESSON</Link>
          <Link href="/revision">REVISION CARDS <ArrowRight size={14} /></Link>
        </div>
      </section>
    </main>
  );
}
