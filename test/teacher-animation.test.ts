import { describe, expect, it } from "vitest";
import {
  getEvaluationAnimationState,
  getPersonaExpression,
  type TeacherAnimationState,
} from "../app/lib/teacher-animation";

describe("teacher feedback expressions", () => {
  it("uses a proud expression for high scores and successful retries", () => {
    for (const teacher of ["professor", "parent", "villain", "coach"] as const) {
      expect(getEvaluationAnimationState(9, teacher)).toBe("happy");
      expect(getEvaluationAnimationState(4, teacher, true)).toBe("happy");
    }
  });

  it("uses thoughtful or confused expressions for medium scores", () => {
    expect(getEvaluationAnimationState(6, "professor")).toBe("confused");
    expect(getEvaluationAnimationState(6, "coach")).toBe("confused");
    expect(getEvaluationAnimationState(6, "parent")).toBe("thinking");
    expect(getEvaluationAnimationState(6, "villain")).toBe("thinking");
  });

  it("uses teacher-appropriate disappointment or anger for low scores", () => {
    expect(getEvaluationAnimationState(2, "professor")).toBe("angry");
    expect(getEvaluationAnimationState(2, "villain")).toBe("angry");
    expect(getEvaluationAnimationState(2, "parent")).toBe("disappointed");
    expect(getEvaluationAnimationState(2, "coach")).toBe("disappointed");
  });

  it("maps conversational emotions to distinct persona expressions", () => {
    expect(getPersonaExpression("professor", "sarcastic")).toBe("sarcastic-smirk");
    expect(getPersonaExpression("parent", "happy")).toBe("loving-smile");
    expect(getPersonaExpression("villain", "excited")).toBe("triumphant");
    expect(getPersonaExpression("coach", "excited")).toBe("extremely-excited");
  });

  it("supports the expanded named face state set", () => {
    const states: TeacherAnimationState[] = [
      "neutral",
      "furious",
      "eye-rolling",
      "sighing",
      "evil-smile",
      "dramatic-laughter",
      "wide-eyes",
      "celebrating",
    ];
    expect(states).toHaveLength(8);
  });
});
