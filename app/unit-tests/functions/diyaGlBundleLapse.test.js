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

const { getBundlesByHashedSub, listHoldersExpiredBetween } = await import("@app/data/dynamoDbBundleRepository.js");
const { setOwnerBooksRetention } = await import("@app/data/s3DiyaGlRepository.js");
const { listClientsByHashedSub } = await import("@app/data/dynamoDbPracticeClientRepository.js");
const { ingestHandler, endedResidentBundle, SWEEP_LOOKBACK_MS } = await import("@app/functions/diyaGl/diyaGlBundleLapse.js");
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
        streamRecord("INSERT", null, bundle({})),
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

  test("lapses every client's books when a practice's Resident Tax Agent bundle is removed", async () => {
    listClientsByHashedSub.mockResolvedValue([{ clientId: "client-1" }, { clientId: "client-2" }]);

    await ingestHandler({ Records: [streamRecord("REMOVE", bundle({ bundleId: "resident-tax-agent" }), null)] });

    expectLapsed(`${HASHED_SUB}/clients/client-1`);
    expectLapsed(`${HASHED_SUB}/clients/client-2`);
    expect(setOwnerBooksRetention).not.toHaveBeenCalledWith(HASHED_SUB, expect.anything(), expect.anything());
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

  test("endedResidentBundle names the holder and bundle of a removed active bundle", () => {
    expect(endedResidentBundle(streamRecord("REMOVE", bundle({}), null))).toEqual({ hashedSub: HASHED_SUB, bundleId: "resident-pro" });
  });
});
