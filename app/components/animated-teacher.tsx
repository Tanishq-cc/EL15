"use client";

import { motion, useReducedMotion, type TargetAndTransition } from "framer-motion";
import TeacherPortrait from "./teacher-portrait";
import type { TeacherAnimationState } from "../lib/teacher-animation";
import type { Teacher } from "../lib/teachers";

const movement: Partial<Record<TeacherAnimationState, { animate: TargetAndTransition; duration: number }>> = {
  idle: { animate: { y: [0, -2, 0], rotate: [0, 0.4, 0] }, duration: 3.2 },
  talking: { animate: { y: [0, -1.5, 0], rotate: [0, 0.7, 0] }, duration: 0.7 },
  angry: { animate: { x: [0, -2, 2, -1, 0], rotate: [0, -1, 1, 0] }, duration: 0.45 },
  happy: { animate: { y: [0, -4, 0], rotate: [0, 1.2, 0] }, duration: 0.85 },
  confused: { animate: { rotate: [0, -2.5, -1] }, duration: 1.1 },
  disappointed: { animate: { y: [0, 2, 1], rotate: [0, -1.2, -1] }, duration: 1.5 },
  thinking: { animate: { rotate: [0, 1.8, 1.2] }, duration: 1.8 },
  furious: { animate: { x: [0, -4, 4, -3, 0], rotate: [0, -2, 2, 0] }, duration: 0.32 },
  "eye-rolling": { animate: { rotate: [0, -2, 2, 0] }, duration: 1.4 },
  sarcastic: { animate: { y: [0, -1, 0], rotate: [0, 0.8, 0] }, duration: 1.2 },
  shocked: { animate: { scale: [1, 1.035, 1], y: [0, -3, 0] }, duration: 0.7 },
  excited: { animate: { y: [0, -5, 0], rotate: [0, 1.5, -1.5, 0] }, duration: 0.55 },
  "extremely-excited": { animate: { y: [0, -7, 0], rotate: [0, 2.5, -2.5, 0], scale: [1, 1.02, 1] }, duration: 0.45 },
  celebrating: { animate: { y: [0, -7, 0], rotate: [0, 3, -3, 0] }, duration: 0.6 },
  laughing: { animate: { y: [0, -3, 1, 0], rotate: [0, 1, -1, 0] }, duration: 0.45 },
  "dramatic-laughter": { animate: { y: [0, -4, 0], rotate: [0, -2, 2, 0] }, duration: 0.7 },
  "head-shaking": { animate: { rotate: [0, -3, 3, -3, 0] }, duration: 0.9 },
};

export default function AnimatedTeacher({
  teacher,
  state = "idle",
  className,
}: {
  teacher: Teacher;
  state?: TeacherAnimationState;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const selectedMovement = movement[state] ?? movement.idle!;

  return (
    <motion.div
      className={`animated-teacher${className ? ` ${className}` : ""}`}
      data-expression={state}
      animate={reduceMotion
        ? { x: 0, y: 0, rotate: 0, scale: 1 }
        : selectedMovement.animate}
      transition={reduceMotion
        ? { duration: 0 }
        : { duration: selectedMovement.duration, repeat: Infinity, ease: "easeInOut" }}
    >
      <TeacherPortrait
        teacher={teacher}
        expression={state}
        animateMouth={!reduceMotion && state === "talking"}
      />
    </motion.div>
  );
}
