"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Flame,
  RotateCcw,
  Trash2,
  Trophy,
  Zap,
} from "lucide-react";
import type { LearningProfile } from "../lib/learning-types";
import {
  deleteLearningProfile,
  getLearningProfile,
} from "../lib/learning-storage";
import { lessonSelectionStorageKey } from "../lib/lesson-selection";

export default function LearningDashboardPage() {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const [profile, setProfile] = useState<LearningProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    void getLearningProfile()
      .then((result) => {
        if (active) setProfile(result);
      })
      .catch((loadError) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Learning history could not be loaded.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function clearHistory() {
    if (!window.confirm("Delete all saved lessons and learning progress?")) return;
    setDeleting(true);
    setError("");
    try {
      await deleteLearningProfile();
      setProfile(null);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Learning history could not be deleted.");
    } finally {
      setDeleting(false);
    }
  }

  function reviewTopic(topic: string) {
    const latest = profile?.attempts.find((attempt) => attempt.topic === topic);
    try {
      sessionStorage.setItem(lessonSelectionStorageKey, JSON.stringify({
        topic,
        teacherId: latest?.teacherId ?? "professor",
        angerLevel: 2,
      }));
    } catch {
      setError("This topic could not be saved in the tab. Please try again.");
      return;
    }
    router.push("/lesson");
  }

  const overallProgress = profile?.topics.length
    ? Math.round(profile.topics.reduce((sum, topic) => sum + topic.averageScore, 0) /
        (profile.topics.length * 10) * 100)
    : 0;

  return (
    <main className="dashboard-shell">
      <header className="site-header lesson-header">
        <Link className="wordmark" href="/" aria-label="ELI5?! home">
          <span>ELI5</span><b>?!</b>
        </Link>
        <Link className="lesson-back-link" href="/">
          <ArrowLeft size={15} /> BACK TO CLASS
        </Link>
      </header>

      <section className="dashboard-content" aria-labelledby="dashboard-title">
        <div className="dashboard-heading">
          <div>
            <p className="section-kicker">
              <span>{profile?.studentName ? `${profile.studentName.toUpperCase()}'S LEARNING FILE` : "YOUR LEARNING FILE"}</span>
              {" / PRIVATE TO THIS DEVICE"}
            </p>
            <h1 id="dashboard-title">PROGRESS <span>REPORT</span></h1>
          </div>
          <div className="dashboard-heading-actions">
            <Link className="revision-dashboard-link" href="/revision">
              <RotateCcw size={14} /> REVISION CARDS
            </Link>
            {profile && (
              <button type="button" className="delete-history-button" onClick={clearHistory} disabled={deleting}>
                <Trash2 size={14} /> {deleting ? "DELETING..." : "DELETE HISTORY"}
              </button>
            )}
          </div>
        </div>

        {loading && (
          <div className="dashboard-state" role="status">Loading your learning profile...</div>
        )}
        {error && <p className="selection-error" role="alert">{error}</p>}
        {!loading && !profile && (
          <div className="dashboard-state dashboard-empty">
            <Award size={28} />
            <h2>No learning history yet.</h2>
            <p>Complete and submit a teach-back to create your first real progress record.</p>
            <Link className="continue-button" href="/">START A LESSON <ArrowRight size={16} /></Link>
          </div>
        )}

        {profile && (
          <>
            <motion.div
              className="dashboard-stats"
              initial={reduceMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <article><BookOpen size={16} /><span>TOTAL LESSONS</span><strong>{profile.totalLessons}</strong></article>
              <article><Award size={16} /><span>AVERAGE SCORE</span><strong>{profile.averageScore}<small>/10</small></strong></article>
              <article><Flame size={16} /><span>LEARNING STREAK</span><strong>{profile.streak}<small> DAYS</small></strong></article>
              <article><RotateCcw size={16} /><span>ATTEMPTS</span><strong>{profile.attempts.length}</strong></article>
            </motion.div>

            <motion.section
              className="xp-level-card"
              initial={reduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <div className="xp-level-heading">
                <div>
                  <span><Trophy size={14} /> LEVEL {profile.gamification.levelNumber}</span>
                  <h2>{profile.gamification.level}</h2>
                </div>
                <strong>{profile.gamification.xp} XP</strong>
              </div>
              <div className="xp-level-track" role="progressbar" aria-label="Progress to next level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={profile.gamification.progressPercent}>
                <motion.span
                  initial={reduceMotion ? false : { width: 0 }}
                  animate={{ width: `${profile.gamification.progressPercent}%` }}
                  transition={{ duration: reduceMotion ? 0 : 0.75 }}
                />
              </div>
              <p>{profile.gamification.progressPercent}% to {profile.gamification.levelNumber === 5 ? "Legendary status" : "the next level"} · {profile.gamification.recentXp} XP earned today</p>
            </motion.section>

            <div className="gamification-grid">
              <section className="achievement-panel">
                <p className="section-kicker"><span>ACHIEVEMENTS</span></p>
                <div className="achievement-grid">
                  {profile.gamification.achievements.map((achievement) => (
                    <article
                      key={achievement.id}
                      className={achievement.unlocked ? "is-unlocked" : ""}
                    >
                      <span><Trophy size={15} /></span>
                      <div>
                        <strong>{achievement.name}</strong>
                        <small>{achievement.description}</small>
                      </div>
                    </article>
                  ))}
                </div>
              </section>

              <section className="challenge-panel">
                <p className="section-kicker"><span>TODAY&apos;S CHALLENGES</span></p>
                {profile.gamification.dailyChallenges.map((challenge) => (
                  <article
                    key={challenge.id}
                    className={challenge.completed ? "is-completed" : ""}
                  >
                    <span><Zap size={14} /></span>
                    <div>
                      <strong>{challenge.title}</strong>
                      <small>{challenge.description}</small>
                      <div
                        className="challenge-track"
                        role="progressbar"
                        aria-label={challenge.title}
                        aria-valuemin={0}
                        aria-valuemax={challenge.target}
                        aria-valuenow={challenge.progress}
                      >
                        <span style={{ width: `${challenge.progress / challenge.target * 100}%` }} />
                      </div>
                    </div>
                  </article>
                ))}
              </section>
            </div>

            <section className="dashboard-progress-card" aria-label="Overall progress">
              <div>
                <p className="section-kicker"><span>OVERALL PROGRESS</span></p>
                <h2>{overallProgress}% understood</h2>
              </div>
              <div className="dashboard-progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={overallProgress}>
                <motion.span
                  initial={reduceMotion ? false : { width: 0 }}
                  animate={{ width: `${overallProgress}%` }}
                  transition={{ duration: reduceMotion ? 0 : 0.7 }}
                />
              </div>
            </section>

            <div className="dashboard-topic-grid">
              <section className="dashboard-topic-list">
                <p className="section-kicker"><span>STRONGEST TOPICS</span></p>
                {profile.strongestTopics.length ? profile.strongestTopics.map((topic) => (
                  <button type="button" key={topic.topic} onClick={() => reviewTopic(topic.topic)}>
                    <span><strong>{topic.topic}</strong><small>{topic.mastery} · {topic.averageScore}/10</small></span>
                    <ArrowRight size={14} />
                  </button>
                )) : <p className="dashboard-muted">Scores of 7 or higher will appear here.</p>}
              </section>

              <section className="dashboard-topic-list improvement-list">
                <p className="section-kicker"><span>NEEDS IMPROVEMENT</span></p>
                {profile.improvementTopics.length ? profile.improvementTopics.map((topic) => (
                  <button type="button" key={topic.topic} onClick={() => reviewTopic(topic.topic)}>
                    <span><strong>{topic.topic}</strong><small>{topic.mastery} · {topic.averageScore}/10</small></span>
                    <ArrowRight size={14} />
                  </button>
                )) : <p className="dashboard-muted">No topic is currently below average.</p>}
              </section>
            </div>

            <section className="dashboard-history">
              <p className="section-kicker"><span>PREVIOUS LESSONS</span></p>
              {profile.attempts.length ? profile.attempts.slice(0, 20).map((attempt) => (
                <article key={attempt.id}>
                  <div>
                    <strong>{attempt.topic}</strong>
                    <small>{new Date(attempt.createdAt).toLocaleString()} · {attempt.attemptType === "reteach" ? "Focused retry" : "Teach-back"}</small>
                  </div>
                  <span>{attempt.score}/10 · +{attempt.xpEarned ?? 0} XP</span>
                  <button type="button" onClick={() => reviewTopic(attempt.topic)} aria-label={`Review ${attempt.topic}`}>
                    <RotateCcw size={13} /> REVIEW
                  </button>
                </article>
              )) : <p className="dashboard-muted">No submitted attempts yet.</p>}
            </section>
          </>
        )}
      </section>
    </main>
  );
}
