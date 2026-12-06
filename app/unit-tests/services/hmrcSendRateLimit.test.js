// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/hmrcSendRateLimit.test.js

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { sendToHmrc, rateLimitWaitMs, HMRC_RATE_LIMIT_BACKOFF_MS } from "@app/services/hmrcApi.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

vi.mock("@app/data/dynamoDbHmrcApiRequestRepository.js", () => ({
  putHmrcApiRequest: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@app/data/dynamoDbIntegrationCallRepository.js", () => ({
  putIntegrationCall: vi.fn().mockResolvedValue(undefined),
}));

const SIMULATOR_URL = "http://localhost:9000/individuals/self-assessment/AA123456A/balance-and-transactions";

function answer(status, headers = {}) {
  return { ok: status < 400, status, json: () => Promise.resolve({}), headers: new Headers(headers) };
}

describe("rateLimitWaitMs", () => {
  it("waits the Retry-After seconds HMRC gives", () => {
    expect(rateLimitWaitMs("2")).toBe(2000);
    expect(rateLimitWaitMs("0")).toBe(0);
  });

  it("waits until a Retry-After date", () => {
    const now = Date.parse("2026-12-06T10:00:00Z");
    expect(rateLimitWaitMs("Sun, 06 Dec 2026 10:00:03 GMT", now)).toBe(3000);
  });

  it("waits the short backoff when there is no Retry-After or it cannot be read", () => {
    expect(rateLimitWaitMs(null)).toBe(HMRC_RATE_LIMIT_BACKOFF_MS);
    expect(rateLimitWaitMs("")).toBe(HMRC_RATE_LIMIT_BACKOFF_MS);
    expect(rateLimitWaitMs("soon")).toBe(HMRC_RATE_LIMIT_BACKOFF_MS);
  });

  it("does not retry when HMRC asks for a longer wait than a request can hold", () => {
    expect(rateLimitWaitMs("60")).toBeNull();
  });
});

describe("sendToHmrc after a 429", () => {
  let mockFetch;

  beforeEach(() => {
    vi.useFakeTimers();
    mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("waits for the Retry-After, then sends once more and answers the second response", async () => {
    mockFetch.mockResolvedValueOnce(answer(429, { "Retry-After": "2" })).mockResolvedValueOnce(answer(200));

    const sent = sendToHmrc(SIMULATOR_URL, { method: "GET", headers: {} });
    await vi.advanceTimersByTimeAsync(1999);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    expect((await sent).status).toBe(200);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("waits the short backoff when the 429 has no Retry-After", async () => {
    mockFetch.mockResolvedValueOnce(answer(429)).mockResolvedValueOnce(answer(200));

    const sent = sendToHmrc(SIMULATOR_URL, { method: "GET", headers: {} });
    await vi.advanceTimersByTimeAsync(HMRC_RATE_LIMIT_BACKOFF_MS - 1);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    expect((await sent).status).toBe(200);
  });

  it("retries once only, and answers a second 429 as it came", async () => {
    mockFetch.mockResolvedValue(answer(429));

    const sent = sendToHmrc(SIMULATOR_URL, { method: "GET", headers: {} });
    await vi.advanceTimersByTimeAsync(HMRC_RATE_LIMIT_BACKOFF_MS * 10);

    expect((await sent).status).toBe(429);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("answers the 429 at once when its Retry-After is too long to wait", async () => {
    mockFetch.mockResolvedValue(answer(429, { "Retry-After": "120" }));

    expect((await sendToHmrc(SIMULATOR_URL, { method: "GET", headers: {} })).status).toBe(429);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("sends any other answer once", async () => {
    mockFetch.mockResolvedValue(answer(503));

    expect((await sendToHmrc(SIMULATOR_URL, { method: "GET", headers: {} })).status).toBe(503);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
