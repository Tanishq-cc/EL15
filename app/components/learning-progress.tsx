"use client";

import { Check, Circle } from "lucide-react";
import type { LessonConcept } from "../lib/ai-schemas";

type LearningProgressProps = {
  concepts: LessonConcept[];
  completedConcepts: string[];
  onToggle: (conceptId: string) => void;
};

export default function LearningProgress({
  concepts,
  completedConcepts,
  onToggle,
}: LearningProgressProps) {
  const progress = Math.round((completedConcepts.length / concepts.length) * 100);

  return (
    <aside className="lesson-progress" aria-label="Learning concepts and progress">
      <div className="progress-heading">
        <div>
          <p className="section-kicker"><span>THE SHORT LIST</span></p>
          <h2>Key concepts</h2>
        </div>
        <span className="progress-count">{completedConcepts.length}/{concepts.length}</span>
      </div>
      <div
        className="progress-meter"
        role="progressbar"
        aria-label="Concepts reviewed"
        aria-valuemin={0}
        aria-valuemax={concepts.length}
        aria-valuenow={completedConcepts.length}
      >
        <span style={{ width: `${progress}%` }} />
      </div>
      <p className="progress-caption">{progress}% reviewed. No pressure. (A little pressure.)</p>
      <ul className="concept-list">
        {concepts.map((concept, index) => {
          const complete = completedConcepts.includes(concept.id);
          return (
            <li key={concept.id} id={`concept-${concept.id}`}>
              <button
                className={`concept-card${complete ? " is-complete" : ""}`}
                type="button"
                aria-pressed={complete}
                onClick={() => onToggle(concept.id)}
              >
                <span className="concept-index">{complete ? <Check size={14} /> : <Circle size={13} />}</span>
                <span className="concept-copy">
                  <span>{`0${index + 1} / ${concept.title}`}</span>
                  <small>{concept.detail}</small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="concept-hint">Tap a concept when it clicks.</p>
    </aside>
  );
}
