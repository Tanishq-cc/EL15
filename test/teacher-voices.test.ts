import { describe, expect, it } from "vitest";
import { formatTeacherSpeechText } from "../app/lib/teacher-voices";

describe("teacher speech formatting", () => {
  it("preserves a clear paragraph break for the professor and coach", () => {
    const narration = "The key idea.\n\nA practical example.";

    expect(formatTeacherSpeechText(narration, "professor")).toBe(
      "The key idea.\n\nA practical example.",
    );
    expect(formatTeacherSpeechText(narration, "coach")).toBe(
      "The key idea.\n\nA practical example.",
    );
  });

  it("adds the selected teacher's pause between paragraphs", () => {
    const narration = "The key idea.\n\nA practical example.";

    expect(formatTeacherSpeechText(narration, "parent")).toBe(
      "The key idea. … A practical example.",
    );
    expect(formatTeacherSpeechText(narration, "villain")).toBe(
      "The key idea. … … A practical example.",
    );
  });

  it("trims and omits empty paragraphs", () => {
    expect(formatTeacherSpeechText("  First idea.  \n\n\n  Second idea. ", "professor"))
      .toBe("First idea.\n\nSecond idea.");
  });
});
