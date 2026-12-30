import { z } from "zod";
import {
  buildLearningProfile,
  deleteLearningDocument,
  getLearningDocument,
  getLearningAttempts,
  saveLearningAttempt,
} from "../../lib/learning-store";

const studentKeySchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const attemptSchema = z.object({
  studentName: z.string().trim().min(1).max(60),
  topic: z.string().trim().min(1).max(120),
  score: z.number().int().min(0).max(10),
  teacherId: z.enum(["professor", "parent", "villain", "coach"]),
  attemptType: z.enum(["lesson", "reteach"]),
  conceptIds: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  understoodConceptIds: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  misunderstoodConceptIds: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  conceptTitles: z.record(z.string(), z.string().trim().min(1).max(100)).optional(),
  completionKey: z.string().trim().min(1).max(160).optional(),
}).strict();

function getStudentKey(request: Request) {
  const parsed = studentKeySchema.safeParse(
    request.headers.get("x-eli5-student-key")?.trim(),
  );
  return parsed.success ? parsed.data : null;
}

function noStoreResponse(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(request: Request) {
  const studentKey = getStudentKey(request);
  if (!studentKey) return noStoreResponse({ error: "Invalid learning student key." }, 400);

  try {
    const document = await getLearningDocument(studentKey);
    const attempts = await getLearningAttempts(
      studentKey,
      document?.attempts ?? [],
      document?.studentName ?? null,
    );
    if (!document && attempts.length === 0) return noStoreResponse({ profile: null });
    return noStoreResponse({
      profile: buildLearningProfile(
        studentKey,
        attempts,
        document?.conceptProgress ?? [],
        document?.updatedAt ?? new Date().toISOString(),
        document?.gamification,
        document?.studentName ?? null,
      ),
    });
  } catch (error) {
    console.error("Learning profile load failed:", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return noStoreResponse({ error: "Learning history is temporarily unavailable." }, 503);
  }
}

export async function POST(request: Request) {
  const studentKey = getStudentKey(request);
  if (!studentKey) return noStoreResponse({ error: "Invalid learning student key." }, 400);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return noStoreResponse({ error: "Invalid learning attempt." }, 400);
  }

  const parsed = attemptSchema.safeParse(body);
  if (!parsed.success) {
    return noStoreResponse({ error: "Learning attempt details are invalid." }, 400);
  }
  if (!parsed.data.completionKey) {
    return noStoreResponse({ error: "A unique lesson completion key is required." }, 400);
  }

  try {
    const profile = await saveLearningAttempt(
      studentKey,
      {
        topic: parsed.data.topic,
        score: parsed.data.score,
        teacherId: parsed.data.teacherId,
        attemptType: parsed.data.attemptType,
        conceptIds: [
          ...(parsed.data.understoodConceptIds ?? parsed.data.conceptIds ?? []),
          ...(parsed.data.misunderstoodConceptIds ?? []),
        ],
        completionKey: parsed.data.completionKey,
      },
      parsed.data.understoodConceptIds ?? parsed.data.conceptIds ?? [],
      parsed.data.misunderstoodConceptIds ?? [],
      parsed.data.conceptTitles ?? {},
      parsed.data.studentName,
    );
    return noStoreResponse({ profile });
  } catch (error) {
    console.error("Learning attempt save failed:", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return noStoreResponse({ error: "Learning progress could not be saved." }, 503);
  }
}

export async function DELETE(request: Request) {
  const studentKey = getStudentKey(request);
  if (!studentKey) return noStoreResponse({ error: "Invalid learning student key." }, 400);

  try {
    await deleteLearningDocument(studentKey);
    return noStoreResponse({ deleted: true });
  } catch (error) {
    console.error("Learning profile delete failed:", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return noStoreResponse({ error: "Learning history could not be deleted." }, 503);
  }
}
