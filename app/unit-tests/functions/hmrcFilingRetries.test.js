// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/hmrcFilingRetries.test.js
// What a worker does with a filing whose earlier try got no answer, on the routes with a rule of their own:
// a create that HMRC takes twice, and a filing that keeps no receipt.

import { beforeEach, describe, expect, test, vi } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { buildHmrcEvent } from "@app/test-helpers/eventBuilders.js";
import { setupFetchMock, setupTestEnv } from "@app/test-helpers/mockHelpers.js";
import { hmrcGrantHeader } from "@app/test-helpers/hmrcGrantTestDouble.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const store = vi.hoisted(() => new Map());
const retentions = vi.hoisted(() => []);
vi.mock("@app/lib/mcpHmrcGrantAccess.js", async (importOriginal) =>
  (await import("@app/test-helpers/hmrcGrantTestDouble.js")).hmrcGrantAccessDouble(await importOriginal()),
);
vi.mock("@app/lib/buildFraudHeaders.js", async (importOriginal) => ({
  ...(await importOriginal()),
  detectVendorPublicIp: vi.fn(),
  buildFraudHeaders: vi.fn(() => ({ govClientHeaders: {}, govClientErrorMessages: [] })),
}));
vi.mock("@app/lib/activityAlert.js", async (importOriginal) => ({
  ...(await importOriginal()),
  publishActivityEvent: async () => {},
  publishActivityFailureEvent: async () => {},
}));
vi.mock("@app/services/filedReceipt.js", async (importOriginal) => ({ ...(await importOriginal()), recordFiledReceipt: async () => {} }));
vi.mock("@app/data/dynamoDbHmrcApiRequestRepository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  putHmrcApiRequest: async () => {},
}));
vi.mock("@app/data/dynamoDbAsyncRequestRepository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  getAsyncRequest: async (userId, requestId) => structuredClone(store.get(requestId) ?? null),
  putAsyncRequest: async (userId, requestId, status, data, tableName, retention = {}) => {
    retentions.push(retention);
    store.set(requestId, structuredClone({ status, data }));
  },
}));

const REQUEST_ID = "request-1";
const CONNECTION_LOST = () => Object.assign(new Error("socket hang up"), { code: "ECONNRESET" });

let sent;

// HMRC answers each call in turn, and the last answer again after that.
function hmrcWillAnswer(...answers) {
  sent = [];
  setupFetchMock().mockImplementation(async (url, { method = "GET" } = {}) => {
    sent.push(method);
    const answer = answers.length > 1 ? answers.shift() : answers[0];
    if (answer instanceof Error) throw answer;
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "x-correlationid": "hmrc-reference-1" } });
  });
}

function routeOf(file, table, payload) {
  const load = () => import(`../../functions/hmrc/${file}.js`);
  beforeEach(() => {
    Object.assign(process.env, setupTestEnv(), { SQS_QUEUE_URL: "none", SQS_MAX_RECEIVE_COUNT: "3", [table]: "async-requests" });
    store.clear();
    retentions.length = 0;
    store.set(REQUEST_ID, { status: "processing", data: null });
  });
  return {
    async work() {
      const { workerHandler } = await load();
      const queued = { hmrcAccessToken: "token", govClientHeaders: {}, hmrcAccount: "live", userSub: "user-1", ...payload };
      const body = JSON.stringify({ userId: "user-1", requestId: REQUEST_ID, payload: queued });
      for (let receive = 1; receive <= 3; receive += 1) {
        const attributes = { ApproximateReceiveCount: String(receive) };
        const answer = await workerHandler({ Records: [{ messageId: "m", body, attributes }] }).catch((error) => error);
        if (answer === undefined || answer instanceof Error) return;
      }
    },
    async poll() {
      const { ingestHandler } = await load();
      const response = await ingestHandler(
        buildHmrcEvent({ headers: { ...hmrcGrantHeader(), "x-wait-time-ms": "0", "x-request-id": REQUEST_ID }, body: payload }),
      );
      return { status: response.statusCode, body: JSON.parse(response.body) };
    },
  };
}

