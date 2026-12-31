import { z } from "zod";
import {
  RevisionCardSchema,
  RevisionCardProgressSchema,
  TeacherIdSchema,
} from "../../lib/ai-schemas";
import {
  addRevisionCards,
  getRevisionCards,
  prioritizeRevisionCards,
  reviewRevisionCard,
} from "../../lib/learning-store";

const studentKeySchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const requestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add"),
    sourceKey: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    teacherId: TeacherIdSchema,
    cards: z.array(RevisionCardSchema).min(1).max(8),
  }).strict(),
  z.object({
    action: z.literal("review"),
    cardId: z.string().regex(/^[a-f0-9]{32}$/),
    rating: z.enum(["known", "again"]),
  }).strict(),
  z.object({
    action: z.literal("prioritize"),
    topic: z.string().trim().min(1).max(120),
    conceptIds: z.array(z.string().trim().min(1).max(80)).min(1).max(5),
  }).strict(),
]);

function getStudentKey(request: Request) {
  const parsed = studentKeySchema.safeParse(
    request.headers.get("x-eli5-student-key")?.trim(),
  );
  return parsed.success ? parsed.data : null;
}

function response(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  const studentKey = getStudentKey(request);
  if (!studentKey) return response({ error: "Invalid learning student key." }, 400);

  try {
    const cards = await getRevisionCards(studentKey);
    const validatedCards = z.array(RevisionCardProgressSchema).safeParse(cards);
    if (!validatedCards.success) {
      console.error("Saved revision cards failed validation.");
      return response({ error: "Saved revision cards could not be read safely." }, 503);
    }
    return response({ cards: validatedCards.data });
  } catch (error) {
    console.error("Revision cards load failed:", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return response({ error: "Revision cards are temporarily unavailable." }, 503);
  }
}

export async function POST(request: Request) {
  const studentKey = getStudentKey(request);
  if (!studentKey) return response({ error: "Invalid learning student key." }, 400);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return response({ error: "Revision card details are invalid." }, 400);
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return response({ error: "Revision card details are invalid." }, 400);

  try {
    const cards = parsed.data.action === "add"
      ? await addRevisionCards(
          studentKey,
          parsed.data.sourceKey,
          parsed.data.teacherId,
          parsed.data.cards,
        )
      : parsed.data.action === "review"
        ? await reviewRevisionCard(studentKey, parsed.data.cardId, parsed.data.rating)
        : await prioritizeRevisionCards(
            studentKey,
            parsed.data.topic,
            parsed.data.conceptIds,
          );
    if (!cards) return response({ error: "That revision card is no longer available." }, 404);
    const validatedCards = z.array(RevisionCardProgressSchema).safeParse(cards);
    if (!validatedCards.success) {
      console.error("Updated revision cards failed validation.");
      return response({ error: "Revision progress could not be saved safely." }, 503);
    }
    return response({ cards: validatedCards.data });
  } catch (error) {
    console.error("Revision progress save failed:", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return response({ error: "Revision progress could not be saved." }, 503);
  }
}
