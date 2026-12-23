// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/hmrcFilingOutcomes.test.js
// Each filing route's worker and the poll after it, for every way a filing can end: what a poll
// answers, how often HMRC gets the filing, and what is charged, stored and recorded.

import { beforeEach, describe, expect, test, vi } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { buildHmrcEvent } from "@app/test-helpers/eventBuilders.js";
import { setupFetchMock, setupTestEnv } from "@app/test-helpers/mockHelpers.js";
import { hmrcGrantHeader } from "@app/test-helpers/hmrcGrantTestDouble.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

// The request store, and what the routes did, in place of the tables, the queue and the event bus.
const seen = vi.hoisted(() => ({
  store: new Map(),
  failingWrites: [],
  receiptErrors: [],
  receipts: [],
  charges: [],
  successes: [],
  failures: [],
  releasedLocks: [],
}));

vi.mock("@app/lib/mcpHmrcGrantAccess.js", async (importOriginal) =>
  (await import("@app/test-helpers/hmrcGrantTestDouble.js")).hmrcGrantAccessDouble(await importOriginal()),
);
vi.mock("@app/services/bundleManagement.js", async (importOriginal) => ({
  ...(await importOriginal()),
  enforceBundles: vi.fn().mockResolvedValue({ userSub: "user-1", bundleIds: [] }),
}));
vi.mock("@app/lib/buildFraudHeaders.js", async (importOriginal) => ({
  ...(await importOriginal()),
  detectVendorPublicIp: vi.fn(),
  buildFraudHeaders: vi.fn(() => ({ govClientHeaders: {}, govClientErrorMessages: [] })),
}));
vi.mock("@app/services/tokenEnforcement.js", () => ({
  hasTokensForActivity: async () => ({ available: true }),
  chargeTokenOnSuccess: async (userSub, activityId) => seen.charges.push(activityId),
}));
vi.mock("@app/lib/activityAlert.js", async (importOriginal) => ({
  ...(await importOriginal()),
  publishActivityEvent: async ({ event }) => seen.successes.push(event),
  publishActivityFailureEvent: async ({ event, failure }) => seen.failures.push(`${event}: ${failure}`),
}));
vi.mock("@app/services/filedReceipt.js", async (importOriginal) => ({
  ...(await importOriginal()),
  recordFiledReceipt: async ({ receiptId }) => {
    const error = seen.receiptErrors.shift();
    if (error) throw error;
    seen.receipts.push(receiptId);
  },
}));
vi.mock("@app/data/dynamoDbHmrcApiRequestRepository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  putHmrcApiRequest: async () => {},
}));
vi.mock("@app/data/dynamoDbAsyncRequestRepository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  getAsyncRequest: async (userId, requestId) => structuredClone(seen.store.get(requestId) ?? null),
  putAsyncRequest: async (userId, requestId, status, data) => {
    if (seen.failingWrites[0]?.status === status) throw seen.failingWrites.shift().error;
    seen.store.set(requestId, structuredClone({ status, data }));
  },
  claimSubmissionLock: async () => ({ claimed: true }),
  releaseSubmissionLock: async (userId, lockId) => seen.releasedLocks.push(lockId),
}));

const REQUEST_ID = "request-1";
const MAX_RECEIVES = 3;

const ROUTES = {
  "VAT return": {
    file: "hmrcVatReturnPost",
    table: "HMRC_VAT_RETURN_POST_ASYNC_REQUESTS_TABLE_NAME",
    body: {
      vatNumber: "111222333",
      periodStart: "2026-07-01",
      periodEnd: "2026-09-30",
      vatDue: 100,
      fillSource: { route: "diya-gl-book", fileName: "book.diya-gl.zip", periodStart: "2026-07-01", periodEnd: "2026-09-30" },
    },
    payload: { vatNumber: "111222333", periodKey: "18A2", periodEnd: "2026-09-30", vatReturnData: { vatDueSales: 100 } },
    accepted: { status: 201, body: { formBundleNumber: "123456789012", processingDate: "2026-11-27T12:00:00.000Z" } },
    alreadyFiled: {
      status: 403,
      body: { code: "BUSINESS_ERROR", errors: [{ code: "DUPLICATE_SUBMISSION", message: "Already submitted" }] },
    },
    reference: (answer) => answer.receipt.formBundleNumber,
    failureEvent: "vat-return-failed",
  },
};

