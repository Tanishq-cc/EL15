"use client";

import { z } from "zod";
import {
  ClassroomConversationSchema,
  type ClassroomConversation,
} from "./ai-schemas";
import { getLearningStudentKey } from "./learning-storage";

const conversationListSchema = z.object({
  conversations: z.array(ClassroomConversationSchema).max(20),
}).strict();
const savedConversationSchema = z.object({
  conversation: ClassroomConversationSchema,
}).strict();

async function conversationRequest(
  method: "GET" | "POST" | "DELETE",
  body?: unknown,
) {
  const studentKey = getLearningStudentKey();
  if (!studentKey) throw new Error("This browser could not access the active learner profile.");
  const response = await fetch("/api/classroom/conversations", {
    method,
    headers: {
      "Content-Type": "application/json",
      "x-eli5-student-key": studentKey,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: "no-store",
  });
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("Saved conversations returned an unreadable response.");
  }
  if (!response.ok) {
    const error = z.object({ error: z.string() }).safeParse(payload);
    throw new Error(error.success ? error.data.error : "Saved conversations are unavailable.");
  }
  return payload;
}

export async function getClassroomConversations() {
  const parsed = conversationListSchema.safeParse(
    await conversationRequest("GET"),
  );
  if (!parsed.success) throw new Error("Saved conversations returned an invalid response.");
  return parsed.data.conversations;
}

export async function saveClassroomConversation(conversation: ClassroomConversation) {
  const parsed = savedConversationSchema.safeParse(
    await conversationRequest("POST", { conversation }),
  );
  if (!parsed.success) throw new Error("The saved conversation response was invalid.");
  return parsed.data.conversation;
}

export async function deleteClassroomConversation(id: string) {
  await conversationRequest("DELETE", { id });
}

export async function deleteAllClassroomConversations() {
  await conversationRequest("DELETE", { all: true });
}
