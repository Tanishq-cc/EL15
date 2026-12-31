"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  LoaderCircle,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import LearningStageNav from "../components/learning-stage-nav";
import {
  getRevisionCards,
  reviewRevisionCard,
} from "../lib/learning-storage";
import { lessonSelectionStorageKey } from "../lib/lesson-selection";
import { teachers, type TeacherId } from "../lib/teachers";
import type { RevisionCardProgress } from "../lib/learning-types";

const allTopics = "All topics";

function isDue(card: RevisionCardProgress, now: number) {
  return card.status !== "mastered" || new Date(card.dueAt).getTime() <= now;
}

function teacherRevisionNudge(teacherId: TeacherId, known: boolean) {
  if (known) {
    switch (teacherId) {
      case "professor": return "Good recall. The concept is earning a longer break.";
      case "parent": return "You remembered it. I knew the careful review would help.";
      case "villain": return "A brilliant return to the scene. The idea is yours.";
      default: return "Fantastic recall! This card can wait a little longer.";
    }
  }
  switch (teacherId) {
    case "professor": return "A tricky one is useful evidence. We'll bring it back soon.";
    case "parent": return "No worries. Finding the tough card tells us what to practice.";
    case "villain": return "The plot thickens. This idea returns for another round soon.";
    default: return "That's what practice is for! This card will come back shortly.";
  }
}

