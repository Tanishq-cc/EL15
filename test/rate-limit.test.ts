import { beforeEach, describe, expect, it, vi } from "vitest";

const mongo = vi.hoisted(() => ({
  collection: {
    createIndex: vi.fn(),
    findOneAndUpdate: vi.fn(),
  },
  constructor: vi.fn(),
  database: vi.fn(),
  collectionName: vi.fn(),
}));

vi.mock("mongodb", () => ({
  MongoClient: class {
    constructor(uri: string, options: Record<string, number>) {
      mongo.constructor(uri, options);
    }

    async connect() {
      return this;
    }

    db(name: string) {
      mongo.database(name);
      return {
        collection: (collectionName: string) => {
          mongo.collectionName(collectionName);
          return mongo.collection;
        },
      };
    }
  },
}));

import { checkAiRateLimit } from "../app/lib/rate-limit";

describe("MongoDB AI rate limiter", () => {
  beforeEach(() => {
    process.env.MONGODB_URI = "mongodb://test.invalid";
    process.env.MONGODB_DB = "eli5_test";
    mongo.collection.findOneAndUpdate
      .mockReset()
      .mockResolvedValueOnce({ allowed: true })
      .mockResolvedValueOnce({ allowed: false });
    mongo.collection.createIndex.mockReset();
    mongo.constructor.mockClear();
    mongo.database.mockClear();
    mongo.collectionName.mockClear();
  });

  it("uses an atomic rolling window in the shared collection", async () => {
    const request = new Request("https://example.test/api/explain", {
      headers: { "x-real-ip": "203.0.113.24" },
    });

    await expect(checkAiRateLimit(request)).resolves.toBe(true);
    await expect(checkAiRateLimit(request)).resolves.toBe(false);

    expect(mongo.collection.createIndex).toHaveBeenCalledWith(
      { expiresAt: 1 },
      { expireAfterSeconds: 0 },
    );
    expect(mongo.database).toHaveBeenCalledWith("eli5_test");
    expect(mongo.collectionName).toHaveBeenCalledWith("ai_rate_limits");
    expect(mongo.collection.findOneAndUpdate).toHaveBeenCalledTimes(2);
    const [filter, pipeline, options] =
      mongo.collection.findOneAndUpdate.mock.calls[0];
    expect(filter._id).toMatch(/^[a-f0-9]{64}$/);
    expect(pipeline).toHaveLength(3);
    expect(options).toMatchObject({
      upsert: true,
      returnDocument: "after",
      includeResultMetadata: false,
    });
  });
});
