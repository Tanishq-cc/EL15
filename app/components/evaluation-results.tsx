"use client";

import type { CSSProperties } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, BookOpen, Check, CircleAlert, RotateCcw, Sparkles } from "lucide-react";
import type { GradeResult } from "../lib/ai-schemas";
import type { AngerLevel } from "../lib/lesson-selection";
import type { Teacher } from "../lib/teachers";
import TeacherVoiceControls from "./teacher-voice-controls";

type EvaluationResultsProps = {
  evaluation: GradeResult;
  teacher: Teacher;
  angerLevel: AngerLevel;
  onRetry: () => void;
  onAnswerNextQuestion: () => void;
  onTeachMissing: () => void;
  onSpeakingChange: (speaking: boolean) => void;
};

function FeedbackList({
  title,
  items,
  kind,
  emptyMessage,
}: {
  title: string;
  items: string[];
  kind: "correct" | "missing" | "incorrect";
  emptyMessage: string;
}) {
  return (
    <section className={`feedback-list feedback-list-${kind}`} aria-label={title}>
      <h3>
        {kind === "correct" ? <Check size={15} /> : <CircleAlert size={15} />}
        {title}
      </h3>
      {items.length ? (
        <ul>
          {items.map((item) => <li key={item}>{item}</li>)}
        </ul>
      ) : (
        <p className="feedback-empty">{emptyMessage}</p>
      )}
    </section>
  );
}

export default function EvaluationResults({
  evaluation,
  teacher,
  angerLevel,
  onRetry,
  onAnswerNextQuestion,
  onTeachMissing,
  onSpeakingChange,
}: EvaluationResultsProps) {
  const reduceMotion = useReducedMotion();
  const narration = [
    `Score: ${evaluation.score} out of 10. ${evaluation.verdict}.`,
    evaluation.correctPoints.length
      ? `What you got right: ${evaluation.correctPoints.join(". ")}.`
      : "What you got right: no key points matched yet.",
    evaluation.missingPoints.length
      ? `What to add: ${evaluation.missingPoints.join(". ")}.`
      : "No important points were missed.",
    evaluation.incorrectPoints.length
      ? `Possible mix-ups: ${evaluation.incorrectPoints.join(". ")}.`
      : "No incorrect assumptions were detected.",
    `Teacher reaction: ${evaluation.teacherReaction}`,
    `Next question: ${evaluation.nextQuestion}`,
  ].join("\n\n");

  return (
    <motion.section
      className="evaluation-results"
      style={{ "--teacher-accent": teacher.color } as CSSProperties}
      role="region"
      aria-live="polite"
      aria-labelledby="evaluation-heading"
      initial={reduceMotion ? false : { opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
    >
      <div className="evaluation-header">
        <div>
          <p className="section-kicker"><span>AI CONCEPT REVIEW</span> / GEMINI</p>
          <h2 id="evaluation-heading">Here&apos;s the report.</h2>
        </div>
        <div className="evaluation-score">
          <span>SCORE</span>
          <div>
            <motion.strong
              key={evaluation.score}
              initial={reduceMotion ? false : { opacity: 0, scale: 0.65, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 220, damping: 15 }}
            >
              {evaluation.score}
            </motion.strong>
            <span>/ 10</span>
          </div>
        </div>
      </div>
      <div
        className="evaluation-progress"
        role="progressbar"
        aria-label="AI understanding score"
        aria-valuemin={0}
        aria-valuemax={10}
        aria-valuenow={evaluation.score}
      >
        <motion.span
          initial={reduceMotion ? false : { width: 0 }}
          animate={{ width: `${evaluation.score * 10}%` }}
          transition={{ duration: reduceMotion ? 0 : 0.7, ease: "easeOut" }}
        />
      </div>
      <p className="evaluation-verdict">{evaluation.verdict}</p>

      <div className="evaluation-feedback-grid">
        <FeedbackList
          title="WHAT LANDED"
          items={evaluation.correctPoints}
          kind="correct"
          emptyMessage="No key points matched yet. Start with one core idea."
        />
        <FeedbackList
          title="WHAT TO ADD"
          items={evaluation.missingPoints}
          kind="missing"
          emptyMessage="No missing key points were flagged."
        />
        <FeedbackList
          title="POSSIBLE MIX-UPS"
          items={evaluation.incorrectPoints}
          kind="incorrect"
          emptyMessage="No common mix-ups were detected."
        />
      </div>

      <div className="teacher-evaluation-reaction" aria-live="polite">
        <span><Sparkles size={15} /> {teacher.name.toUpperCase()} REACTS</span>
        <p>&ldquo;{evaluation.teacherReaction}&rdquo;</p>
      </div>
      <TeacherVoiceControls
        text={narration}
        teacherId={teacher.id}
        teacherColor={teacher.color}
        angerLevel={angerLevel}
        label="AI feedback"
        onSpeakingChange={onSpeakingChange}
      />
      <div className="target-question">
        <span><BookOpen size={15} /> NEXT QUESTION</span>
        <p>{evaluation.nextQuestion}</p>
        <button type="button" onClick={onAnswerNextQuestion}>
          ANSWER THIS QUESTION <ArrowRight size={14} />
        </button>
      </div>
      <p className="evaluation-disclaimer">
        AI feedback can be imperfect. Treat it as a learning aid and verify important facts.
      </p>

      <div className="evaluation-actions">
        {evaluation.targetedConcept && (
          <button className="reteach-button" onClick={onTeachMissing} type="button">
            TEACH ME WHAT I MISSED <ArrowRight size={17} />
          </button>
        )}
        <button className="retry-button" onClick={onRetry} type="button">
          <RotateCcw size={15} /> EDIT &amp; RETRY
        </button>
      </div>
    </motion.section>
  );
}
