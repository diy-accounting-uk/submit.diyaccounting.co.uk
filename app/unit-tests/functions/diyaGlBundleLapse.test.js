// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, beforeEach, vi } from "vitest";
import { marshall } from "@aws-sdk/util-dynamodb";

vi.mock("@app/data/dynamoDbBundleRepository.js", () => ({
  getBundlesByHashedSub: vi.fn(),
  listHoldersExpiredBetween: vi.fn(),
  getUserBundles: vi.fn(),
}));
vi.mock("@app/data/s3DiyaGlRepository.js", () => ({ setOwnerBooksRetention: vi.fn() }));
vi.mock("@app/data/dynamoDbPracticeClientRepository.js", () => ({ listClientsByHashedSub: vi.fn(), getClient: vi.fn() }));

// An in-memory bucket for the repository's own setOwnerBooksRetention: key to { body, tagging }.
const bucketObjects = new Map();
vi.mock("@aws-sdk/client-s3", () => {
  function command(kind) {
    return class {
      constructor(input) {
        this.input = input;
        this.kind = kind;
      }
    };
  }
  class S3Client {
    async send({ kind, input }) {
      if (kind === "list" && input.Delimiter === "/") {
        const prefixes = new Set(
          [...bucketObjects.keys()]
            .filter((key) => key.startsWith(input.Prefix))
            .map((key) => key.slice(0, key.indexOf("/", input.Prefix.length) + 1)),
        );
        return { CommonPrefixes: [...prefixes].map((prefix) => ({ Prefix: prefix })) };
      }
      if (kind === "list")
        return { Contents: [...bucketObjects.keys()].filter((key) => key.startsWith(input.Prefix)).map((key) => ({ Key: key })) };
      if (kind === "get") {
        const object = bucketObjects.get(input.Key);
        return { ETag: '"etag"', Body: { transformToString: async () => object.body } };
      }
      if (kind === "copy") {
        bucketObjects.get(input.Key).tagging = input.Tagging;
        return { CopyObjectResult: { ETag: '"etag"' } };
      }
      if (kind === "put") {
        bucketObjects.set(input.Key, { body: input.Body, tagging: input.Tagging });
        return { ETag: '"etag"' };
      }
      throw new Error(`Unexpected command in test: ${kind}`);
    }
  }
  return {
    S3Client,
    ListObjectsV2Command: command("list"),
    GetObjectCommand: command("get"),
    CopyObjectCommand: command("copy"),
    PutObjectCommand: command("put"),
  };
});

const { getBundlesByHashedSub, listHoldersExpiredBetween } = await import("@app/data/dynamoDbBundleRepository.js");
const { setOwnerBooksRetention } = await import("@app/data/s3DiyaGlRepository.js");
const { listClientsByHashedSub } = await import("@app/data/dynamoDbPracticeClientRepository.js");
const repository = await vi.importActual("@app/data/s3DiyaGlRepository.js");
const { ingestHandler, endedResidentBundle, startedResidentBundle, SWEEP_LOOKBACK_MS } =
  await import("@app/functions/diyaGl/diyaGlBundleLapse.js");
const { SANDBOX_RETENTION_MS } = await import("@app/services/diyaGlEntitlement.js");

const HASHED_SUB = "hashed-holder";
const FUTURE = "2099-01-01T00:00:00.000Z";
const PAST = "2001-01-01T00:00:00.000Z";

function bundle(fields) {
  return { hashedSub: HASHED_SUB, bundleId: "resident-pro", subscriptionStatus: "active", expiry: FUTURE, ...fields };
}

function passBundle(fields) {
  const { subscriptionStatus: _subscriptionStatus, ...withoutStatus } = bundle(fields);
  return withoutStatus;
}

function streamRecord(eventName, oldImage, newImage, sequenceNumber = "1") {
  return {
    eventName,
    eventSource: "aws:dynamodb",
    dynamodb: {
      SequenceNumber: sequenceNumber,
      ...(oldImage ? { OldImage: marshall(oldImage) } : {}),
      ...(newImage ? { NewImage: marshall(newImage) } : {}),
    },
  };
}

