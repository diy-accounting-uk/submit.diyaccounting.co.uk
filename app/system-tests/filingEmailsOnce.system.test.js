// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/system-tests/filingEmailsOnce.system.test.js
// One filing sends each of its emails once. The scheduled checks of a Company Tax Return and of the
// Companies House filings run against a local Dynalite table, so DynamoDB itself decides which run
// takes a mark, and against a local EventBridge end point that keeps every email asked for. HMRC's
// answers are canned.

import { describe, test, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import http from "node:http";

const hmrc = vi.hoisted(() => ({ answer: null }));
vi.mock("@app/services/hmrcTransactionEngine.js", async (importOriginal) => ({
  ...(await importOriginal()),
  postToTransactionEngine: async (url, xml) => hmrc.answer(xml),
}));

const tableName = "filing-emails-system-test";
const HOUR_MS = 60 * 60 * 1000;
const TURNOVER = "91234";

let stopDynalite;
let bus;
let refuseEvents = 0;
const events = [];
let modules;

function engineAnswer({ qualifier, messageFunction = "submit", errors = "", body = "" }) {
  return {
    ok: true,
    status: 200,
    data: `<?xml version="1.0"?><GovTalkMessage xmlns="http://www.govtalk.gov.uk/CM/envelope"><EnvelopeVersion>2.0</EnvelopeVersion><Header><MessageDetails><Class>HMRC-CT-CT600</Class><Qualifier>${qualifier}</Qualifier><Function>${messageFunction}</Function><CorrelationID>A1</CorrelationID><Transformation>XML</Transformation></MessageDetails></Header><GovTalkDetails><Keys/>${errors}</GovTalkDetails><Body>${body}</Body></GovTalkMessage>`,
  };
}
const ACKNOWLEDGEMENT = engineAnswer({ qualifier: "acknowledgement" });
const DELETED = engineAnswer({ qualifier: "response", messageFunction: "delete" });
const REFUSAL = engineAnswer({
  qualifier: "error",
  errors:
    "<GovTalkErrors><Error><RaisedBy>ChRIS</RaisedBy><Number>3001</Number><Type>business</Type><Text>Business validation errors</Text></Error></GovTalkErrors>",
  body: `<ErrorResponse xmlns="http://www.govtalk.gov.uk/CM/errorresponse" SchemaVersion="2.0"><Error><RaisedBy>ChRIS</RaisedBy><Number>9043</Number><Type>business</Type><Text>Box 145 holds ${TURNOVER} and must agree with Box 235</Text></Error></ErrorResponse>`,
});
const hmrcAnswers = (answer) => {
  hmrc.answer = async (xml) => (xml.includes("<Function>delete</Function>") ? DELETED : answer);
};

const emails = () => events.filter((event) => event.DetailType === "CustomerEmailRequest").map((event) => JSON.parse(event.Detail).payload);

async function sendReturn(correlationId, { sentHoursAgo = 25, userSub = "filer-1" } = {}) {
  const sentAt = new Date(Date.now() - sentHoursAgo * HOUR_MS);
  await modules.pendingReturns.putPendingCtReturn({ correlationId, userSub, sentAt });
  await modules.requests.putAsyncRequest(
    userSub,
    correlationId,
    "pending",
    {
      kind: "company-tax-return",
      pollUrl: "https://hmrc.test/poll",
      gatewayTest: false,
      messageClass: "HMRC-CT-CT600",
      utr: "8596148860",
      irmark: "ABC",
      language: "cy",
      formRequest: { company: { companyName: "Example Limited", companyNumber: "01234567" }, turnover: TURNOVER },
      filed: { boxes: { 30: "2025-04-01", 35: "2026-03-31", 145: TURNOVER } },
    },
    tableName,
  );
  await modules.dynamo.executeDynamoDbCommand(
    (module) =>
      new module.UpdateCommand({
        TableName: tableName,
        Key: { hashedSub: modules.hasher.hashSub(userSub), requestId: correlationId },
        UpdateExpression: "SET createdAt = :sentAt",
        ExpressionAttributeValues: { ":sentAt": sentAt.toISOString() },
      }),
  );
}

// Two deployments whose runs overlap: neither is held back by the interval between checks.
function twoRunsAtOnce(now = new Date()) {
  const later = new Date(now.getTime() + 11 * 60 * 1000);
  return Promise.all([modules.check.checkPendingCtReturns({ now }), modules.check.checkPendingCtReturns({ now: later })]);
}

beforeAll(async () => {
  const { ensureAsyncRequestsTableExists } = await import("../bin/dynamodb.js");
  const { default: dynalite } = await import("dynalite");
  const server = dynalite({ createTableMs: 0 });
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", (error) => (error ? reject(error) : resolve())));
  stopDynalite = () => server.close();
  const endpoint = `http://127.0.0.1:${server.address().port}`;

  bus = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const { Entries } = JSON.parse(body);
      const isEmail = Entries[0].DetailType === "CustomerEmailRequest";
      const refused = isEmail && refuseEvents > 0;
      if (refused) refuseEvents -= 1;
      else events.push(...Entries);
      res.setHeader("Content-Type", "application/x-amz-json-1.1");
      res.end(
        JSON.stringify(
          refused
            ? { FailedEntryCount: 1, Entries: [{ ErrorCode: "InternalFailure" }] }
            : { FailedEntryCount: 0, Entries: [{ EventId: "1" }] },
        ),
      );
    });
  });
  await new Promise((resolve) => bus.listen(0, "127.0.0.1", resolve));

  Object.assign(process.env, {
    AWS_REGION: process.env.AWS_REGION || "us-east-1",
    AWS_ACCESS_KEY_ID: "dummy",
    AWS_SECRET_ACCESS_KEY: "dummy",
    AWS_ENDPOINT_URL: endpoint,
    AWS_ENDPOINT_URL_DYNAMODB: endpoint,
    AWS_ENDPOINT_URL_EVENTBRIDGE: `http://127.0.0.1:${bus.address().port}`,
    ACTIVITY_BUS_NAME: "filing-emails-system-test",
    COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME: tableName,
    COMPANIES_HOUSE_GATEWAY_TEST: "false",
    USER_SUB_HASH_SALT: JSON.stringify({ current: "v1", versions: { v1: "filing-emails-system-test" } }),
  });
  await ensureAsyncRequestsTableExists(tableName, endpoint);

  modules = {
    hasher: await import("@app/services/subHasher.js"),
    dynamo: await import("@app/lib/dynamoDbClient.js"),
    requests: await import("@app/data/dynamoDbAsyncRequestRepository.js"),
    pendingReturns: await import("@app/data/dynamoDbCtPendingReturnRepository.js"),
    status: await import("@app/services/hmrcCtSubmissionStatus.js"),
    check: await import("@app/services/hmrcCtPendingReturnCheck.js"),
    filings: await import("@app/services/companiesHouseSubmissionInProgress.js"),
    filingStatus: await import("@app/services/companiesHouseSubmissionStatus.js"),
    filingEmails: await import("@app/services/companiesHouseFilingEmails.js"),
    templates: await import("@app/lib/customerEmailTemplates.js"),
  };
  await modules.hasher.initializeSalt();
});

