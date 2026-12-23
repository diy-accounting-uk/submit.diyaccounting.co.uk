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
  failingReads: [],
  emails: [],
  receiptErrors: [],
  receipts: [],
  charges: [],
  successes: [],
  failures: [],
  releasedLocks: [],
  bundleRefusals: [],
}));

vi.mock("@app/lib/mcpHmrcGrantAccess.js", async (importOriginal) =>
  (await import("@app/test-helpers/hmrcGrantTestDouble.js")).hmrcGrantAccessDouble(await importOriginal()),
);
vi.mock("@app/services/bundleManagement.js", async (importOriginal) => ({
  ...(await importOriginal()),
  enforceBundles: vi.fn(async () => {
    if (seen.bundleRefusals.length > 0) throw seen.bundleRefusals[0];
    return { userSub: "user-1", bundleIds: [] };
  }),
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
  recordFiledReceipt: async ({ receiptId, askForEmail }) => {
    const error = seen.receiptErrors.shift();
    if (error) throw error;
    seen.receipts.push(receiptId);
    await askForEmail(async () => seen.emails.push(receiptId));
  },
}));
vi.mock("@app/data/dynamoDbHmrcApiRequestRepository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  putHmrcApiRequest: async () => {},
}));
vi.mock("@app/data/dynamoDbAsyncRequestRepository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  getAsyncRequest: async (userId, requestId) => {
    if (seen.failingReads.length > 0) throw seen.failingReads.shift();
    return structuredClone(seen.store.get(requestId) ?? null);
  },
  putAsyncRequest: async (userId, requestId, status, data) => {
    const failing = seen.failingWrites[0];
    if (failing?.status === status && (!failing.holding || data?.[failing.holding])) throw seen.failingWrites.shift().error;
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

const IDENTITY = { nino: "AB123456C", businessId: "XAIS12345678910", taxYear: "2025-26" };
const itsaRoute = (route) => ({
  payload: route.body,
  accepted: { status: 204 },
  reference: (answer) => answer.correlationId,
  ...route,
  table: `HMRC_ITSA_${route.table}_ASYNC_REQUESTS_TABLE_NAME`,
});

Object.assign(ROUTES, {
  "self-employment period": itsaRoute({
    file: "hmrcItsaSelfEmploymentPeriodPost",
    table: "SELF_EMPLOYMENT_PERIOD_POST",
    body: { ...IDENTITY, periodIncome: { turnover: 1000 }, periodExpenses: {}, periodDisallowableExpenses: {} },
    failureEvent: "itsa-self-employment-period-failed",
  }),
  "dated UK property period": itsaRoute({
    file: "hmrcItsaUkPropertyPeriodPost",
    table: "UK_PROPERTY_PERIOD_POST",
    body: {
      ...IDENTITY,
      taxYear: "2023-24",
      fromDate: "2023-04-06",
      toDate: "2023-07-05",
      ukNonFhlProperty: { income: { periodAmount: 1000 } },
    },
    accepted: { status: 201, body: { submissionId: "4557ecb5-fd32-48cc-81f5-e6acd1099f3c" } },
    alreadyFiled: { status: 400, body: { code: "RULE_DUPLICATE_SUBMISSION", message: "Already submitted" } },
    failureEvent: "itsa-uk-property-period-failed",
  }),
  "losses and claims": itsaRoute({
    file: "hmrcItsaLossesAndClaimsPut",
    table: "LOSSES_AND_CLAIMS_PUT",
    body: { ...IDENTITY, losses: { broughtForwardLosses: 100 } },
    failureEvent: "itsa-losses-and-claims-failed",
  }),
  "final declaration": itsaRoute({
    file: "hmrcItsaFinalDeclarationPost",
    table: "FINAL_DECLARATION_POST",
    body: {
      nino: IDENTITY.nino,
      taxYear: IDENTITY.taxYear,
      calculationId: "f2fb30e5-4ab6-4a29-b3c1-c7264259ff1c",
      calculationType: "final-declaration",
      totalIncomeTaxAndNicsDue: 1900,
    },
    alreadyFiled: { status: 400, body: { code: "RULE_FINAL_DECLARATION_RECEIVED", message: "Already received" } },
    failureEvent: "itsa-final-declaration-failed",
  }),
});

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

  async function poll({ headers = {}, body = route.body } = {}) {
    const { ingestHandler } = await import(`../../functions/hmrc/${route.file}.js`);
    const response = await ingestHandler(
      buildHmrcEvent({ headers: { ...hmrcGrantHeader(), "x-wait-time-ms": "0", "x-request-id": REQUEST_ID, ...headers }, body }),
    );
    return { status: response.statusCode, body: JSON.parse(response.body) };
  }

  async function deliver(receive) {
    const { workerHandler } = await import(`../../functions/hmrc/${route.file}.js`);
    const payload = { hmrcAccessToken: "token", govClientHeaders: {}, hmrcAccount: "live", userSub: "user-1", ...route.payload };
    const body = JSON.stringify({ userId: "user-1", requestId: REQUEST_ID, payload });
    const attributes = { ApproximateReceiveCount: String(receive) };
    return workerHandler({ Records: [{ messageId: "message-1", body, attributes }] });
  }

  // The queue delivers the message until the worker is done with it, at most as often as it may.
  async function work({ from = 1 } = {}) {
    for (let receive = from; receive <= MAX_RECEIVES; receive += 1) {
      const answer = await deliver(receive).catch((error) => error);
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
    expect({ status, code: body.code }).toEqual({ status: 504, code: "ANSWER_NOT_RECEIVED" });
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

  test("accepted, and the result never stores: a poll says that it is filed, and the receipt email is asked for once", async () => {
    hmrcWillAnswer(route.accepted);
    for (let i = 0; i < MAX_RECEIVES; i += 1) seen.failingWrites.push({ status: "completed", error: failingWith("Throttled") });
    expect(await work()).toBe("gave up");
    const answer = await poll();
    expectFiledOnce(answer);
    expect(answer.body.receiptId).toBe(seen.receipts[0]);
    expect(seen.receipts).toHaveLength(1);
    expect(seen.emails).toHaveLength(1);
    expect(seen.failures).toEqual([]);
    expect(hmrcCalls).toBe(1);
  });

  test.skipIf(!route.alreadyFiled)(
    "the answer is lost and HMRC has it on the retry: a poll says that it is filed, with no reference and no receipt",
    async () => {
      hmrcWillAnswer(CONNECTION_LOST(), route.alreadyFiled);
      expect(await work()).toBe("done");
      const { status, body } = await poll();
      expect(status).toBe(200);
      expect(body.receiptMissing).toBe(true);
      expect(seen.receipts).toEqual([]);
      expect(seen.charges).toHaveLength(1);
      expect(seen.failures).toEqual(["filing-receipt-missing: hmrc-reference-lost"]);
    },
  );

  test.skipIf(!route.alreadyFiled)("HMRC has one from before on the first try: it is a refusal", async () => {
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

  const REFUSED_BUNDLE = () =>
    failingWith("Forbidden: Activity requires day-guest bundle", { name: "BundleEntitlementError", details: {} });
  const NOT_KNOWN = { status: 504, body: { code: "ANSWER_NOT_RECEIVED" } };

  describe("a poll reads the stored filing, not the checks of a first call", () => {
    test.each([
      ["the pass ended", { refusal: true }],
      ["the HMRC grant is no longer held", { headers: { "x-mcp-hmrc-grant": "" } }],
      ["the body does not pass the checks", { body: { ...route.body, periodStart: "not a date" } }],
      ["the fill names no period", { body: { ...route.body, fillSource: { route: "own-spreadsheet", fileName: "my-vat.csv" } } }],
      ["the body is empty", { body: {} }],
    ])("%s: a poll waits, then gives HMRC's acceptance", async (name, { refusal, ...call }) => {
      if (refusal) seen.bundleRefusals.push(REFUSED_BUNDLE());
      expect((await poll(call)).status).toBe(202);
      hmrcWillAnswer(route.accepted);
      await work();
      expectFiledOnce(await poll(call));
    });
  });

  test.each([
    ["401", { status: 401, body: { code: "INVALID_CREDENTIALS" } }],
    ["403", { status: 403, body: { code: "CLIENT_OR_AGENT_NOT_AUTHORISED" } }],
    ["400", { status: 400, body: { code: "SOME_RULE" } }],
  ])("no answer, then HMRC refuses the retry with %s: the outcome is not known, and one failure is recorded", async (name, refusal) => {
    for (const lost of [CONNECTION_LOST(), { status: 504, body: {} }]) {
      seen.store.set(REQUEST_ID, { status: "processing", data: null });
      seen.failures.length = 0;
      hmrcWillAnswer(lost, refusal);
      await work();
      const answer = await poll();
      expect(answer).toMatchObject(NOT_KNOWN);
      expect(answer.body).not.toHaveProperty("hmrcResponseCode");
      expect(seen.failures).toEqual([`${route.failureEvent}: hmrc-timeout`]);
      expect(seen.charges).toEqual([]);
    }
  });

  test.skipIf(!route.alreadyFiled)(
    "HMRC could not take the first try and has one on the retry: somebody else filed, so it is a refusal",
    async () => {
      hmrcWillAnswer({ status: 503, body: { code: "SERVER_ERROR" } }, route.alreadyFiled);
      expect(await work()).toBe("done");
      expect((await poll()).status).toBe(route.alreadyFiled.status);
      expect(seen.charges).toEqual([]);
      expect(seen.successes).toEqual([]);
    },
  );

  test.skipIf(!route.alreadyFiled)("the connection never opened and HMRC has one on the retry: it is a refusal", async () => {
    hmrcWillAnswer(failingWith("getaddrinfo ENOTFOUND", { code: "ENOTFOUND" }), route.alreadyFiled);
    expect(await work()).toBe("done");
    expect((await poll()).status).toBe(route.alreadyFiled.status);
    expect(seen.charges).toEqual([]);
  });

  test.skipIf(!route.alreadyFiled)(
    "a worker stopped while it waits for HMRC leaves the mark, and the next try reads it as filed",
    async () => {
      let markWhileWaiting;
      setupFetchMock().mockImplementation(async () => {
        markWhileWaiting = structuredClone(seen.store.get(REQUEST_ID));
        return new Response(JSON.stringify(route.accepted.body), { status: route.accepted.status });
      });
      await work();
      expect(markWhileWaiting.data.unanswered).toHaveLength(1);

      seen.charges.length = 0;
      seen.store.set(REQUEST_ID, markWhileWaiting);
      setupFetchMock().mockImplementation(
        async () => new Response(JSON.stringify(route.alreadyFiled.body), { status: route.alreadyFiled.status }),
      );
      await work({ from: 2 });
      expect(await poll()).toMatchObject({ status: 200, body: { receiptMissing: true } });
      expect(seen.charges).toHaveLength(1);
    },
  );

  test("the mark of a send cannot be stored: nothing goes to HMRC until it can", async () => {
    hmrcWillAnswer(route.accepted);
    seen.failingWrites.push({ status: "processing", error: failingWith("Throttled") });
    await deliver(1);
    expect(hmrcCalls).toBe(0);
    expect(await work()).toBe("done");
    expect(hmrcCalls).toBe(1);
    expectFiledOnce(await poll());
  });

  test.each(["acceptance", "outcome", "settled"])(
    "accepted, the write of the %s fails and the receipt is tried again: one charge, one event and one receipt",
    async (holding) => {
      hmrcWillAnswer(route.accepted);
      seen.failingWrites.push({ status: "processing", holding, error: failingWith("Throttled") });
      seen.receiptErrors.push(CONNECTION_LOST());
      expect(await work()).toBe("done");
      expectFiledOnce(await poll());
      expect(new Set(seen.receipts).size).toBe(1);
      expect(seen.emails).toHaveLength(1);
      expect(hmrcCalls).toBe(1);
    },
  );

  test("accepted, and the stored request cannot be read on the last try: the acceptance stays, and a poll gives it", async () => {
    hmrcWillAnswer(route.accepted);
    seen.receiptErrors.push(CONNECTION_LOST(), CONNECTION_LOST());
    await deliver(1);
    await deliver(2);
    seen.failingReads.push(failingWith("Throttled"));
    await expect(deliver(MAX_RECEIVES)).rejects.toThrow("Throttled");

    const answer = await poll();
    expectFiledOnce(answer);
    expect(answer.body.receiptMissing).toBe(true);
    expect(seen.failures).toEqual([]);
    expect(seen.releasedLocks).toEqual([]);
  });

  test("a poll in the moment between the acceptance and its receipt waits for the receipt", async () => {
    hmrcWillAnswer(route.accepted);
    for (let i = 0; i < MAX_RECEIVES; i += 1) seen.failingWrites.push({ status: "completed", error: failingWith("Throttled") });
    await work();
    const stored = seen.store.get(REQUEST_ID);
    delete stored.data.settled;
    seen.store.set(REQUEST_ID, { ...stored, updatedAt: new Date().toISOString() });
    expect((await poll()).status).toBe(202);
    seen.store.set(REQUEST_ID, { ...stored, updatedAt: new Date(Date.now() - 60_000).toISOString() });
    expect((await poll()).status).toBe(200);
  });
});

test("a deletion whose answer was lost is done when HMRC has nothing to delete on the retry, with one charge and no word of a receipt", async () => {
  process.env.HMRC_ITSA_LOSSES_AND_CLAIMS_DELETE_ASYNC_REQUESTS_TABLE_NAME = "async-requests";
  seen.store.set(REQUEST_ID, { status: "processing", data: null });
  hmrcWillAnswer(CONNECTION_LOST(), { status: 404, body: { code: "MATCHING_RESOURCE_NOT_FOUND" } });
  const { ingestHandler, workerHandler } = await import("../../functions/hmrc/hmrcItsaLossesAndClaimsDelete.js");
  const payload = { ...IDENTITY, hmrcAccessToken: "token", govClientHeaders: {}, hmrcAccount: "live", userSub: "user-1" };
  for (const receive of ["1", "2"]) {
    const body = JSON.stringify({ userId: "user-1", requestId: REQUEST_ID, payload });
    await workerHandler({ Records: [{ messageId: "message-1", body, attributes: { ApproximateReceiveCount: receive } }] });
  }
  const answer = await ingestHandler(buildHmrcEvent({ headers: { "x-wait-time-ms": "0", "x-request-id": REQUEST_ID }, body: {} }));
  expect(answer.statusCode).toBe(200);
  expect(JSON.parse(answer.body)).toEqual({ deleted: true });
  expect(seen.charges).toHaveLength(1);
});