function expectLapsed(ownerPrefix) {
  expect(setOwnerBooksRetention).toHaveBeenCalledWith(ownerPrefix, "sandbox", { expiresAt: expect.any(String) });
  const { expiresAt } = setOwnerBooksRetention.mock.calls.find(([prefix]) => prefix === ownerPrefix)[2];
  expect(Math.abs(Date.parse(expiresAt) - (Date.now() + SANDBOX_RETENTION_MS))).toBeLessThan(60_000);
}

describe("diyaGlBundleLapse", () => {
  beforeEach(() => {
    getBundlesByHashedSub.mockReset().mockResolvedValue([]);
    listHoldersExpiredBetween.mockReset().mockResolvedValue([]);
    setOwnerBooksRetention.mockReset().mockResolvedValue([{ bookId: "book-1", objectCount: 2 }]);
    listClientsByHashedSub.mockReset().mockResolvedValue([]);
  });

  test("lapses the holder's books when an active Resident Pro bundle is removed", async () => {
    const result = await ingestHandler({ Records: [streamRecord("REMOVE", bundle({}), null)] });

    expect(result).toEqual({ batchItemFailures: [] });
    expect(getBundlesByHashedSub).toHaveBeenCalledWith(HASHED_SUB);
    expectLapsed(HASHED_SUB);
  });

  test("lapses the holder's books when the bundle's status stops being active", async () => {
    await ingestHandler({ Records: [streamRecord("MODIFY", bundle({}), bundle({ subscriptionStatus: "unpaid" }))] });

    expectLapsed(HASHED_SUB);
  });

  test("lapses the holder's books when the bundle's expiry is set in the past", async () => {
    await ingestHandler({ Records: [streamRecord("MODIFY", bundle({}), bundle({ expiry: PAST }))] });

    expectLapsed(HASHED_SUB);
  });

  test("lapses the holder's books when a Resident Pro bundle from a pass is removed", async () => {
    await ingestHandler({ Records: [streamRecord("REMOVE", passBundle({}), null)] });

    expectLapsed(HASHED_SUB);
  });

  test("keeps the books of a holder whose remaining Resident Pro bundle came from a pass", async () => {
    getBundlesByHashedSub.mockResolvedValue([passBundle({ bundleId: "resident-pro-comp" })]);

    await ingestHandler({ Records: [streamRecord("MODIFY", bundle({}), bundle({ subscriptionStatus: "past_due" }))] });

    expect(setOwnerBooksRetention).not.toHaveBeenCalled();
  });

  test("reads nothing for a change that leaves the bundle active, such as a token spent", async () => {
    await ingestHandler({ Records: [streamRecord("MODIFY", bundle({ tokens: 3 }), bundle({ tokens: 2 }))] });

    expect(getBundlesByHashedSub).not.toHaveBeenCalled();
    expect(setOwnerBooksRetention).not.toHaveBeenCalled();
  });

  test("reads nothing for a bundle that grants no resident tier, or one that was not active before", async () => {
    await ingestHandler({
      Records: [
        streamRecord("REMOVE", bundle({ bundleId: "day-guest" }), null),
        streamRecord("REMOVE", bundle({ subscriptionStatus: "canceled" }), null),
      ],
    });

    expect(getBundlesByHashedSub).not.toHaveBeenCalled();
    expect(setOwnerBooksRetention).not.toHaveBeenCalled();
  });

  test("keeps the books of a holder who still holds an active Resident Pro bundle", async () => {
    getBundlesByHashedSub.mockResolvedValue([bundle({})]);

    await ingestHandler({ Records: [streamRecord("MODIFY", bundle({}), bundle({ subscriptionStatus: "past_due" }))] });

    expect(setOwnerBooksRetention).not.toHaveBeenCalled();
  });

  test("lapses the holder's own books and every client's books when a practice's Resident Tax Agent bundle is removed", async () => {
    listClientsByHashedSub.mockResolvedValue([{ clientId: "client-1" }, { clientId: "client-2" }]);

    await ingestHandler({ Records: [streamRecord("REMOVE", bundle({ bundleId: "resident-tax-agent" }), null)] });

    expectLapsed(HASHED_SUB);
    expectLapsed(`${HASHED_SUB}/clients/client-1`);
    expectLapsed(`${HASHED_SUB}/clients/client-2`);
  });

  test("lapses the holder's own books and every client's books when a Resident Tax Agent pass is removed", async () => {
    listClientsByHashedSub.mockResolvedValue([{ clientId: "client-1" }]);

    const result = await ingestHandler({ Records: [streamRecord("REMOVE", passBundle({ bundleId: "resident-tax-agent" }), null)] });

    expect(result).toEqual({ batchItemFailures: [] });
    expectLapsed(HASHED_SUB);
    expectLapsed(`${HASHED_SUB}/clients/client-1`);
  });

  test("lapses the holder's own books and every client's books when a resident-pro-comp bundle is removed", async () => {
    listClientsByHashedSub.mockResolvedValue([{ clientId: "client-1" }]);

    await ingestHandler({ Records: [streamRecord("REMOVE", passBundle({ bundleId: "resident-pro-comp" }), null)] });

    expectLapsed(HASHED_SUB);
    expectLapsed(`${HASHED_SUB}/clients/client-1`);
  });

  test("keeps every book when a resident-pro-comp bundle is removed and a Resident Tax Agent bundle remains", async () => {
    getBundlesByHashedSub.mockResolvedValue([bundle({ bundleId: "resident-tax-agent" })]);
    listClientsByHashedSub.mockResolvedValue([{ clientId: "client-1" }]);

    await ingestHandler({ Records: [streamRecord("REMOVE", passBundle({ bundleId: "resident-pro-comp" }), null)] });

    expect(setOwnerBooksRetention).not.toHaveBeenCalled();
  });

  test("a granted resident-pro-comp bundle restores the holder's own books and every client's books", async () => {
    listClientsByHashedSub.mockResolvedValue([{ clientId: "client-1" }]);

    await ingestHandler({ Records: [streamRecord("INSERT", null, passBundle({ bundleId: "resident-pro-comp" }))] });

    expect(setOwnerBooksRetention).toHaveBeenCalledWith(HASHED_SUB, "resident");
    expect(setOwnerBooksRetention).toHaveBeenCalledWith(`${HASHED_SUB}/clients/client-1`, "resident");
  });

  test("a holder who still has Resident Pro keeps their own books resident when Resident Tax Agent is removed", async () => {
    getBundlesByHashedSub.mockResolvedValue([bundle({ bundleId: "resident-pro" })]);
    listClientsByHashedSub.mockResolvedValue([{ clientId: "client-1" }]);

    await ingestHandler({ Records: [streamRecord("REMOVE", passBundle({ bundleId: "resident-tax-agent" }), null)] });

    expect(setOwnerBooksRetention).not.toHaveBeenCalledWith(HASHED_SUB, expect.anything(), expect.anything());
    expectLapsed(`${HASHED_SUB}/clients/client-1`);
  });

  test("reports the record that failed, so the stream retries it", async () => {
    setOwnerBooksRetention.mockRejectedValue(new Error("S3 down"));

    const result = await ingestHandler({ Records: [streamRecord("REMOVE", bundle({}), null, "42")] });

    expect(result).toEqual({ batchItemFailures: [{ itemIdentifier: "42" }] });
  });

  test("the hourly sweep lapses a holder whose Resident Pro bundle passed its expiry", async () => {
    listHoldersExpiredBetween.mockImplementation(async (bundleId) =>
      bundleId === "resident-pro" ? [{ hashedSub: HASHED_SUB, bundleId, expiry: PAST }] : [],
    );
    getBundlesByHashedSub.mockResolvedValue([bundle({ expiry: new Date(Date.now() - 60_000).toISOString() })]);
    const before = Date.now();

    const result = await ingestHandler({ source: "aws.events" });

    expect(result.swept).toEqual([{ hashedSub: HASHED_SUB, bundleId: "resident-pro", expiry: PAST, outcome: "lapsed" }]);
    expectLapsed(HASHED_SUB);
    const [, fromIso, toIso] = listHoldersExpiredBetween.mock.calls[0];
    expect(Date.parse(toIso) - Date.parse(fromIso)).toBe(SWEEP_LOOKBACK_MS);
    expect(Date.parse(toIso)).toBeGreaterThanOrEqual(before);
    expect(listHoldersExpiredBetween.mock.calls.map(([bundleId]) => bundleId)).toEqual(
      expect.arrayContaining(["resident-pro", "resident-tax-agent"]),
    );
  });

  test("a pass that grants Resident Pro restores the holder's sandbox book: metadata and tags read resident, no expiry", async () => {
    const bookId = "11111111-2222-4333-8444-555555555555";
    const bookPrefix = `users/${HASHED_SUB}/books/${bookId}/`;
    const sandboxMetadata = { bookId, retention: "sandbox", expiresAt: new Date(Date.now() + 86_400_000).toISOString(), latestVersion: 1 };
    bucketObjects.clear();
    bucketObjects.set(`${bookPrefix}metadata.json`, { body: JSON.stringify(sandboxMetadata), tagging: "retention=sandbox" });
    bucketObjects.set(`${bookPrefix}v1.zip`, { body: "zip", tagging: "retention=sandbox" });
    process.env.DIYA_GL_BUCKET_NAME = "test-diya-gl-bucket";
    repository._resetS3Client();
    setOwnerBooksRetention.mockImplementation(repository.setOwnerBooksRetention);

    const result = await ingestHandler({ Records: [streamRecord("INSERT", null, passBundle({ bundleId: "resident-pro" }))] });

    expect(result).toEqual({ batchItemFailures: [] });
    const metadata = JSON.parse(bucketObjects.get(`${bookPrefix}metadata.json`).body);
    expect(metadata.retention).toBe("resident");
    expect(metadata.expiresAt).toBeNull();
    expect(bucketObjects.get(`${bookPrefix}metadata.json`).tagging).toBe("retention=resident");
    expect(bucketObjects.get(`${bookPrefix}v1.zip`).tagging).toBe("retention=resident");
  });

  test("a token spent on a Resident Pro bundle from a pass moves no books", async () => {
    await ingestHandler({ Records: [streamRecord("MODIFY", passBundle({ tokens: 3 }), passBundle({ tokens: 2 }))] });

    expect(getBundlesByHashedSub).not.toHaveBeenCalled();
    expect(setOwnerBooksRetention).not.toHaveBeenCalled();
  });

  test("a redeemed Resident Tax Agent pass restores the holder's books and every client's books", async () => {
    listClientsByHashedSub.mockResolvedValue([{ clientId: "client-1" }]);

    await ingestHandler({ Records: [streamRecord("INSERT", null, passBundle({ bundleId: "resident-tax-agent" }))] });

    expect(setOwnerBooksRetention).toHaveBeenCalledWith(HASHED_SUB, "resident");
    expect(setOwnerBooksRetention).toHaveBeenCalledWith(`${HASHED_SUB}/clients/client-1`, "resident");
  });

  test("a bundle whose expiry moves forward restores the holder's books", async () => {
    await ingestHandler({ Records: [streamRecord("MODIFY", bundle({ expiry: PAST }), bundle({}))] });

    expect(setOwnerBooksRetention).toHaveBeenCalledWith(HASHED_SUB, "resident");
  });

  test("an inserted bundle that grants no resident tier, or is already expired, moves no books", async () => {
    await ingestHandler({
      Records: [
        streamRecord("INSERT", null, passBundle({ bundleId: "day-guest" })),
        streamRecord("INSERT", null, passBundle({ expiry: PAST })),
      ],
    });

    expect(setOwnerBooksRetention).not.toHaveBeenCalled();
  });

  test("startedResidentBundle names the holder and bundle of an inserted active bundle", () => {
    expect(startedResidentBundle(streamRecord("INSERT", null, passBundle({})))).toEqual({
      hashedSub: HASHED_SUB,
      bundleId: "resident-pro",
    });
    expect(startedResidentBundle(streamRecord("REMOVE", bundle({}), null))).toBeNull();
  });

  test("endedResidentBundle names the holder and bundle of a removed active bundle", () => {
    expect(endedResidentBundle(streamRecord("REMOVE", bundle({}), null))).toEqual({ hashedSub: HASHED_SUB, bundleId: "resident-pro" });
  });
});