const failingWith = (message, extra) => Object.assign(new Error(message), extra);
const CONNECTION_LOST = () => failingWith("socket hang up", { code: "ECONNRESET" });

let hmrcAnswers;
let hmrcCalls;

// HMRC answers each send in turn, and the last answer again after that.
function hmrcWillAnswer(...answers) {
  hmrcAnswers = answers;
}

beforeEach(() => {
  Object.assign(process.env, setupTestEnv(), { SQS_QUEUE_URL: "none", SQS_MAX_RECEIVE_COUNT: String(MAX_RECEIVES) });
  seen.store.clear();
  for (const list of Object.values(seen)) if (Array.isArray(list)) list.length = 0;
  hmrcCalls = 0;
  setupFetchMock().mockImplementation(async () => {
    hmrcCalls += 1;
    const answer = hmrcAnswers.length > 1 ? hmrcAnswers.shift() : hmrcAnswers[0];
    if (answer instanceof Error) throw answer;
    return new Response(answer.status === 204 ? null : JSON.stringify(answer.body), {
      status: answer.status,
      headers: { "x-correlationid": "hmrc-reference-1" },
    });
  });
});

describe.each(Object.entries(ROUTES))("%s", (name, route) => {
  beforeEach(() => {
    process.env[route.table] = "async-requests";
    seen.store.set(REQUEST_ID, { status: "processing", data: null });
  });

  async function poll() {
    const { ingestHandler } = await import(`../../functions/hmrc/${route.file}.js`);
    const response = await ingestHandler(
      buildHmrcEvent({ headers: { ...hmrcGrantHeader(), "x-wait-time-ms": "0", "x-request-id": REQUEST_ID }, body: route.body }),
    );
    return { status: response.statusCode, body: JSON.parse(response.body) };
  }

  // The queue delivers the message until the worker is done with it, at most as often as it may.
  async function work() {
    const { workerHandler } = await import(`../../functions/hmrc/${route.file}.js`);
    const payload = { hmrcAccessToken: "token", govClientHeaders: {}, hmrcAccount: "live", userSub: "user-1", ...route.payload };
    const body = JSON.stringify({ userId: "user-1", requestId: REQUEST_ID, payload });
    for (let receive = 1; receive <= MAX_RECEIVES; receive += 1) {
      const attributes = { ApproximateReceiveCount: String(receive) };
      const answer = await workerHandler({ Records: [{ messageId: "message-1", body, attributes }] }).catch((error) => error);
      if (answer === undefined) return "done";
      if (answer instanceof Error) return "gave up";
    }
    throw new Error("the queue ran out of deliveries with the message handed back");
  }

  function expectFiledOnce(answer) {
    expect(answer.status).toBe(200);
    expect(route.reference(answer.body)).toBeTruthy();
    expect(seen.charges).toHaveLength(1);
    expect(seen.successes).toHaveLength(1);
  }

  test("accepted: a poll gives HMRC's reference and the receipt", async () => {
    hmrcWillAnswer(route.accepted);
    expect(await work()).toBe("done");
    const answer = await poll();
    expectFiledOnce(answer);
    expect(answer.body.receiptId).toBe(seen.receipts[0]);
    expect(answer.body).not.toHaveProperty("receiptMissing");
    expect(seen.failures).toEqual([]);
  });

  test("refused: a poll gives HMRC's refusal, and one failure is recorded", async () => {
    hmrcWillAnswer({ status: 400, body: { code: "SOME_RULE", message: "HMRC's words" } });
    expect(await work()).toBe("done");
    expect(await poll()).toMatchObject({ status: 400, body: { hmrcResponseCode: 400 } });
    expect(seen.failures).toEqual([`${route.failureEvent}: hmrc-rejected`]);
    expect(seen.charges).toEqual([]);
  });

  test("HMRC cannot take it on any try: a poll gives HMRC's answer, and one failure is recorded", async () => {
    hmrcWillAnswer({ status: 503, body: { code: "SERVER_ERROR" } });
    expect(await work()).toBe("gave up");
    expect(await poll()).toMatchObject({ status: 500, body: { hmrcResponseCode: 503 } });
    expect(hmrcCalls).toBe(MAX_RECEIVES);
    expect(seen.failures).toEqual([`${route.failureEvent}: hmrc-rejected`]);
  });

  test("no answer, then HMRC cannot take it: a poll does not say that HMRC has nothing", async () => {
    hmrcWillAnswer(CONNECTION_LOST(), { status: 503, body: { code: "SERVER_ERROR" } });
    expect(await work()).toBe("gave up");
    const { status, body } = await poll();
    expect(status).toBe(500);
    expect(body).not.toHaveProperty("hmrcResponseCode");
  });

  test("accepted, and the receipt cannot be stored: a poll says that it is filed and the receipt is missing", async () => {
    hmrcWillAnswer(route.accepted);
    seen.receiptErrors.push(failingWith("The item is too large", { name: "ValidationException" }));
    expect(await work()).toBe("done");
    const answer = await poll();
    expectFiledOnce(answer);
    expect(answer.body.receiptMissing).toBe(true);
    expect(answer.body).not.toHaveProperty("receiptId");
    expect(seen.failures).toEqual(["filing-receipt-missing: receipt-not-stored"]);
    expect(hmrcCalls).toBe(1);
  });

  test("accepted, and the receipt fails for a moment: the next delivery stores it and sends nothing to HMRC", async () => {
    hmrcWillAnswer(route.accepted);
    seen.receiptErrors.push(CONNECTION_LOST());
    expect(await work()).toBe("done");
    const answer = await poll();
    expectFiledOnce(answer);
    expect(answer.body.receiptId).toBe(seen.receipts[0]);
    expect(seen.failures).toEqual([]);
    expect(hmrcCalls).toBe(1);
  });

  test("accepted, and the result fails to store at first: the next delivery stores it and sends nothing to HMRC", async () => {
    hmrcWillAnswer(route.accepted);
    seen.failingWrites.push({ status: "completed", error: failingWith("Throttled", { name: "ThrottlingException" }) });
    expect(await work()).toBe("done");
    expectFiledOnce(await poll());
    expect(seen.failures).toEqual([]);
    expect(hmrcCalls).toBe(1);
  });

  test("accepted, and the result never stores: a poll never says that it failed", async () => {
    hmrcWillAnswer(route.accepted);
    for (let i = 0; i < MAX_RECEIVES; i += 1) seen.failingWrites.push({ status: "completed", error: failingWith("Throttled") });
    expect(await work()).toBe("gave up");
    expect((await poll()).status).toBe(202);
    expect(seen.failures).toEqual([]);
    expect(hmrcCalls).toBe(1);
  });

  test("the answer is lost and HMRC has it on the retry: a poll says that it is filed, with no reference and no receipt", async () => {
    hmrcWillAnswer(CONNECTION_LOST(), route.alreadyFiled);
    expect(await work()).toBe("done");
    const { status, body } = await poll();
    expect(status).toBe(200);
    expect(body.receiptMissing).toBe(true);
    expect(seen.receipts).toEqual([]);
    expect(seen.charges).toHaveLength(1);
    expect(seen.failures).toEqual(["filing-receipt-missing: hmrc-reference-lost"]);
  });

  test("HMRC has one from before on the first try: it is a refusal", async () => {
    hmrcWillAnswer(route.alreadyFiled);
    expect(await work()).toBe("done");
    expect((await poll()).status).toBe(route.alreadyFiled.status);
    expect(seen.charges).toEqual([]);
  });

  test("a message delivered again after it is done sends nothing", async () => {
    hmrcWillAnswer(route.accepted);
    await work();
    await work();
    expect(hmrcCalls).toBe(1);
    expect(seen.receipts).toHaveLength(1);
  });

  test("a poll for a request with no record sends nothing and says that the outcome is not known", async () => {
    seen.store.clear();
    hmrcWillAnswer(route.accepted);
    expect(await poll()).toMatchObject({ status: 504, body: { code: "ANSWER_NOT_RECEIVED" } });
    expect(hmrcCalls).toBe(0);
    expect(seen.store.size).toBe(0);
  });
});