afterAll(() => {
  stopDynalite?.();
  bus?.close();
});

beforeEach(() => {
  events.length = 0;
  refuseEvents = 0;
});

describe("System: a Company Tax Return's emails", () => {
  test("two deployments that check at once ask for one email that the return waits, and later runs ask for none", async () => {
    await sendReturn("AAAA0001");
    hmrcAnswers(ACKNOWLEDGEMENT);
    await twoRunsAtOnce();
    await twoRunsAtOnce(new Date(Date.now() + HOUR_MS));
    expect(emails().filter(({ data }) => data.reference === "AAAA0001")).toHaveLength(1);
    expect(emails()[0].kind).toBe("filing-waiting");
  });

  test("two deployments that read one refusal at once ask for one email and report the refusal once", async () => {
    await sendReturn("AAAA0002", { userSub: "filer-2" });
    let asked = 0;
    let bothAsked;
    const both = new Promise((resolve) => (bothAsked = resolve));
    hmrc.answer = async (xml) => {
      if (xml.includes("<Function>delete</Function>")) return DELETED;
      if (!xml.includes("AAAA0002")) return ACKNOWLEDGEMENT;
      asked += 1;
      if (asked === 2) bothAsked();
      await both;
      return REFUSAL;
    };
    const runs = [];
    const poll = () =>
      modules.status.pollCtSubmission({ userSub: "filer-2", correlationId: "AAAA0002", onSchedule: true }).then(() => runs.push("polled"));
    await Promise.all([poll(), poll()]);
    expect(runs).toHaveLength(2);
    await twoRunsAtOnce();
    await twoRunsAtOnce(new Date(Date.now() + HOUR_MS));
    expect(emails().filter(({ kind }) => kind === "filing-refused")).toHaveLength(1);
    expect(events.filter(({ Detail }) => JSON.parse(Detail).event === "hmrc-ct-return-failed")).toHaveLength(1);
  });

  test("an email the bus did not take is asked for again by the next run, and only until it is taken", async () => {
    await sendReturn("AAAA0003", { userSub: "filer-3" });
    hmrcAnswers(REFUSAL);
    refuseEvents = 1;
    const now = Date.now();
    await modules.check.checkPendingCtReturns({ now: new Date(now + 2 * HOUR_MS) });
    expect(emails().filter(({ data }) => data.reference === "AAAA0003")).toHaveLength(0);
    await modules.check.checkPendingCtReturns({ now: new Date(now + 3 * HOUR_MS) });
    await modules.check.checkPendingCtReturns({ now: new Date(now + 4 * HOUR_MS) });
    expect(emails().filter(({ data }) => data.reference === "AAAA0003")).toHaveLength(1);
  });

  test("a return the page settles while the check waits for HMRC keeps its answer, and no email says it waits", async () => {
    await sendReturn("AAAA0004", { userSub: "filer-4" });
    let checkIsAsking;
    const checkAsked = new Promise((resolve) => (checkIsAsking = resolve));
    let answerTheCheck;
    const checkMayGoOn = new Promise((resolve) => (answerTheCheck = resolve));
    hmrc.answer = async (xml) => {
      if (!xml.includes("AAAA0004")) return ACKNOWLEDGEMENT;
      checkIsAsking();
      await checkMayGoOn;
      return ACKNOWLEDGEMENT;
    };
    const check = modules.check.checkPendingCtReturns({ now: new Date(Date.now() + 5 * HOUR_MS) });
    await checkAsked;
    hmrcAnswers(REFUSAL);
    const page = await modules.status.pollCtSubmission({ userSub: "filer-4", correlationId: "AAAA0004" });
    expect(page.data.statusCode).toBe("REJECT");
    answerTheCheck();
    await check;
    expect(emails().filter(({ data }) => data.reference === "AAAA0004")).toHaveLength(0);
    expect((await modules.requests.getAsyncRequest("filer-4", "AAAA0004", tableName)).status).toBe("failed");
  });

  test("the refusal email reads in the filer's language and names only the return, its company and HMRC's reason", async () => {
    await sendReturn("AAAA0005", { userSub: "filer-5" });
    hmrcAnswers(REFUSAL);
    await modules.check.checkPendingCtReturns({ now: new Date(Date.now() + 6 * HOUR_MS) });
    const [email] = emails().filter(({ data }) => data.reference === "AAAA0005");
    const message = modules.templates.buildCustomerEmail({ kind: email.kind, data: email.data, baseUrl: "https://submit.test/" });
    expect(message.subject).toBe("Gwrthododd CThEF eich Ffurflen Dreth y Cwmni");
    expect(message.text).toContain("9043: Box 145 holds […] and must agree with Box 235");
    expect(Object.keys(email).sort()).toEqual(["data", "kind", "synthetic", "userSub"]);
    expect(Object.keys(email.data).sort()).toEqual(
      ["companyName", "companyNumber", "language", "periodEnd", "reasons", "reference", "regulator", "sentAt"].sort(),
    );
    for (const held of [JSON.stringify(email), message.text, message.html]) {
      expect(held).not.toContain(TURNOVER);
      expect(held).not.toContain("8596148860");
    }
  });
});

