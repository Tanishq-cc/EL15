"use client";

import {
  useEffect,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
  type CSSProperties,
} from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  Lightbulb,
  Sparkles,
  Volume2,
  Zap,
} from "lucide-react";
import AnimatedTeacher from "./components/animated-teacher";
import TeacherVoicePreview from "./components/teacher-voice-preview";
import OnboardingDemo, { demoModeStorageKey } from "./components/onboarding-demo";
import {
  getLessonSelectionSnapshot,
  getServerLessonSelectionSnapshot,
  lessonSelectionStorageKey,
  parseLessonSelection,
  subscribeToLessonSelection,
  type AngerLevel,
} from "./lib/lesson-selection";
import { teachers, type Teacher, type TeacherId } from "./lib/teachers";
import { beginNamedLearningSession } from "./lib/learning-storage";
import { prefetchLesson } from "./lib/lesson-client";
import { getTeacherAudio } from "./lib/teacher-audio-client";

const steps = [
  {
    number: "01",
    title: "Pick a topic.",
    description: "Quantum physics? Taxes? Why your Wi-Fi hates you? Bring it.",
    icon: Lightbulb,
    className: "step-yellow",
  },
  {
    number: "02",
    title: "Get dramatically educated.",
    description: "Your teacher makes the big ideas make sense. Loudly.",
    icon: Volume2,
    className: "step-red",
  },
  {
    number: "03",
    title: "Teach it back.",
    description: "If you can explain it, you own it. No notes. No mercy.",
    icon: BookOpen,
    className: "step-cyan",
  },
];

function TeacherCard({
  teacher,
  selected,
  onSelect,
  onMove,
  index,
}: {
  teacher: Teacher;
  selected: boolean;
  onSelect: () => void;
  onMove: (direction: -1 | 1) => void;
  index: number;
}) {
  const reduceMotion = useReducedMotion();

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect();
    } else if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      onMove(1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      onMove(-1);
    }
  }

  return (
    <div className="teacher-card-item">
      <motion.article
        className={`teacher-card ${teacher.className}${selected ? " is-selected" : ""}`}
        style={{ "--teacher-accent": teacher.color } as CSSProperties}
        role="radio"
        aria-checked={selected}
        aria-label={`${teacher.name}. ${teacher.personality}`}
        tabIndex={selected || index === 0 ? 0 : -1}
        data-teacher-id={teacher.id}
        onClick={onSelect}
        onKeyDown={handleKeyDown}
        initial={reduceMotion ? false : { opacity: 0, y: 22 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ duration: 0.45, delay: index * 0.08 }}
        whileHover={reduceMotion ? undefined : { y: -7, rotate: index % 2 ? 1 : -1 }}
      >
        <div className="portrait-wrap">
          <span className="portrait-caption">NO. 0{index + 1}</span>
          <AnimatedTeacher teacher={teacher} />
          <span className="selected-stamp" aria-hidden="true">
            {selected ? <><Check size={14} strokeWidth={3} /> YOUR PICK</> : "TAP TO PICK"}
          </span>
        </div>
        <div className="teacher-card-copy">
          <h3>{teacher.name}</h3>
          <p>{teacher.personality}</p>
          <span className={`select-button${selected ? " selected" : ""}`} aria-hidden="true">
            {selected ? "Selected" : "Choose this one"}
            {selected ? <Check size={15} /> : <ArrowUpRight size={15} />}
          </span>
        </div>
      </motion.article>
      <TeacherVoicePreview
        teacherId={teacher.id}
        teacherName={teacher.name}
        teacherColor={teacher.color}
      />
    </div>
  );
}

