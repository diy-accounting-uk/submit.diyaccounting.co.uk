// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/hmrcFiling.test.js
// The state of one filing across the deliveries of its message: what a retry makes of HMRC's answer, and
// what a delivery may send.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { context } from "@app/lib/logger.js";

const store = vi.hoisted(() => new Map());
vi.mock("@app/data/dynamoDbAsyncRequestRepository.js", () => ({
  getAsyncRequest: async (userId, requestId) => structuredClone(store.get(requestId) ?? null),
  putAsyncRequest: async (userId, requestId, status, data) => store.set(requestId, structuredClone({ status, data })),
}));

const { closeFiling, markFilingSent, openFiling, settleFilingAnswer } = await import("@app/services/hmrcFiling.js");

const MESSAGE = { userId: "user-1", requestId: "request-1", tableName: "async-requests", isLastTry: false };
const HMRC = "https://api.service.hmrc.gov.uk";
const refusal = (code) => ({ headers: {}, hmrcResponse: { ok: false, status: 400 }, hmrcResponseBody: { code } });

const inContext = (run) => context.run(new Map(), run);

beforeEach(() => store.clear());
afterEach(() => vi.restoreAllMocks());

describe("HMRC says that it already has what a create sends", () => {
  const CREATES = [
    ["RULE_DUPLICATE_PROPERTY_NAME", "/individuals/business/property/foreign/AB123456C/XAIS12345678910/details/2026-27"],
    ["RULE_DUPLICATE_ACCOUNT_NAME", "/individuals/savings-income/uk-accounts/AB123456C"],
    ["RULE_BENEFIT_TYPE_EXISTS", "/individuals/state-benefits/AB123456C/2025-26"],
  ];

  async function answerTo({ url, code, lostBefore }) {
    if (lostBefore) store.set("request-1", { status: "processing", data: { unanswered: [`POST ${url}`] } });
    await openFiling(MESSAGE);
    await markFilingSent("POST", url);
    const { hmrcResponse } = await settleFilingAnswer({ method: "POST", url, ...refusal(code) });
    closeFiling();
    return hmrcResponse.ok;
  }

  test.each(CREATES)("%s after a try with no answer reads as filed, and on a first try as a refusal", async (code, path) => {
    const url = `${HMRC}${path}`;
    expect(await inContext(() => answerTo({ url, code, lostBefore: true }))).toBe(true);
    expect(store.get("request-1").data.acceptance.filedByEarlierTry).toBe(true);
    store.clear();
    expect(await inContext(() => answerTo({ url, code, lostBefore: false }))).toBe(false);
  });

  test("a request that repeats a period is a refusal of the request, also after a try with no answer", async () => {
    const url = `${HMRC}/individuals/deductions/cis/AB123456C/amendments`;
    expect(await inContext(() => answerTo({ url, code: "RULE_DUPLICATE_PERIOD", lostBefore: true }))).toBe(false);
  });
});
