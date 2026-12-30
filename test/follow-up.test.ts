import { describe, expect, it } from "vitest";
import {
  FollowUpRequestSchema,
  FollowUpResultSchema,
} from "../app/lib/ai-schemas";

describe("interactive classroom follow-up schemas", () => {
  it("accepts a signed follow-up request", () => {
    const request = {
      topic: "Binary search",
      teacher: "professor",
      angerLevel: 2,
      originalLessonContext: {
        explanation: "Binary search repeatedly removes half of a sorted search space.",
        analogy: { label: "Phone book", detail: "Open near the middle and discard half." },
        practicalExample: "Find a name in a sorted list.",
        takeaways: ["Keep the list sorted.", "Check the middle.", "Discard half."],
        concepts: [
          { id: "sorted-order", title: "Sorted order", detail: "The values must be sorted." },
          { id: "middle-check", title: "Middle check", detail: "Inspect the middle value." },
          { id: "half-space", title: "Half search space", detail: "Discard half each step." },
        ],
        teacherDialogue: "Are you listening?",
        comprehensionQuestion: "Why must the list be sorted?",
      },
      contextToken: "a".repeat(43),
      question: "Why can't this work on an unsorted list?",
      conversationHistory: [
        { role: "student", text: "How does binary search work?" },
        { role: "teacher", text: "It repeatedly removes half of a sorted search space." },
      ],
    };

    expect(FollowUpRequestSchema.safeParse(request).success).toBe(true);
  });

  it("accepts a structured animated speech-bubble response", () => {
    const response = {
      answer: "Without sorted order, the middle value does not tell you which half contains the target.",
      speechBubble: "The list must be sorted, or my half-discard rule has no logic!",
      relatedConceptIds: ["sorted-order"],
    };

    expect(FollowUpResultSchema.safeParse(response).success).toBe(true);
  });
});