describe("System: a Companies House filing's emails", () => {
  const FILING = { companyNumber: "01234567", periodEnd: "2026-03-31", chargeActivityId: "file-micro-entity-accounts" };
  const file = (submissionNumber, userSub) =>
    modules.filings.recordSubmissionInProgress({ userSub, submissionNumber, kind: "accounts", data: FILING, underOwnPresenter: false });
  const forFiling = (submissionNumber) => emails().filter(({ data }) => data.reference === submissionNumber);
  const daysOn = (days) => new Date(Date.now() + days * 24 * HOUR_MS);
  const runTwice = (now) =>
    Promise.all([modules.filingEmails.emailFilersAboutFilings({ now }), modules.filingEmails.emailFilersAboutFilings({ now })]);

  test("two deployments ask once for each of a waiting filing's emails", async () => {
    await file("SYS101", "director-1");
    await runTwice(daysOn(0));
    expect(forFiling("SYS101")).toHaveLength(0);
    await runTwice(daysOn(8));
    await runTwice(daysOn(9));
    await runTwice(daysOn(70));
    await runTwice(daysOn(71));
    expect(forFiling("SYS101").map(({ kind }) => kind)).toEqual(["filing-waiting", "filing-no-answer"]);
  });

  test("two deployments ask once for the email of a rejection the presenter poll recorded", async () => {
    await file("SYS102", "director-2");
    const persistedRequest = await modules.requests.getAsyncRequest("director-2", "SYS102", tableName);
    const status = {
      submissionNumber: "SYS102",
      statusCode: "REJECT",
      rejections: [{ rejectCode: "3", description: "The balance sheet total 91234 does not agree", instanceNumber: "1" }],
    };
    const record = () =>
      modules.filingStatus.recordSubmissionStatus({
        userSub: "director-2",
        submissionNumber: "SYS102",
        persistedRequest,
        status,
        kind: "accounts",
        onSchedule: true,
      });
    const recorded = await Promise.all([record(), record()]);
    expect(recorded.filter((outcome) => outcome.recorded)).toHaveLength(1);
    await runTwice(daysOn(0));
    await runTwice(daysOn(1));
    expect(forFiling("SYS102")).toHaveLength(1);
    expect(forFiling("SYS102")[0].data.reasons).toEqual([{ code: "3", text: "The balance sheet total […] does not agree" }]);
  });
});
