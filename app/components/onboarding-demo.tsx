"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check, Play, RotateCcw, X } from "lucide-react";

export const onboardingStorageKey = "eli5-onboarding-complete";
export const demoModeStorageKey = "eli5-demo-mode";

let onboardingCompletedInMemory = false;

function hasCompletedOnboarding() {
  if (onboardingCompletedInMemory) return true;
  try {
    if (localStorage.getItem(onboardingStorageKey) === "true") return true;
  } catch {
    // Fall back to the current tab if local storage is unavailable.
  }
  try {
    return sessionStorage.getItem(onboardingStorageKey) === "true";
  } catch {
    return false;
  }
}

const steps = [
  {
    kicker: "STEP 01",
    title: "Pick a topic",
    text: "Choose something you want to understand, from photosynthesis to binary search.",
  },
  {
    kicker: "STEP 02",
    title: "Choose your teacher",
    text: "Professor, parent, villain or coach: each personality changes the lesson style.",
  },
  {
    kicker: "STEP 03",
    title: "Set the drama",
    text: "Pick calm, heated or feral, then continue to your interactive lesson.",
  },
] as const;

export default function OnboardingDemo({
  onStartDemo,
}: {
  onStartDemo: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [demo, setDemo] = useState(false);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        setDemo(sessionStorage.getItem(demoModeStorageKey) === "true");
      } catch {
        setDemo(false);
      }
    });
  }, []);

  function completeOnboarding() {
    onboardingCompletedInMemory = true;
    try {
      sessionStorage.setItem(onboardingStorageKey, "true");
    } catch {
      // The completion is still remembered for this page session.
    }
    try {
      localStorage.setItem(onboardingStorageKey, "true");
    } catch {
      // The flow still completes for this page session if storage is unavailable.
    }
    setOpen(false);
  }

  function startDemo() {
    try {
      sessionStorage.setItem(demoModeStorageKey, "true");
    } catch {
      // Demo can still run without session persistence.
    }
    setDemo(true);
    onStartDemo();
  }

  function resetDemo() {
    try {
      sessionStorage.removeItem(demoModeStorageKey);
    } catch {
      // Continue with a demo state reset for this page session.
    }
    setDemo(false);
  }

  function reopenOnboarding() {
    setStep(0);
    setOpen(true);
  }

  useEffect(() => {
    if (hasCompletedOnboarding()) return;
    const timer = window.setTimeout(() => setOpen(true), 700);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <>
      <div className="polish-controls">
        <button type="button" onClick={reopenOnboarding} className="onboarding-reopen">
          HOW IT WORKS
        </button>
        {demo ? (
          <button type="button" onClick={resetDemo} className="demo-mode-button is-active">
            <RotateCcw size={13} /> DEMO ACTIVE · RESET
          </button>
        ) : (
          <button type="button" onClick={startDemo} className="demo-mode-button">
            <Play size={13} fill="currentColor" /> TRY DEMO
          </button>
        )}
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            className="onboarding-backdrop"
            role="presentation"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
          >
            <motion.section
              className="onboarding-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="onboarding-title"
              initial={reduceMotion ? false : { opacity: 0, y: 18, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: 10, scale: 0.98 }}
              style={{ "--onboarding-step": step } as CSSProperties}
            >
              <button className="onboarding-close" type="button" onClick={completeOnboarding} aria-label="Skip onboarding">
                <X size={16} />
              </button>
              <div className="onboarding-progress" aria-label={`Onboarding step ${step + 1} of ${steps.length}`}>
                {steps.map((item, index) => (
                  <span key={item.kicker} className={index <= step ? "is-active" : ""} />
                ))}
              </div>
              <AnimatePresence mode="wait">
                <motion.div
                  key={step}
                  className="onboarding-copy"
                  initial={reduceMotion ? false : { opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={reduceMotion ? undefined : { opacity: 0, x: -12 }}
                >
                  <p>{steps[step].kicker}</p>
                  <h2 id="onboarding-title">{steps[step].title}</h2>
                  <span>{steps[step].text}</span>
                </motion.div>
              </AnimatePresence>
              <div className="onboarding-actions">
                <button type="button" onClick={completeOnboarding}>SKIP</button>
                {step < steps.length - 1 ? (
                  <button type="button" className="onboarding-next" onClick={() => setStep((current) => current + 1)}>
                    NEXT <ArrowRight size={15} />
                  </button>
                ) : (
                  <button type="button" className="onboarding-next" onClick={completeOnboarding}>
                    <Check size={15} /> START
                  </button>
                )}
              </div>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