describe("an employment, which HMRC takes twice", () => {
  const employment = { employerName: "Harbour Lane Joinery Ltd", startDate: "2024-05-01", occupationalPension: false };
  const route = routeOf("hmrcItsaEmploymentsPost", "HMRC_ITSA_EMPLOYMENTS_POST_ASYNC_REQUESTS_TABLE_NAME", {
    nino: "AB123456C",
    taxYear: "2024-25",
    employment,
  });
  const ACCEPTED = { status: 200, body: { employmentId: "4557ecb5-fd32-48cc-81f5-e6acd1099f3c" } };
  const listOf = (...names) => ({ status: 200, body: { customEmployments: names.map((employerName) => ({ employerName })) } });
  const NOT_KNOWN = { status: 504, body: { code: "ANSWER_NOT_RECEIVED" } };

  test.each([
    ["a lost connection", CONNECTION_LOST()],
    ["a 504", { status: 504, body: {} }],
  ])("after %s goes no second time when HMRC's list has one of that name", async (_name, lost) => {
    hmrcWillAnswer(lost, listOf("Harbour Lane Joinery Ltd"));
    await route.work();
    expect(sent).toEqual(["POST", "GET"]);
    expect(await route.poll()).toMatchObject(NOT_KNOWN);
  });

  test.each([
    ["no employment of that name", listOf("Another Ltd")],
    ["no employment", { status: 404, body: { code: "MATCHING_RESOURCE_NOT_FOUND" } }],
  ])("goes a second time when HMRC's list has %s", async (_name, list) => {
    hmrcWillAnswer(CONNECTION_LOST(), list, ACCEPTED);
    await route.work();
    expect(sent).toEqual(["POST", "GET", "POST"]);
    expect(await route.poll()).toMatchObject({ status: 200, body: { employmentId: ACCEPTED.body.employmentId } });
  });

  test.each([
    ["does not answer the read", CONNECTION_LOST()],
    ["cannot take the read", { status: 503, body: {} }],
    ["refuses the read", { status: 403, body: { code: "CLIENT_OR_AGENT_NOT_AUTHORISED" } }],
  ])("goes no second time when HMRC %s", async (_name, answer) => {
    hmrcWillAnswer(CONNECTION_LOST(), answer);
    await route.work();
    expect(sent.filter((method) => method === "POST")).toHaveLength(1);
    expect(await route.poll()).toMatchObject(NOT_KNOWN);
  });

  test("reads nothing before a first send, or after HMRC could not take one", async () => {
    hmrcWillAnswer({ status: 503, body: {} }, ACCEPTED);
    await route.work();
    expect(sent).toEqual(["POST", "POST"]);
  });
});

describe("a filing that keeps no receipt", () => {
  const route = routeOf("hmrcItsaBsasSelfEmploymentAdjustPost", "HMRC_ITSA_BSAS_SELF_EMPLOYMENT_ADJUST_POST_ASYNC_REQUESTS_TABLE_NAME", {
    nino: "AB123456C",
    calculationId: "f2fb30e5-4ab6-4a29-b3c1-c7264259ff1c",
    taxYear: "2024-25",
    income: { turnover: 10 },
  });

  test("says that HMRC's reference is lost when HMRC has it from a try with no answer", async () => {
    hmrcWillAnswer(CONNECTION_LOST(), { status: 400, body: { code: "RULE_ALREADY_ADJUSTED" } });
    await route.work();
    expect(await route.poll()).toMatchObject({ status: 200, body: { correlationId: null, receiptMissing: true } });
  });

  test("says nothing of a receipt when HMRC accepts it, whether or not the later steps end", async () => {
    hmrcWillAnswer({ status: 200, body: {} });
    await route.work();
    const settled = await route.poll();
    expect(settled).toMatchObject({ status: 200, body: { correlationId: "hmrc-reference-1" } });
    expect(settled.body).not.toHaveProperty("receiptMissing");

    const acceptance = { at: "2026-01-01T00:00:00.000Z", status: 200, statusText: "OK", headers: { "x-correlationid": "a" }, body: {} };
    store.set(REQUEST_ID, { status: "processing", data: { acceptance } });
    expect((await route.poll()).body).not.toHaveProperty("receiptMissing");
  });
});

describe("a message moved back from the dead-letter queue", () => {
  const route = routeOf("hmrcItsaSavingsAccountsPost", "HMRC_ITSA_SAVINGS_ACCOUNTS_POST_ASYNC_REQUESTS_TABLE_NAME", {
    nino: "AB123456C",
    accountName: "Harbour savings",
  });
  const ACCEPTED = { status: 200, body: { savingsAccountId: "SAVKB2UVwUTBQGJ" } };

  test("sends nothing when its last try got no answer from HMRC", async () => {
    hmrcWillAnswer(CONNECTION_LOST());
    await route.work();
    const before = await route.poll();
    expect(before.status).toBeGreaterThanOrEqual(500);
    expect(before.body).not.toHaveProperty("mayBeWithHmrc");

    hmrcWillAnswer(ACCEPTED);
    await route.work();
    expect(sent).toEqual([]);
    expect(await route.poll()).toEqual(before);
  });

  test("sends nothing when every try before was stopped with a write sent, and a poll says that the outcome is not known", async () => {
    const url = "https://api.service.hmrc.gov.uk/individuals/savings-income/uk-accounts/AB123456C";
    store.set(REQUEST_ID, { status: "processing", data: { unanswered: [`POST ${url}`] } });
    hmrcWillAnswer(ACCEPTED);
    await route.work();
    expect(sent).toEqual([]);
    expect(await route.poll()).toMatchObject({ status: 504, body: { code: "ANSWER_NOT_RECEIVED" } });
  });

  test("finds what the tries before it stored for longer than a queue keeps a message", async () => {
    hmrcWillAnswer(CONNECTION_LOST());
    await route.work();
    expect(retentions.length).toBeGreaterThan(1);
    for (const { days } of retentions) expect(days).toBeGreaterThan(14);
  });

  test("sends the filing that HMRC could not take on any try", async () => {
    hmrcWillAnswer({ status: 503, body: { code: "SERVER_ERROR" } });
    await route.work();
    hmrcWillAnswer(ACCEPTED);
    await route.work();
    expect(sent).toEqual(["POST"]);
    expect((await route.poll()).status).toBe(200);
  });
});
