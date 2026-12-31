import Link from "next/link";

type LearningStage = "lesson" | "teach-back" | "challenge" | "revision";

const stages: { id: LearningStage; label: string; href: string }[] = [
  { id: "lesson", label: "LESSON", href: "/lesson" },
  { id: "teach-back", label: "TEACH-BACK", href: "/teach-back" },
  { id: "challenge", label: "CHALLENGE", href: "/challenge" },
  { id: "revision", label: "REVISION", href: "/revision" },
];

export default function LearningStageNav({ current }: { current: LearningStage }) {
  return (
    <nav className="learning-stage-nav" aria-label="Learning stages">
      {stages.map((stage) => (
        <Link
          key={stage.id}
          href={stage.href}
          aria-current={stage.id === current ? "step" : undefined}
          className={stage.id === current ? "is-current" : ""}
        >
          {stage.label}
        </Link>
      ))}
    </nav>
  );
}
