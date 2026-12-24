// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/companiesHousePublicDeadlines.test.js

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const mockEmitMetric = vi.fn();
vi.mock("@app/lib/emfMetrics.js", () => ({ emitMetric: (...args) => mockEmitMetric(...args) }));
vi.mock("@app/services/subHasher.js", () => ({ hashSub: (sub) => `hashed_${sub}` }));
const mockIncrementRateCounter = vi.fn();
vi.mock("@app/data/dynamoDbSecurityStateRepository.js", () => ({
  incrementRateCounter: (...args) => mockIncrementRateCounter(...args),
  getCachedValue: vi.fn().mockResolvedValue(null),
  putCachedValue: vi.fn(),
}));
const mockHttpGet = vi.fn();
vi.mock("@app/services/companiesHouseApi.js", async (importOriginal) => ({
  ...(await importOriginal()),
  companiesHouseHttpGet: (...args) => mockHttpGet(...args),
}));

const { anonymousMcpLookupRefusal, lookupRefusal } = await import("@app/services/companiesHouseLookupLimit.js");
const { FOUND_CACHE_SECONDS, PUBLIC_BUDGET_SPENT_METRIC, lookUpCompanyDeadlines, resetFoundAnswers } =
  await import("@app/services/companiesHousePublicDeadlines.js");

function profileOf(companyNumber) {
  return { ok: true, status: 200, headers: {}, data: { company_number: companyNumber, company_name: "EXAMPLE LIMITED" } };
}

describe("lookUpCompanyDeadlines", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("SECURITY_STATE_DYNAMODB_TABLE_NAME", "test-security-state");
    resetFoundAnswers();
    mockEmitMetric.mockReset();
    mockIncrementRateCounter.mockReset().mockResolvedValue(1);
    mockHttpGet.mockReset().mockImplementation(async (endpoint) => profileOf(endpoint.split("/").pop()));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  test("charges one call to the budget of all public lookups", async () => {
    expect((await lookUpCompanyDeadlines("00000008")).data.companyName).toBe("EXAMPLE LIMITED");
    expect(mockIncrementRateCounter).toHaveBeenCalledTimes(1);
    expect(mockIncrementRateCounter).toHaveBeenCalledWith(expect.objectContaining({ identifier: "all-public-lookups", hits: 1 }));
  });

  test("answers a company found in the last ten minutes with no call and no charge, for the time that is left", async () => {
    const first = await lookUpCompanyDeadlines("00000008");
    expect(first.maxAgeSeconds).toBe(FOUND_CACHE_SECONDS);
    vi.advanceTimersByTime(200_000);

    const second = await lookUpCompanyDeadlines("8");

    expect(second).toEqual({ outcome: "found", data: first.data, maxAgeSeconds: FOUND_CACHE_SECONDS - 200 });
    expect(mockHttpGet).toHaveBeenCalledTimes(1);
    expect(mockIncrementRateCounter).toHaveBeenCalledTimes(1);
  });

  test("reads the company again after ten minutes", async () => {
    await lookUpCompanyDeadlines("00000008");
    vi.advanceTimersByTime(FOUND_CACHE_SECONDS * 1000);
    await lookUpCompanyDeadlines("00000008");
    expect(mockHttpGet).toHaveBeenCalledTimes(2);
  });

  test("keeps no answer for a company that is not found", async () => {
    mockHttpGet.mockResolvedValueOnce({ ok: false, status: 404, headers: {}, data: {} });
    expect((await lookUpCompanyDeadlines("00000008")).outcome).toBe("not_found");
    expect((await lookUpCompanyDeadlines("00000008")).outcome).toBe("found");
  });

  test("refuses with one sentence, and calls nothing, once the budget is spent", async () => {
    mockIncrementRateCounter.mockResolvedValue(101);
    const refused = await lookUpCompanyDeadlines("00000008");
    expect(refused).toMatchObject({
      outcome: "refused",
      message: "Companies House lookups are busy. Try again in a few minutes.",
      refusal: { reason: "budget_spent" },
    });
    expect(mockHttpGet).not.toHaveBeenCalled();
  });
  test("refuses an MCP call with no sign-in past its 40 with the same sentence and counts the budget spent", async () => {
    const counters = {};
    mockIncrementRateCounter.mockImplementation(async ({ identifier, hits }) => {
      counters[identifier] = (counters[identifier] ?? 0) + hits;
      return counters[identifier];
    });
    for (let company = 1; company <= 40; company += 1) {
      expect((await lookUpCompanyDeadlines(String(company), anonymousMcpLookupRefusal)).outcome).toBe("found");
    }
    expect(mockEmitMetric).not.toHaveBeenCalledWith(expect.objectContaining({ metricName: PUBLIC_BUDGET_SPENT_METRIC }));

    expect(await lookUpCompanyDeadlines("41", anonymousMcpLookupRefusal)).toMatchObject({
      outcome: "refused",
      message: "Companies House lookups are busy. Try again in a few minutes.",
    });
    expect(mockEmitMetric).toHaveBeenCalledWith(expect.objectContaining({ metricName: PUBLIC_BUDGET_SPENT_METRIC }));
    expect((await lookUpCompanyDeadlines("41")).outcome).toBe("found");
  });

  test("charges a signed-in lookup to the account and to all signed-in lookups, and never to the public budget", async () => {
    await lookUpCompanyDeadlines("00000008", (calls) => lookupRefusal("user-1", calls));
    expect(mockIncrementRateCounter.mock.calls.map(([{ identifier }]) => identifier)).toEqual(["hashed_user-1", "all-signed-in-lookups"]);
  });
});
