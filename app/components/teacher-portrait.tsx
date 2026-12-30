"use client";

import { useId } from "react";
import type { TeacherAnimationState } from "../lib/teacher-animation";
import type { Teacher } from "../lib/teachers";
import FacialExpression from "./facial-expression";

export default function TeacherPortrait({
  teacher,
  expression = "idle",
  animateMouth = false,
}: {
  teacher: Teacher;
  expression?: TeacherAnimationState;
  animateMouth?: boolean;
}) {
  const patternId = useId();

  return (
    <svg
      className="portrait-art"
      viewBox="0 0 260 250"
      role="img"
      aria-label={`Illustration of ${teacher.name}`}
      data-expression={expression}
    >
      <defs>
        <pattern id={patternId} width="9" height="9" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.5" fill="currentColor" opacity=".2" />
        </pattern>
      </defs>
      <path
        d="M35 219c4-45 34-69 95-69s91 24 95 69v31H35z"
        fill="currentColor"
        opacity=".94"
      />
      <path d="M86 166h88l-13 51h-62z" fill="#f7ca9a" />
      <path d="M42 219c4-35 25-55 60-65l28 37 28-37c35 10 56 30 60 65" fill="currentColor" />
      <path d="m106 159 24 31 24-31-10-13h-28z" fill="#fff5dc" />
      {teacher.id === "professor" && (
        <path d="M76 105c-13-27-1-72 30-80 11-25 52-22 63-2 33 7 39 43 19 74l-7 26H81z" fill="#26232d" />
      )}
      {teacher.id === "parent" && (
        <path d="M72 119c-8-35-4-73 19-91 17-13 55-14 77 1 26 18 28 55 19 90l-20-17-9-38c-26 22-57 31-82 30z" fill="#4f7049" />
      )}
      {teacher.id === "villain" && (
        <path d="M68 113c-13-40 1-85 35-91 26-26 72-14 84 15 13 29 5 55-8 77l-17-14-10-41c-20 24-50 36-84 35z" fill="#29202f" />
      )}
      {teacher.id === "coach" && (
        <path d="M72 105c-12-34 3-68 25-76 5-25 35-29 45-12 22-16 48 0 46 25 24 22 18 52 2 72l-14-16-7-31c-27 23-57 32-87 30z" fill="#382f26" />
      )}
      <ellipse cx="130" cy="112" rx="52" ry="62" fill="#f4bd8c" />
      <path d="M78 103c3-31 23-49 52-49 29 0 49 18 52 49l-15-16c-18 2-42-5-57-16-7 14-18 24-32 32z" fill="#302831" />
      <FacialExpression
        teacherId={teacher.id}
        expression={expression}
        animateMouth={animateMouth}
      />
      {teacher.id === "professor" && (
        <>
          <path d="M101 131c8 8 17 8 25 0M137 131c8 8 17 8 25 0" fill="none" stroke="#44313b" strokeWidth="8" strokeLinecap="round" />
          <path d="M108 127h-6" stroke="#ff7a64" strokeWidth="3" />
        </>
      )}
      {teacher.id === "parent" && (
        <path d="M102 122c9-7 19-7 28 0m5 0c9-7 19-7 28 0" fill="none" stroke="#9f5647" strokeWidth="2" opacity=".55" />
      )}
      <path d="M19 23h44v31H43L31 66V54H19z" fill="#fff4c2" stroke="#1e1a24" strokeWidth="3" />
      <path d="M27 38h27" stroke="#1e1a24" strokeWidth="3" strokeLinecap="round" />
      <rect x="0" y="0" width="260" height="250" fill={`url(#${patternId})`} />
      <path d="m208 40 8 15 17 2-13 11 4 17-16-9-15 9 3-17-13-11 17-2z" fill="#f5d74e" stroke="#28232a" strokeWidth="3" />
    </svg>
  );
}