export default function Home() {
  const router = useRouter();
  const savedSelectionValue = useSyncExternalStore(
    subscribeToLessonSelection,
    getLessonSelectionSnapshot,
    getServerLessonSelectionSnapshot,
  );
  const savedSelection = savedSelectionValue
    ? parseLessonSelection(savedSelectionValue)
    : null;
  const [topicOverride, setTopicOverride] = useState<string | null>(null);
  const [teacherOverride, setTeacherOverride] = useState<TeacherId | null>(null);
  const [angerLevelOverride, setAngerLevelOverride] = useState<AngerLevel | null>(null);
  const [submittedTopic, setSubmittedTopic] = useState("");
  const [selectionError, setSelectionError] = useState("");
  const [studentName, setStudentName] = useState("");
  const [demoMode, setDemoMode] = useState(false);
  const reduceMotion = useReducedMotion();
  const topic = topicOverride ?? savedSelection?.topic ?? "";
  const selectedTeacherId = teacherOverride ?? savedSelection?.teacherId ?? null;
  const angerLevel = angerLevelOverride ?? savedSelection?.angerLevel ?? 2;
  const selectedTeacher = teachers.find((teacher) => teacher.id === selectedTeacherId);

  useEffect(() => {
    if (!submittedTopic || submittedTopic !== topic || !selectedTeacher) return;

    void getTeacherAudio(
      selectedTeacher.id,
      angerLevel,
      selectedTeacher.lessonDialogue[angerLevel - 1],
    ).catch(() => undefined);
    void prefetchLesson({
      topic: submittedTopic,
      teacherId: selectedTeacher.id,
      angerLevel,
    }).catch(() => {
      // The lesson page will show the generation error if the user continues.
    });
  }, [angerLevel, selectedTeacher, submittedTopic, topic]);

  function selectTeacher(teacherId: TeacherId) {
    setTeacherOverride(teacherId);
    setSelectionError("");
  }

  function moveTeacher(currentIndex: number, direction: -1 | 1) {
    const nextIndex = (currentIndex + direction + teachers.length) % teachers.length;
    const nextTeacher = teachers[nextIndex];
    selectTeacher(nextTeacher.id);
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-teacher-id="${nextTeacher.id}"]`)?.focus();
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanTopic = topic.trim();
    if (!cleanTopic) return;
    setDemoMode(false);
    try {
      sessionStorage.removeItem(demoModeStorageKey);
    } catch {
      // The next lesson selection will report storage errors if needed.
    }
    setSubmittedTopic(cleanTopic);
    setSelectionError("");
    document.getElementById("teachers")?.scrollIntoView({ behavior: "smooth" });
  }

  function continueToLesson() {
    const cleanTopic = topic.trim();
    const cleanStudentName = studentName.trim();
    let isDemoSession = demoMode;
    try {
      isDemoSession ||= sessionStorage.getItem(demoModeStorageKey) === "true";
    } catch {
      isDemoSession = false;
    }
    const missing: string[] = [];

    if (!cleanTopic) missing.push("enter a topic");
    if (!selectedTeacher) missing.push("choose a teacher");
    if (!isDemoSession && !cleanStudentName) missing.push("enter your display name");

    if (!cleanTopic || !selectedTeacher) {
      setSelectionError(`Before class, ${missing.join(" and ")}.`);
      if (!cleanTopic) {
        document.getElementById("topic")?.focus();
        document.getElementById("topic")?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return;
    }
    if (!isDemoSession && !cleanStudentName) {
      setSelectionError("Please enter your display name before class.");
      document.getElementById("student-name")?.focus();
      return;
    }

    const selection = {
      topic: cleanTopic,
      teacherId: selectedTeacher.id,
      angerLevel,
    };

    try {
      sessionStorage.setItem(lessonSelectionStorageKey, JSON.stringify(selection));
      if (!isDemoSession) beginNamedLearningSession(cleanStudentName);
    } catch {
      setSelectionError("Your lesson or learner profile couldn't be saved. Please allow browser storage and try again.");
      return;
    }

    router.push("/lesson");
  }

  function startLearning() {
    document.getElementById("topic")?.focus();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function startDemo() {
    setDemoMode(true);
    setTopicOverride("Binary search");
    setSubmittedTopic("Binary search");
    setTeacherOverride("professor");
    setAngerLevelOverride(2);
    try {
      sessionStorage.setItem(demoModeStorageKey, "true");
      sessionStorage.setItem(lessonSelectionStorageKey, JSON.stringify({
        topic: "Binary search",
        teacherId: "professor",
        angerLevel: 2,
      }));
    } catch {
      // Demo data still stays in page state even if session storage is unavailable.
    }
    requestAnimationFrame(() => {
      document.getElementById("teachers")?.scrollIntoView({ behavior: "smooth" });
    });
  }

  return (
    <main id="home" className="site-shell">
      <OnboardingDemo onStartDemo={startDemo} />
      <header className="site-header">
        <a className="wordmark" href="#home" aria-label="ELI5?! home">
          <span>ELI5</span><b>?!</b>
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <a className="nav-link active" href="#home">Home</a>
          <a className="nav-link" href="#teachers">Meet teachers</a>
          <a className="nav-link" href="#how-it-works">How it works</a>
          <Link className="nav-link" href="/dashboard">My progress</Link>
        </nav>
        <a className="header-cta" href="#topic">
          Start learning <ArrowUpRight size={16} />
        </a>
      </header>

      <section className="hero-section" aria-labelledby="hero-title">
        <div className="hero-grain" aria-hidden="true" />
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-dot" /> THE CLASSROOM YOU DIDN&apos;T ASK FOR</div>
          <h1 id="hero-title">
            LEARN<br />
            ANYTHING.<br />
            <span>GET YELLED</span><br />
            <span className="last-line">AT<span className="bang">!</span></span>
          </h1>
          <p className="hero-description">
            The most dramatic way to understand the things you never understood.
          </p>
          <form className="topic-form" onSubmit={handleSubmit}>
            <label className="sr-only" htmlFor="topic">What do you want to understand?</label>
            <input
              id="topic"
              name="topic"
              type="text"
              placeholder="What do you want to understand?"
              value={topic}
              onChange={(event) => {
                setTopicOverride(event.target.value);
                setSubmittedTopic("");
                setSelectionError("");
              }}
              required
              pattern={".*\\S.*"}
              title="Enter a topic with at least one non-space character."
              maxLength={120}
            />
            <button type="submit" aria-label="Find my teacher">
              Find my teacher <ArrowRight size={18} />
            </button>
          </form>
          <div className="topic-hint"><Sparkles size={14} /> Any topic or question — try compound interest, black holes, or Rust&apos;s borrow checker</div>
        </div>

        <div className="hero-art" aria-label="Meet your extremely patient professor">
          <div className="burst burst-one" aria-hidden="true">!</div>
          <div className="hero-speech" aria-hidden="true">
            <span>YOU&apos;RE GOING TO</span><br />UNDERSTAND THIS.
          </div>
          <div className="hero-portrait">
            <AnimatedTeacher teacher={teachers[0]} />
            <div className="professor-label"><span>PROF. FURIOUS</span><small>Tenure. Zero chill.</small></div>
          </div>
          <div className="scribble scribble-left" aria-hidden="true">PAY<br />ATTENTION!</div>
          <div className="burst burst-two" aria-hidden="true">★</div>
          <div className="hero-note"><span>100%</span><br />REAL<br />FEELINGS</div>
        </div>
        <a className="scroll-cue" href="#teachers"><ArrowDown size={15} /> THE TEACHERS</a>
      </section>

      <section className="teachers-section section-wrap" id="teachers" aria-labelledby="teachers-title">
        <div className="section-heading">
          <div>
            <p className="section-kicker"><span>ISSUE NO. 01</span> / YOUR EDUCATION, YOUR NIGHTMARE</p>
            <h2 id="teachers-title">PICK YOUR <span>FLAVOR</span><br className="mobile-break" /> OF FEEDBACK.</h2>
          </div>
          <p className="section-aside">Four teachers. One tiny ego.<br />Choose wisely.</p>
        </div>
        <div className="teacher-grid" role="radiogroup" aria-label="Choose your teacher">
          {teachers.map((teacher, index) => (
            <TeacherCard
              key={teacher.id}
              teacher={teacher}
              selected={teacher.id === selectedTeacherId}
              onSelect={() => selectTeacher(teacher.id)}
              onMove={(direction) => moveTeacher(index, direction)}
              index={index}
            />
          ))}
        </div>
        <div className="selection-panel">
          {selectedTeacher ? (
            <motion.article
              key={selectedTeacher.id}
              className="selected-teacher-preview"
              style={{ "--teacher-accent": selectedTeacher.color } as CSSProperties}
              initial={reduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              aria-live="polite"
            >
              <div className="preview-portrait">
                <AnimatedTeacher teacher={selectedTeacher} />
                <span>LIVE PREVIEW</span>
              </div>
              <div className="preview-details">
                <p className="preview-kicker">YOUR TEACHER, YOUR RULES</p>
                <h3>{selectedTeacher.name}</h3>
                <p className="preview-personality">{selectedTeacher.personality}</p>
                <blockquote>&ldquo;{selectedTeacher.description}&rdquo;</blockquote>
                <p className="teacher-reaction">
                  <Zap size={15} fill="currentColor" />
                  {selectedTeacher.reaction[angerLevel - 1]}
                </p>
              </div>
            </motion.article>
          ) : (
            <div className="teacher-preview-empty" aria-live="polite">
              <span className="empty-preview-mark">?</span>
              <div>
                <p className="preview-kicker">TEACHER PREVIEW</p>
                <h3>Pick your teacher.</h3>
                <p>Choose a face above to preview their lesson style and reaction.</p>
              </div>
            </div>
          )}
          <fieldset className="anger-selector">
            <legend>ANGER LEVEL <span>/ SET THE DRAMA</span></legend>
            <div className="anger-options">
              {([
                { value: 1, label: "CALM" },
                { value: 2, label: "HEATED" },
                { value: 3, label: "FERAL" },
              ] as const).map((level) => (
                <label
                  className={`anger-option${angerLevel === level.value ? " is-active" : ""}`}
                  key={level.value}
                >
                  <input
                    type="radio"
                    name="anger-level"
                    value={level.value}
                    checked={angerLevel === level.value}
                    onChange={() => setAngerLevelOverride(level.value)}
                  />
                  <span><b>0{level.value}</b>{level.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        {submittedTopic && (
          <motion.div
            className="topic-confirmation"
            role="status"
            initial={reduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <span className="confirmation-icon"><Zap size={18} fill="currentColor" /></span>
            <p><strong>Topic locked in.</strong> &ldquo;{submittedTopic}&rdquo; is ready. Choose your teacher and set the drama level before class.</p>
            <button type="button" aria-label="Dismiss topic confirmation" onClick={() => setSubmittedTopic("")}>×</button>
          </motion.div>
        )}
        <div className="continue-panel">
          {selectionError && <p className="selection-error" role="alert">{selectionError}</p>}
          <label className="student-name-label" htmlFor="student-name">YOUR DISPLAY NAME</label>
          <input
            id="student-name"
            className="student-name-input"
            type="text"
            autoComplete="nickname"
            maxLength={60}
            placeholder="What should we call you?"
            value={studentName}
            required={!demoMode}
            onChange={(event) => {
              setStudentName(event.target.value);
              setSelectionError("");
            }}
          />
          <button className="continue-button" type="button" onClick={continueToLesson}>
            CONTINUE TO LESSON <ArrowRight size={20} />
          </button>
          <p>{demoMode
            ? "Demo progress is not saved. Your name is optional."
            : "Scores and XP use this browser's profile. Use a nickname; this is not an account."}</p>
        </div>
      </section>

      <section className="how-section" id="how-it-works" aria-labelledby="how-title">
        <div className="section-wrap how-inner">
          <div className="how-heading">
            <p className="section-kicker"><span>THE SYLLABUS</span> / IT&apos;S NOT COMPLICATED</p>
            <h2 id="how-title">THREE STEPS TO<br /><span>GETTING IT.</span></h2>
            <p>No jargon. No judgment.<br />Okay, a little judgment.</p>
          </div>
          <div className="steps-list">
            {steps.map((step, index) => {
              const Icon = step.icon;
              return (
                <motion.article
                  className={`step-card ${step.className}`}
                  key={step.number}
                  initial={reduceMotion ? false : { opacity: 0, x: 24 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, amount: 0.3 }}
                  transition={{ duration: 0.45, delay: index * 0.1 }}
                >
                  <span className="step-number">{step.number}</span>
                  <span className="step-icon"><Icon size={22} strokeWidth={2.2} /></span>
                  <div className="step-copy"><h3>{step.title}</h3><p>{step.description}</p></div>
                  {index < steps.length - 1 && <ArrowRight className="step-arrow" size={18} aria-hidden="true" />}
                </motion.article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="final-cta section-wrap">
        <div className="cta-dots" aria-hidden="true" />
        <div className="cta-sticker" aria-hidden="true"><span>NO<br />EXCUSES</span><b>!</b></div>
        <p className="section-kicker"><span>POP QUIZ</span> / THIS IS THE FUN PART</p>
        <h2>THINK YOU ACTUALLY<br /><span>UNDERSTOOD IT?</span></h2>
        <button className="prove-button" onClick={startLearning} type="button">
          PROVE IT <ArrowRight size={20} />
        </button>
        <p className="cta-footnote">Pick a topic. We&apos;ll bring the drama.</p>
      </section>

      <footer className="site-footer">
        <a className="wordmark footer-wordmark" href="#home" aria-label="ELI5?! home">
          <span>ELI5</span><b>?!</b>
        </a>
        <p className="footer-tagline">Tiny explanations. Enormous feelings.</p>
        <nav className="footer-nav" aria-label="Footer navigation">
          <a href="#home">Home</a>
          <a href="#teachers">Teachers</a>
          <a href="#how-it-works">How it works</a>
        </nav>
        <p className="copyright">© 2026 ELI5?! <span>—</span> LEARN SOMETHING. FEEL SOMETHING.</p>
      </footer>
    </main>
  );
}
