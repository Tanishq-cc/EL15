import "server-only";

import { createHash } from "node:crypto";
import { MongoClient, type Collection } from "mongodb";

const requestsPerMinute = 15;
const windowMilliseconds = 60_000;
const localBuckets = new Map<string, { count: number; resetsAt: number }>();

type RateLimitDocument = {
  _id: string;
  timestamps: number[];
  expiresAt: Date;
  allowed: boolean;
};

let sharedCollection: Promise<Collection<RateLimitDocument>> | undefined;

export class RateLimitStoreUnavailableError extends Error {
  constructor(readonly reason: "not_configured" | "database_error" = "database_error") {
    super("The shared rate-limit store is unavailable.");
    this.name = "RateLimitStoreUnavailableError";
  }
}

function getSharedCollection() {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) return undefined;

  sharedCollection ??= (async () => {
    const client = new MongoClient(uri, {
      connectTimeoutMS: 5_000,
      serverSelectionTimeoutMS: 5_000,
      maxPoolSize: 10,
    });
    await client.connect();
    const collection = client
      .db(process.env.MONGODB_DB?.trim() || "eli5_angry")
      .collection<RateLimitDocument>("ai_rate_limits");
    await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    return collection;
  })().catch((error: unknown) => {
    sharedCollection = undefined;
    throw error;
  });

  return sharedCollection;
}

function getRequestIdentifier(request: Request, scope: "ai" | "voice") {
  const forwardedIp = request.headers
    .get("x-forwarded-for")
    ?.split(",")[0]
    .trim();
  const ip = request.headers.get("x-real-ip")?.trim() || forwardedIp || "unknown";
  return createHash("sha256").update(`${scope}:${ip}`).digest("hex");
}

function allowInMemoryRequest(identifier: string) {
  const now = Date.now();
  const current = localBuckets.get(identifier);
  if (!current || current.resetsAt <= now) {
    localBuckets.set(identifier, { count: 1, resetsAt: now + windowMilliseconds });
    return true;
  }

  if (current.count >= requestsPerMinute) return false;
  current.count += 1;
  return true;
}

async function allowMongoRequest(
  collection: Collection<RateLimitDocument>,
  identifier: string,
) {
  const now = Date.now();
  const cutoff = now - windowMilliseconds;
  const updated = await collection.findOneAndUpdate(
    { _id: identifier },
    [
      {
        $set: {
          timestamps: {
            $filter: {
              input: { $ifNull: ["$timestamps", []] },
              as: "timestamp",
              cond: { $gt: ["$$timestamp", cutoff] },
            },
          },
          expiresAt: { $literal: new Date(now + windowMilliseconds) },
        },
      },
      {
        $set: {
          allowed: { $lt: [{ $size: "$timestamps" }, requestsPerMinute] },
        },
      },
      {
        $set: {
          timestamps: {
            $cond: [
              "$allowed",
              { $concatArrays: ["$timestamps", [{ $literal: now }]] },
              "$timestamps",
            ],
          },
        },
      },
    ],
    { upsert: true, returnDocument: "after", includeResultMetadata: false },
  );

  if (!updated) throw new RateLimitStoreUnavailableError();
  return updated.allowed;
}

async function checkScopedRateLimit(request: Request, scope: "ai" | "voice") {
  const identifier = getRequestIdentifier(request, scope);
  const collection = getSharedCollection();

  if (collection) {
    try {
      return await allowMongoRequest(await collection, identifier);
    } catch (error) {
      const name = error instanceof Error ? error.name : "UnknownError";
      const code = typeof error === "object" && error !== null && "code" in error
        && typeof error.code === "number"
        ? error.code
        : undefined;
      console.error("MongoDB request rate-limit failed:", { scope, name, code });
      throw new RateLimitStoreUnavailableError("database_error");
    }
  }

  if (process.env.NODE_ENV === "production") {
    throw new RateLimitStoreUnavailableError("not_configured");
  }

  if (localBuckets.size > 1_000) {
    const now = Date.now();
    for (const [key, bucket] of localBuckets) {
      if (bucket.resetsAt <= now) localBuckets.delete(key);
    }
  }

  return allowInMemoryRequest(identifier);
}

export function checkAiRateLimit(request: Request) {
  return checkScopedRateLimit(request, "ai");
}

export function checkVoiceRateLimit(request: Request) {
  return checkScopedRateLimit(request, "voice");
}
