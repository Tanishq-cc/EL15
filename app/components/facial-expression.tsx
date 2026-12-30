"use client";

import { motion, useReducedMotion } from "framer-motion";
import type { TeacherAnimationState } from "../lib/teacher-animation";
import type { TeacherId } from "../lib/teachers";

type FacialPose = {
  browLeft: string;
  browRight: string;
  mouth: string;
  eyeHeight: number;
  pupilX: number;
  pupilY: number;
  cheekOpacity: number;
  cheekScale: number;
};

const poses: Record<TeacherAnimationState, FacialPose> = {
  idle: { browLeft: "m94 99 23 8", browRight: "m143 106 23-8", mouth: "M111 145c11-10 25-10 37 0", eyeHeight: 6, pupilX: 0, pupilY: 0, cheekOpacity: 0.12, cheekScale: 1 },
  neutral: { browLeft: "m94 103 23 0", browRight: "m143 103 23 0", mouth: "M112 145c11-4 24-4 36 0", eyeHeight: 6, pupilX: 0, pupilY: 0, cheekOpacity: 0.08, cheekScale: 1 },
  talking: { browLeft: "m94 101 23 3", browRight: "m143 104 23-3", mouth: "M111 145c11-10 25-10 37 0", eyeHeight: 5.5, pupilX: 0, pupilY: 0, cheekOpacity: 0.16, cheekScale: 1.02 },
  angry: { browLeft: "m94 105 23-8", browRight: "m143 97 23 8", mouth: "M110 149c11-12 27-12 40 0", eyeHeight: 4, pupilX: 0, pupilY: 1, cheekOpacity: 0.18, cheekScale: 1 },
  furious: { browLeft: "m94 108 23-12", browRight: "m143 96 23 12", mouth: "M107 150c13-16 33-16 46 0", eyeHeight: 3, pupilX: 0, pupilY: 1, cheekOpacity: 0.25, cheekScale: 1.08 },
  annoyed: { browLeft: "m94 101 23-5", browRight: "m143 104 23-4", mouth: "M112 148c10-7 26-7 36 0", eyeHeight: 4.5, pupilX: 2, pupilY: 0, cheekOpacity: 0.1, cheekScale: 1 },
  "eye-rolling": { browLeft: "m94 98 23-3", browRight: "m143 95 23-3", mouth: "M112 146c12-7 24-7 36 0", eyeHeight: 5, pupilX: 0, pupilY: -4, cheekOpacity: 0.12, cheekScale: 1 },
  sarcastic: { browLeft: "m94 101 23-3", browRight: "m143 96 23 9", mouth: "M111 143c13 10 25 8 38-4", eyeHeight: 5, pupilX: 3, pupilY: 0, cheekOpacity: 0.15, cheekScale: 1 },
  "sarcastic-smirk": { browLeft: "m94 101 23-3", browRight: "m143 96 23 9", mouth: "M111 143c13 10 25 8 38-4", eyeHeight: 5, pupilX: 3, pupilY: 0, cheekOpacity: 0.15, cheekScale: 1 },
  suspicious: { browLeft: "m94 98 23-7", browRight: "m143 105 23-2", mouth: "M112 147c10-4 25-4 36 0", eyeHeight: 3.5, pupilX: 2, pupilY: 0, cheekOpacity: 0.08, cheekScale: 1 },
  shocked: { browLeft: "m94 92 23 0", browRight: "m143 92 23 0", mouth: "M130 142c-10 0-12 11-4 16 8 5 16-1 16-8 0-5-5-8-12-8z", eyeHeight: 8, pupilX: 0, pupilY: -1, cheekOpacity: 0.14, cheekScale: 1.04 },
  surprised: { browLeft: "m94 91 23 0", browRight: "m143 91 23 0", mouth: "M130 143c-9 0-12 9-5 15 7 5 15 0 15-7 0-5-4-8-10-8z", eyeHeight: 8, pupilX: 0, pupilY: -1, cheekOpacity: 0.15, cheekScale: 1.04 },
  frustrated: { browLeft: "m94 107 23-9", browRight: "m143 98 23 9", mouth: "M110 151c13-9 29-9 40 0", eyeHeight: 3.5, pupilX: -2, pupilY: 1, cheekOpacity: 0.22, cheekScale: 1.04 },
  proud: { browLeft: "m94 99 23 5", browRight: "m143 104 23-5", mouth: "M108 139c12 17 31 17 44 0", eyeHeight: 5.5, pupilX: 0, pupilY: -1, cheekOpacity: 0.28, cheekScale: 1.08 },
  happy: { browLeft: "M94 100c8-4 16-4 24 1", browRight: "M143 101c8-5 16-5 24-1", mouth: "M108 139c12 17 31 17 44 0", eyeHeight: 5, pupilX: 0, pupilY: -1, cheekOpacity: 0.32, cheekScale: 1.1 },
  loving: { browLeft: "M94 100c8-5 16-5 24 0", browRight: "M143 100c8-5 16-5 24 0", mouth: "M109 140c12 13 29 13 42 0", eyeHeight: 5.5, pupilX: 0, pupilY: -1, cheekOpacity: 0.38, cheekScale: 1.12 },
  "loving-smile": { browLeft: "M94 100c8-5 16-5 24 0", browRight: "M143 100c8-5 16-5 24 0", mouth: "M109 140c12 13 29 13 42 0", eyeHeight: 5.5, pupilX: 0, pupilY: -1, cheekOpacity: 0.38, cheekScale: 1.12 },
  sad: { browLeft: "m94 99 23-7", browRight: "m143 92 23 7", mouth: "M110 153c12-12 28-12 40 0", eyeHeight: 6, pupilX: 0, pupilY: 2, cheekOpacity: 0.05, cheekScale: 0.95 },
  disappointed: { browLeft: "m94 101 23-4", browRight: "m143 97 23-4", mouth: "M110 149c11-12 27-12 40 0", eyeHeight: 5.5, pupilX: 0, pupilY: 1, cheekOpacity: 0.06, cheekScale: 0.96 },
  sighing: { browLeft: "m94 104 23-5", browRight: "m143 99 23-5", mouth: "M112 149c10-8 26-8 36 0", eyeHeight: 4.5, pupilX: 0, pupilY: 2, cheekOpacity: 0.04, cheekScale: 0.94 },
  concerned: { browLeft: "m94 96 23-6", browRight: "m143 90 23 6", mouth: "M112 149c10-7 25-7 36 0", eyeHeight: 6.5, pupilX: 0, pupilY: 1, cheekOpacity: 0.1, cheekScale: 0.98 },
  "raised-eyebrows": { browLeft: "m94 89 23 0", browRight: "m143 89 23 0", mouth: "M112 145c11-5 24-5 36 0", eyeHeight: 7.5, pupilX: 0, pupilY: -1, cheekOpacity: 0.12, cheekScale: 1 },
  "head-shaking": { browLeft: "m94 101 23-3", browRight: "m143 98 23-3", mouth: "M112 149c10-8 26-8 36 0", eyeHeight: 5, pupilX: 0, pupilY: 0, cheekOpacity: 0.08, cheekScale: 1 },
  thinking: { browLeft: "M94 103c7-6 16-6 24 0", browRight: "M143 97c8-4 16-3 23 2", mouth: "M112 144c9-3 19-1 29-3", eyeHeight: 5, pupilX: 3, pupilY: -2, cheekOpacity: 0.1, cheekScale: 1 },
  confused: { browLeft: "m94 99 23 5", browRight: "m143 104 23-5", mouth: "M111 144c7-5 14 5 21 0s14-5 20 0", eyeHeight: 5.5, pupilX: -3, pupilY: 0, cheekOpacity: 0.08, cheekScale: 1 },
  curious: { browLeft: "m94 96 23-3", browRight: "m143 96 23 6", mouth: "M112 143c11-3 24-3 36 2", eyeHeight: 7, pupilX: 4, pupilY: -1, cheekOpacity: 0.14, cheekScale: 1.02 },
  "evil-smile": { browLeft: "m94 104 23-7", browRight: "m143 97 23 7", mouth: "M108 141c14 18 35 17 47-2", eyeHeight: 4.5, pupilX: 1, pupilY: 0, cheekOpacity: 0.22, cheekScale: 1.08 },
  "sinister-grin": { browLeft: "m94 107 23-8", browRight: "m143 99 23 8", mouth: "M106 140c15 20 38 20 52-3", eyeHeight: 4, pupilX: 0, pupilY: 0, cheekOpacity: 0.28, cheekScale: 1.12 },
  "one-eyebrow-raised": { browLeft: "m94 91 23 0", browRight: "m143 104 23-2", mouth: "M112 144c12 8 25 8 36-2", eyeHeight: 5, pupilX: 3, pupilY: 0, cheekOpacity: 0.1, cheekScale: 1 },
  menacing: { browLeft: "m94 107 23-11", browRight: "m143 96 23 11", mouth: "M108 148c14-10 32-10 46 1", eyeHeight: 3, pupilX: 0, pupilY: 1, cheekOpacity: 0.18, cheekScale: 1.04 },
  "dramatic-laughter": { browLeft: "m94 97 23-2", browRight: "m143 95 23-2", mouth: "M106 137c16 23 40 23 54-3", eyeHeight: 4, pupilX: 0, pupilY: -2, cheekOpacity: 0.35, cheekScale: 1.15 },
  laughing: { browLeft: "m94 98 23-2", browRight: "m143 96 23-2", mouth: "M106 137c16 23 40 23 54-3", eyeHeight: 4, pupilX: 0, pupilY: -2, cheekOpacity: 0.38, cheekScale: 1.16 },
  triumphant: { browLeft: "m94 96 23 4", browRight: "m143 100 23-4", mouth: "M107 137c13 20 36 20 50-2", eyeHeight: 5, pupilX: 0, pupilY: -2, cheekOpacity: 0.36, cheekScale: 1.14 },
  excited: { browLeft: "m94 94 23 4", browRight: "m143 98 23-4", mouth: "M106 137c15 22 40 22 54-2", eyeHeight: 8, pupilX: 0, pupilY: -2, cheekOpacity: 0.4, cheekScale: 1.16 },
  "extremely-excited": { browLeft: "m94 90 23 5", browRight: "m143 95 23-5", mouth: "M104 135c17 25 43 25 58-3", eyeHeight: 8.5, pupilX: 0, pupilY: -3, cheekOpacity: 0.45, cheekScale: 1.2 },
  "huge-smile": { browLeft: "m94 98 23 4", browRight: "m143 102 23-4", mouth: "M104 136c17 23 43 23 58-2", eyeHeight: 4.5, pupilX: 0, pupilY: -2, cheekOpacity: 0.42, cheekScale: 1.18 },
  "wide-eyes": { browLeft: "m94 88 23 0", browRight: "m143 88 23 0", mouth: "M112 145c11-4 25-4 36 0", eyeHeight: 9, pupilX: 0, pupilY: -2, cheekOpacity: 0.18, cheekScale: 1.08 },
  amazed: { browLeft: "m94 89 23 0", browRight: "m143 89 23 0", mouth: "M108 138c13 18 34 18 48-2", eyeHeight: 8.5, pupilX: 0, pupilY: -2, cheekOpacity: 0.36, cheekScale: 1.16 },
  celebrating: { browLeft: "m94 95 23 5", browRight: "m143 100 23-5", mouth: "M104 136c17 24 43 24 58-3", eyeHeight: 6, pupilX: 0, pupilY: -2, cheekOpacity: 0.42, cheekScale: 1.18 },
};

