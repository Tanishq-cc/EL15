import { z } from "zod";
import { AiServiceError, verifyClassroomConversationContext } from "../../../lib/ai";
import { ClassroomConversationSchema } from "../../../lib/ai-schemas";
import {
  deleteAllClassroomConversations,
  deleteClassroomConversation,
  getClassroomConversations,
  saveClassroomConversation,
} from "../../../lib/learning-store";

const studentKeySchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const saveRequestSchema = z.object({
  conversation: ClassroomConversationSchema,
}).strict();
const deleteRequestSchema = z.union([
  z.object({ id: z.string().uuid() }).strict(),
  z.object({ all: z.literal(true) }).strict(),
]);
const maximumRequestBytes = 64 * 1024;

function getStudentKey(request: Request) {
  const parsed = studentKeySchema.safeParse(
    request.headers.get("x-eli5-student-key")?.trim(),
  );
  return parsed.success ? parsed.data : null;
}

function response(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function readJson(request: Request): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) {
    throw new Error("Send conversation details as JSON.");
  }
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && (!/^\d+$/.test(contentLength) || Number(contentLength) > maximumRequestBytes)) {
    throw new Error("The conversation request is too large.");
  }

  const reader = request.body?.getReader();
  if (!reader) throw new Error("The conversation request is missing.");
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    byteLength += value.byteLength;
    if (byteLength > maximumRequestBytes) {
      await reader.cancel();
      throw new Error("The conversation request is too large.");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error("The conversation request is invalid.");
  }
}

export async function GET(request: Request) {
  const studentKey = getStudentKey(request);
  if (!studentKey) return response({ error: "Invalid learner profile." }, 400);

  try {
    return response({ conversations: await getClassroomConversations(studentKey) });
  } catch (error) {
    console.error("Classroom conversations load failed:", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return response({ error: "Saved conversations are temporarily unavailable." }, 503);
  }
}

export async function POST(request: Request) {
  const studentKey = getStudentKey(request);
  if (!studentKey) return response({ error: "Invalid learner profile." }, 400);

  let body: unknown;
  try {
    body = await readJson(request);
  } catch (error) {
    return response({
      error: error instanceof Error ? error.message : "The conversation request is invalid.",
    }, 400);
  }
  const parsed = saveRequestSchema.safeParse(body);
  if (!parsed.success) return response({ error: "Conversation details are invalid." }, 400);
  try {
    verifyClassroomConversationContext(parsed.data.conversation);
  } catch (error) {
    if (error instanceof AiServiceError) {
      return response({ error: "The conversation's lesson context is invalid or expired." }, 400);
    }
    console.error("Classroom lesson context verification failed:", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return response({ error: "Conversation context could not be verified." }, 503);
  }

  try {
    const conversation = await saveClassroomConversation(
      studentKey,
      parsed.data.conversation,
    );
    return response({ conversation });
  } catch (error) {
    console.error("Classroom conversation save failed:", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return response({ error: "The conversation could not be saved." }, 503);
  }
}

export async function DELETE(request: Request) {
  const studentKey = getStudentKey(request);
  if (!studentKey) return response({ error: "Invalid learner profile." }, 400);

  let body: unknown;
  try {
    body = await readJson(request);
  } catch (error) {
    return response({
      error: error instanceof Error ? error.message : "The delete request is invalid.",
    }, 400);
  }
  const parsed = deleteRequestSchema.safeParse(body);
  if (!parsed.success) return response({ error: "Choose a valid conversation to delete." }, 400);

  try {
    if ("all" in parsed.data) {
      return response({ deleted: await deleteAllClassroomConversations(studentKey) });
    }
    return response({
      deleted: await deleteClassroomConversation(studentKey, parsed.data.id),
    });
  } catch (error) {
    console.error("Classroom conversation delete failed:", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return response({ error: "The conversation could not be deleted." }, 503);
  }
}