export default function RevisionPage() {
  const router = useRouter();
  const [cards, setCards] = useState<RevisionCardProgress[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [topicFilter, setTopicFilter] = useState(allTopics);
  const [currentCardId, setCurrentCardId] = useState("");
  const [flipped, setFlipped] = useState(false);
  const [saving, setSaving] = useState(false);
  const [guidance, setGuidance] = useState("");
  const [now, setNow] = useState(0);

  useEffect(() => {
    let active = true;
    void getRevisionCards()
      .then((savedCards) => {
        if (!active) return;
        setNow(Date.now());
        setCards(savedCards);
        setCurrentCardId(savedCards[0]?.id ?? "");
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error
            ? loadError.message
            : "Revision cards could not be loaded.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const topics = useMemo(
    () => [...new Set(cards.map((card) => card.relatedTopic))].sort((a, b) => a.localeCompare(b)),
    [cards],
  );
  const topicCards = useMemo(
    () => cards.filter((card) => topicFilter === allTopics || card.relatedTopic === topicFilter),
    [cards, topicFilter],
  );
  const currentCard = topicCards.find((card) => card.id === currentCardId) ?? topicCards[0];
  const masteredCount = cards.filter((card) => card.status === "mastered").length;
  const revisionCount = cards.filter((card) => isDue(card, now)).length;
  const attentionTopics = [...new Set(cards
    .filter((card) => isDue(card, now))
    .map((card) => card.relatedTopic))];
  const currentIndex = currentCard ? topicCards.findIndex((card) => card.id === currentCard.id) : -1;

  function moveCard(direction: -1 | 1) {
    if (!topicCards.length || currentIndex < 0) return;
    const nextIndex = (currentIndex + direction + topicCards.length) % topicCards.length;
    setCurrentCardId(topicCards[nextIndex]?.id ?? "");
    setFlipped(false);
    setGuidance("");
  }

  async function rateCard(rating: "known" | "again") {
    if (!currentCard || saving) return;
    setSaving(true);
    setError("");
    setGuidance("");
    const nextIndex = topicCards.length > 1
      ? (currentIndex + 1) % topicCards.length
      : currentIndex;
    const nextCardId = topicCards[nextIndex]?.id ?? currentCard.id;
    try {
      const updatedCards = await reviewRevisionCard(currentCard.id, rating);
      setCards(updatedCards);
      setCurrentCardId(nextCardId);
      setFlipped(false);
      const teacher = teachers.find((item) => item.id === currentCard.teacherId);
      setGuidance(teacherRevisionNudge(currentCard.teacherId, rating === "known"));
      setNow(Date.now());
      if (!teacher) {
        setError("This card's teacher could not be found; revision progress was still saved.");
      }
    } catch (saveError) {
      setError(saveError instanceof Error
        ? saveError.message
        : "Revision progress could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  function openTopicLesson(topic: string) {
    const card = cards.find((item) => item.relatedTopic === topic);
    try {
      sessionStorage.setItem(lessonSelectionStorageKey, JSON.stringify({
        topic,
        teacherId: card?.teacherId ?? "professor",
        angerLevel: 2,
      }));
      router.push("/lesson");
    } catch {
      setError("This topic could not be opened because session storage is unavailable.");
    }
  }

  function handleTopicChange(topic: string) {
    setTopicFilter(topic);
    const first = cards.find((card) => topic === allTopics || card.relatedTopic === topic);
    setCurrentCardId(first?.id ?? "");
    setFlipped(false);
    setGuidance("");
  }

  return (
    <main className="lesson-shell study-shell">
      <header className="site-header lesson-header">
        <Link className="wordmark" href="/" aria-label="ELI5?! home">
          <span>ELI5</span><b>?!</b>
        </Link>
        <LearningStageNav current="revision" />
        <Link className="lesson-back-link" href="/dashboard">
          <ArrowLeft size={15} /> LEARNING FILE
        </Link>
      </header>

      <section className="study-content" aria-labelledby="revision-title">
        <div className="study-heading">
          <p className="section-kicker"><span>ISSUE NO. 04</span> / SMART REVISION</p>
          <h1 id="revision-title">REVISION <span>CARDS</span></h1>
          <p>Tricky cards come back sooner. Concepts you know get a longer breather.</p>
        </div>

        {loading && (
          <div className="study-state" role="status">
            <LoaderCircle className="loading-spinner" size={18} /> Loading saved revision progress...
          </div>
        )}
        {error && <p className="selection-error study-save-error" role="alert">{error}</p>}
        {!loading && (
          <>
            {!error && <section className="revision-dashboard" aria-label="Revision dashboard">
              <article><BookOpen size={16} /><span>TOTAL CARDS</span><strong>{cards.length}</strong></article>
              <article><Check size={16} /><span>CARDS MASTERED</span><strong>{masteredCount}</strong></article>
              <article><RotateCcw size={16} /><span>NEED REVISION</span><strong>{revisionCount}</strong></article>
            </section>}

            {cards.length === 0 && !error && (
              <div className="study-state study-empty-state">
                <Sparkles size={24} />
                <h2>No saved revision cards yet.</h2>
                <p>Complete a teach-back and its Challenge Mode to generate cards from real lesson concepts.</p>
                <Link className="continue-button" href="/lesson">
                  GO TO LESSON <ArrowRight size={16} />
                </Link>
              </div>
            )}

            {cards.length > 0 && !error && (
              <>
                <div className="revision-filter-row">
                  <label htmlFor="revision-topic-filter">REVISE BY TOPIC</label>
                  <select
                    id="revision-topic-filter"
                    value={topicFilter}
                    onChange={(event) => handleTopicChange(event.target.value)}
                  >
                    <option>{allTopics}</option>
                    {topics.map((topic) => <option key={topic}>{topic}</option>)}
                  </select>
                </div>

                <div className="revision-main-grid">
                  <section className="revision-card-column" aria-label="Flashcard practice">
                    {currentCard ? (
                      <>
                        <div className="revision-counter" aria-live="polite">
                          CARD {currentIndex + 1} / {topicCards.length}
                          <span className={`difficulty-badge difficulty-${currentCard.difficulty}`}>
                            {currentCard.difficulty}
                          </span>
                        </div>
                        <button
                          type="button"
                          className={`revision-flashcard${flipped ? " is-flipped" : ""}`}
                          aria-pressed={flipped}
                          aria-label={flipped ? "Card answer. Activate to show the question." : "Card question. Activate to reveal the answer."}
                          onClick={() => setFlipped((current) => !current)}
                        >
                          <span className="revision-card-side-label">{flipped ? "ANSWER" : "QUESTION / CONCEPT"}</span>
                          <strong>{flipped ? currentCard.back : currentCard.front}</strong>
                          {flipped && currentCard.example && (
                            <span className="revision-card-example"><b>EXAMPLE</b>{currentCard.example}</span>
                          )}
                          <small>{currentCard.relatedTopic} · {flipped ? "Tap to flip back" : "Tap or press Enter to flip"}</small>
                        </button>
                        <div className="revision-card-nav">
                          <button type="button" onClick={() => moveCard(-1)} disabled={topicCards.length < 2}>
                            <ArrowLeft size={15} /> PREVIOUS
                          </button>
                          <button type="button" onClick={() => moveCard(1)} disabled={topicCards.length < 2}>
                            NEXT <ArrowRight size={15} />
                          </button>
                        </div>
                        <p className="revision-teacher-nudge" aria-live="polite">
                          {guidance || `Reviewing with ${teachers.find((item) => item.id === currentCard.teacherId)?.name ?? "your teacher"}.`}
                        </p>
                        <div className="revision-rating-actions">
                          <button
                            type="button"
                            className="revision-again-button"
                            onClick={() => void rateCard("again")}
                            disabled={!flipped || saving}
                          >
                            {saving ? <LoaderCircle className="loading-spinner" size={15} /> : <RotateCcw size={15} />}
                            NEED TO REVISE
                          </button>
                          <button
                            type="button"
                            className="revision-known-button"
                            onClick={() => void rateCard("known")}
                            disabled={!flipped || saving}
                          >
                            <Check size={15} /> I KNEW THIS
                          </button>
                        </div>
                        {!flipped && <p className="revision-flip-hint">Flip the card to reveal the answer before rating your recall.</p>}
                      </>
                    ) : (
                      <p className="study-state">No cards are available for this topic.</p>
                    )}
                  </section>

                  <aside className="revision-attention-panel">
                    <p className="section-kicker"><span>TOPICS NEEDING ATTENTION</span></p>
                    {attentionTopics.length ? (
                      <ul>
                        {attentionTopics.map((topic) => {
                          const topicDue = cards.filter((card) =>
                            card.relatedTopic === topic && isDue(card, now),
                          ).length;
                          return (
                            <li key={topic}>
                              <button type="button" onClick={() => handleTopicChange(topic)}>
                                <span><strong>{topic}</strong><small>{topicDue} card{topicDue === 1 ? "" : "s"} to revisit</small></span>
                                <ArrowRight size={14} />
                              </button>
                              <button
                                type="button"
                                className="revision-open-topic"
                                onClick={() => openTopicLesson(topic)}
                              >
                                OPEN LESSON
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="revision-no-attention">Nothing is due right now. Nice work keeping up.</p>
                    )}
                    <p className="revision-schedule-note">
                      Marking “Need to revise” brings a card back in about 10 minutes. “I knew this” spaces it out from 1 to 30 days.
                    </p>
                  </aside>
                </div>
              </>
            )}
          </>
        )}

        <div className="study-footer-links">
          <Link href="/challenge"><ArrowLeft size={14} /> CHALLENGE</Link>
          <Link href="/lesson">LESSON <ArrowRight size={14} /></Link>
        </div>
      </section>
    </main>
  );
}