export function getFacialPose(expression: TeacherAnimationState, teacherId: TeacherId): FacialPose {
  if (expression === "idle") {
    if (teacherId === "villain") return { ...poses.idle, mouth: "M112 144c10-14 27-14 37 0-12 2-25 2-37 0" };
    if (teacherId === "coach") return { ...poses.idle, mouth: "M111 140c11 10 24 10 37 0" };
  }
  return poses[expression] ?? poses.neutral;
}

export default function FacialExpression({
  teacherId,
  expression,
  animateMouth,
}: {
  teacherId: TeacherId;
  expression: TeacherAnimationState;
  animateMouth: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const pose = getFacialPose(expression, teacherId);

  return (
    <g aria-hidden="true">
      <motion.path
        d={pose.browLeft}
        animate={{ d: pose.browLeft }}
        transition={{ duration: reduceMotion ? 0 : 0.24, ease: "easeInOut" }}
        fill="none"
        stroke="#29232c"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <motion.path
        d={pose.browRight}
        animate={{ d: pose.browRight }}
        transition={{ duration: reduceMotion ? 0 : 0.24, ease: "easeInOut" }}
        fill="none"
        stroke="#29232c"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <motion.ellipse
        cx={108 + pose.pupilX}
        cy={116 + pose.pupilY}
        rx="4"
        ry={pose.eyeHeight}
        fill="#25212a"
        animate={reduceMotion ? { scaleY: 1 } : { scaleY: [1, 1, 1, 0.08, 1], cx: [108 + pose.pupilX, 109 + pose.pupilX, 107 + pose.pupilX, 108 + pose.pupilX] }}
        transition={{ duration: 4.8, repeat: Infinity, times: [0, 0.88, 0.91, 0.94, 1], ease: "easeInOut" }}
        style={{ transformBox: "fill-box", transformOrigin: "center" }}
      />
      <motion.ellipse
        cx={153 + pose.pupilX}
        cy={116 + pose.pupilY}
        rx="4"
        ry={pose.eyeHeight}
        fill="#25212a"
        animate={reduceMotion ? { scaleY: 1 } : { scaleY: [1, 1, 1, 0.08, 1], cx: [153 + pose.pupilX, 154 + pose.pupilX, 152 + pose.pupilX, 153 + pose.pupilX] }}
        transition={{ duration: 4.8, repeat: Infinity, times: [0, 0.88, 0.91, 0.94, 1], ease: "easeInOut" }}
        style={{ transformBox: "fill-box", transformOrigin: "center" }}
      />
      <motion.ellipse
        cx="96"
        cy="139"
        rx="9"
        ry="5"
        fill="#ff8d96"
        animate={{ opacity: pose.cheekOpacity, scale: pose.cheekScale }}
        transition={{ duration: reduceMotion ? 0 : 0.28 }}
        style={{ transformBox: "fill-box", transformOrigin: "center" }}
      />
      <motion.ellipse
        cx="164"
        cy="139"
        rx="9"
        ry="5"
        fill="#ff8d96"
        animate={{ opacity: pose.cheekOpacity, scale: pose.cheekScale }}
        transition={{ duration: reduceMotion ? 0 : 0.28 }}
        style={{ transformBox: "fill-box", transformOrigin: "center" }}
      />
      {animateMouth ? (
        <motion.ellipse
          cx="130"
          cy="143"
          rx="9"
          ry="7"
          fill="#542d36"
          animate={{ scaleX: [0.72, 1.08, 0.82, 1.16, 0.76], scaleY: [0.55, 1.15, 0.68, 1.22, 0.62] }}
          transition={{ duration: 0.42, repeat: Infinity, ease: "easeInOut" }}
          style={{ transformBox: "fill-box", transformOrigin: "center" }}
        />
      ) : (
        <motion.path
          d={pose.mouth}
          animate={{ d: pose.mouth }}
          transition={{ duration: reduceMotion ? 0 : 0.28, ease: "easeInOut" }}
          fill={expression === "idle" && teacherId === "villain" ? "#37212b" : "none"}
          stroke={expression === "idle" && teacherId === "villain" ? "none" : "#784740"}
          strokeWidth="4"
          strokeLinecap="round"
        />
      )}
    </g>
  );
}
