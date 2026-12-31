import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => ({
  conversations: [] as unknown[],
  get: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
  removeAll: vi.fn(),
  verify: vi.fn(),
}));

vi.mock("../app/lib/ai", () => ({
  AiServiceError: class AiServiceError extends Error {},
  verifyClassroomConversationContext: storage.verify,
}));

vi.mock("../app/lib/learning-store", () => ({
  getClassroomConversations: storage.get,
  saveClassroomConversation: storage.save,
  deleteClassroomConversation: storage.remove,
  deleteAllClassroomConversations: storage.removeAll,
}));

import {
  DELETE,
  GET,
  POST,
} from "../app/api/classroom/conversations/route";

const studentKey = "a".repeat(43);
const conversation = {
  id: "00000000-0000-4000-8000-000000000001",
  topic: "Gravity",
  teacher: "professor",
  angerLevel: 2,
  originalLessonContext: {
    explanation: "Gravity pulls masses together.",
    analogy: { label: "A stretched sheet", detail: "A heavy ball bends the sheet." },
    practicalExample: "Earth holds the Moon in orbit.",
    takeaways: ["Masses attract.", "Gravity pulls.", "Distance matters."],
    concepts: [
      { id: "mass", title: "Mass", detail: "Matter in an object." },
      { id: "attraction", title: "Attraction", detail: "Masses pull together." },
      { id: "distance", title: "Distance", detail: "The pull weakens farther away." },
    ],
    teacherDialogue: "Eyes on the board.",
    comprehensionQuestion: "What does gravity do?",
  },
  contextToken: "a".repeat(43),
  turns: [],
  createdAt: "2026-12-31T12:00:00.000Z",
  updatedAt: "2026-12-31T12:00:00.000Z",
};

function request(
  method: string,
  body?: unknown,
  headers: Record<string, string> = { "x-eli5-student-key": studentKey },
) {
  return new Request("http://localhost/api/classroom/conversations", {
    method,
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

describe("classroom conversation persistence API", () => {
  beforeEach(() => {
    storage.conversations = [];
    storage.get.mockReset().mockResolvedValue(storage.conversations);
    storage.save.mockReset().mockImplementation(async (_studentKey, value) => value);
    storage.remove.mockReset().mockResolvedValue(true);
    storage.removeAll.mockReset().mockResolvedValue(1);
    storage.verify.mockReset();
  });

  it("requires a learner key and only returns that learner's conversation list", async () => {
    const invalid = await GET(request("GET", undefined, {}));
    expect(invalid.status).toBe(400);

    storage.get.mockResolvedValueOnce([conversation]);
    const valid = await GET(request("GET"));
    expect(valid.status).toBe(200);
    await expect(valid.json()).resolves.toEqual({ conversations: [conversation] });
    expect(storage.get).toHaveBeenCalledWith(studentKey);
  });

  it("validates and saves a learner-scoped conversation", async () => {
    const response = await POST(request("POST", { conversation }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ conversation });
    expect(storage.save).toHaveBeenCalledWith(studentKey, conversation);
    expect(storage.verify).toHaveBeenCalledWith(conversation);
  });

  it("rejects malformed or oversized conversation payloads", async () => {
    const invalid = await POST(request("POST", { conversation: { ...conversation, teacher: "unknown" } }));
    expect(invalid.status).toBe(400);

    const oversized = new Request("http://localhost/api/classroom/conversations", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "content-length": "70000",
        "x-eli5-student-key": studentKey,
      },
      body: JSON.stringify({ conversation }),
    });
    expect((await POST(oversized)).status).toBe(400);
    expect(storage.save).not.toHaveBeenCalled();
  });

  it("supports deleting a single conversation or all history", async () => {
    const single = await DELETE(request("DELETE", { id: conversation.id }));
    expect(single.status).toBe(200);
    expect(storage.remove).toHaveBeenCalledWith(studentKey, conversation.id);

    const all = await DELETE(request("DELETE", { all: true }));
    expect(all.status).toBe(200);
    expect(storage.removeAll).toHaveBeenCalledWith(studentKey);
  });
});
