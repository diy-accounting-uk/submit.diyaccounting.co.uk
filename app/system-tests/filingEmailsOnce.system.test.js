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
const receiptsTableName = "filing-emails-receipts-system-test";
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
  const { ensureAsyncRequestsTableExists, ensureReceiptsTableExists } = await import("../bin/dynamodb.js");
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
    RECEIPTS_DYNAMODB_TABLE_NAME: receiptsTableName,
    COMPANIES_HOUSE_GATEWAY_TEST: "false",
    USER_SUB_HASH_SALT: JSON.stringify({ current: "v1", versions: { v1: "filing-emails-system-test" } }),
  });
  await ensureAsyncRequestsTableExists(tableName, endpoint);
  await ensureReceiptsTableExists(receiptsTableName, endpoint);

  modules = {
    hasher: await import("@app/services/subHasher.js"),
    dynamo: await import("@app/lib/dynamoDbClient.js"),
    requests: await import("@app/data/dynamoDbAsyncRequestRepository.js"),
    receipts: await import("@app/data/dynamoDbReceiptRepository.js"),
    pendingReturns: await import("@app/data/dynamoDbCtPendingReturnRepository.js"),
    status: await import("@app/services/hmrcCtSubmissionStatus.js"),
    check: await import("@app/services/hmrcCtPendingReturnCheck.js"),
    filings: await import("@app/services/companiesHouseSubmissionInProgress.js"),
    filingState: await import("@app/data/dynamoDbCompaniesHouseFilingStateRepository.js"),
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

describe("System: the email of a return that HMRC refused, beside the returns that it accepted", () => {
  // The return that sendReturn sends is of company 01234567 for the year to 31 March 2026.
  const accepted = (changes = {}) => ({
    kind: "company-tax-return",
    receiptKind: "ct-return",
    formRequest: { company: { companyNumber: "01234567" } },
    filed: { boxes: { 2: "01234567", 30: "2025-04-01", 35: "2026-03-31", 145: TURNOVER } },
    ...changes,
  });
  const boxes = (changes) => ({ filed: { boxes: { ...accepted().filed.boxes, ...changes } } });
  let hours = 48;

  async function refusalEmailBeside(correlationId, receipt, clientId) {
    const userSub = `refused-${correlationId}`;
    await sendReturn(correlationId, { userSub });
    if (receipt) await modules.receipts.putReceipt(userSub, `2026-11-26T09:00:00.000Z-${correlationId}F`, receipt, "customer", clientId);
    hmrcAnswers(REFUSAL);
    hours += 1;
    await modules.check.checkPendingCtReturns({ now: new Date(Date.now() + hours * HOUR_MS) });
    const sent = emails().filter(({ data }) => data.reference === correlationId);
    expect(sent.map(({ kind }) => kind)).toEqual(["filing-refused"]);
    return sent[0];
  }

  test("says not to send it again when HMRC accepted a return for the company and period", async () => {
    const { kind, data } = await refusalEmailBeside("CCCC0001", accepted());
    expect(data.acceptedForThePeriod).toBe(true);
    const { text } = modules.templates.buildCustomerEmail({ kind, data, baseUrl: "https://submit.test/" });
    expect(text).toContain("https://submit.test/cy/companies-house/filings.html?filing=CCCC0001&kind=ct600");
    expect(text).not.toContain("fileCompanyTaxReturn.html");
  });

  test("knows an accepted return whose receipt names its company in box 2 alone", async () => {
    const { data } = await refusalEmailBeside("CCCC0002", accepted({ formRequest: undefined }));
    expect(data.acceptedForThePeriod).toBe(true);
  });

  test.each([
    ["none", "CCCC0003", null],
    ["one of another period", "CCCC0004", accepted(boxes({ 30: "2024-04-01", 35: "2025-03-31" }))],
    [
      "one of another company",
      "CCCC0005",
      accepted({ formRequest: { company: { companyNumber: "00000009" } }, ...boxes({ 2: "00000009" }) }),
    ],
    ["accounts of the company", "CCCC0006", accepted({ kind: "companies-house-accounts", receiptKind: "accounts" })],
    ["one filed for a client", "CCCC0007", accepted(), "client-1"],
  ])("offers to correct and send it again beside %s", async (_, correlationId, receipt, clientId) => {
    const { kind, data } = await refusalEmailBeside(correlationId, receipt, clientId);
    expect(data).not.toHaveProperty("acceptedForThePeriod");
    const { text } = modules.templates.buildCustomerEmail({ kind, data, baseUrl: "https://submit.test/" });
    expect(text).toContain("https://submit.test/cy/companies-house/fileCompanyTaxReturn.html");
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

// Records as a release without these emails left them: no language, no mark, no email owed and no time a page asked.
describe("System: the first run finds filings that an earlier release recorded", () => {
  const setCreatedAt = (key, createdAt) =>
    modules.dynamo.executeDynamoDbCommand(
      (module) =>
        new module.UpdateCommand({
          TableName: tableName,
          Key: key,
          UpdateExpression: "SET createdAt = :createdAt",
          ExpressionAttributeValues: { ":createdAt": createdAt },
        }),
    );
  const agoOf = (hours) => new Date(Date.now() - hours * HOUR_MS);
  const requestKey = (userSub, requestId) => ({ hashedSub: modules.hasher.hashSub(userSub), requestId });
  const kindsFor = (reference) =>
    emails()
      .filter(({ data }) => data.reference === reference)
      .map(({ kind }) => kind);

  async function oldReturn(correlationId, { sentHoursAgo, status = "pending", data = {} }) {
    const sentAt = agoOf(sentHoursAgo);
    await modules.pendingReturns.putPendingCtReturn({ correlationId, userSub: "old-filer", sentAt });
    const pending = {
      kind: "company-tax-return",
      pollUrl: "https://hmrc.test/poll",
      messageClass: "HMRC-CT-CT600",
      utr: "8596148860",
      irmark: "ABC",
    };
    await modules.requests.putAsyncRequest("old-filer", correlationId, status, { ...pending, ...data }, tableName);
    await setCreatedAt(requestKey("old-filer", correlationId), sentAt.toISOString());
  }

  async function oldFiling(submissionNumber, { sentDaysAgo, settled }) {
    const sentAt = agoOf(sentDaysAgo * 24).toISOString();
    await modules.filings.recordSubmissionInProgress({
      userSub: "old-director",
      submissionNumber,
      kind: "accounts",
      underOwnPresenter: false,
    });
    await setCreatedAt(requestKey("old-director", submissionNumber), sentAt);
    await setCreatedAt(modules.filingState.pendingFilingKey(submissionNumber), sentAt);
    if (settled) {
      await modules.filingState.claimFinalStatus(submissionNumber);
      await modules.requests.putAsyncRequest("old-director", submissionNumber, settled.status, settled.data, tableName);
    }
  }

  const twoReturnRuns = async (minutes) => twoRunsAtOnce(new Date(Date.now() + minutes * 60 * 1000));

  test("a return that has waited more than 24 hours gets one email that it waits, in English", async () => {
    await oldReturn("BBBB0001", { sentHoursAgo: 72 });
    hmrcAnswers(ACKNOWLEDGEMENT);
    await twoReturnRuns(600);
    await twoReturnRuns(660);
    expect(kindsFor("BBBB0001")).toEqual(["filing-waiting"]);
    const [{ kind, data }] = emails().filter((email) => email.data.reference === "BBBB0001");
    const { subject, text } = modules.templates.buildCustomerEmail({ kind, data, baseUrl: "https://submit.test/" });
    expect(subject).toBe("HMRC is still checking your Company Tax Return");
    expect(text).not.toMatch(/undefined|null|Not set|Invalid/);
  });

  test("a return that has waited more than 30 days gets one email that HMRC gave no answer, and none that it waits", async () => {
    await oldReturn("BBBB0002", { sentHoursAgo: 30 * 24 + 5 });
    hmrcAnswers(ACKNOWLEDGEMENT);
    await twoReturnRuns(720);
    await twoReturnRuns(780);
    expect(kindsFor("BBBB0002")).toEqual(["filing-no-answer"]);
  });

  test.each([
    ["accepted", "BBBB0003", "completed", "ACCEPT"],
    ["refused", "BBBB0004", "failed", "REJECT"],
    ["left with no answer", "BBBB0005", "failed", "NO_ANSWER"],
  ])("a return already %s gets no email, though its marker is still there", async (_, correlationId, status, statusCode) => {
    await oldReturn(correlationId, { sentHoursAgo: 72, status, data: { statusCode } });
    hmrcAnswers(ACKNOWLEDGEMENT);
    await modules.check.checkPendingCtReturns({ now: new Date(Date.now() + 14 * HOUR_MS) });
    expect(kindsFor(correlationId)).toEqual([]);
    expect((await modules.pendingReturns.listPendingCtReturns()).map((marker) => marker.correlationId)).not.toContain(correlationId);
  });

  const twoFilingRuns = () => Promise.all([modules.filingEmails.emailFilersAboutFilings(), modules.filingEmails.emailFilersAboutFilings()]);

  test("a Companies House filing that has waited more than a working day gets one email that it waits", async () => {
    await oldFiling("OLD001", { sentDaysAgo: 9 });
    await twoFilingRuns();
    await twoFilingRuns();
    expect(kindsFor("OLD001")).toEqual(["filing-waiting"]);
    const [{ kind, data }] = emails().filter((email) => email.data.reference === "OLD001");
    const { text } = modules.templates.buildCustomerEmail({ kind, data, baseUrl: "https://submit.test/" });
    expect(text).not.toMatch(/undefined|null|Not set|Invalid/);
  });

  test("a Companies House filing that has waited more than 30 working days gets one email that there is no answer", async () => {
    await oldFiling("OLD002", { sentDaysAgo: 70 });
    await twoFilingRuns();
    await twoFilingRuns();
    expect(kindsFor("OLD002")).toEqual(["filing-no-answer"]);
  });

  test("a Companies House filing older than the 90 days that Companies House answers for gets no email", async () => {
    await oldFiling("OLD003", { sentDaysAgo: 91 });
    await twoFilingRuns();
    expect(kindsFor("OLD003")).toEqual([]);
    const { emailOutcomes } = await modules.filingEmails.emailFilersAboutFilings();
    expect(emailOutcomes.map(({ submissionNumber }) => submissionNumber)).not.toContain("OLD003");
  });

  test.each([
    ["accepted", "OLD004", { status: "completed", data: { kind: "accounts", statusCode: "ACCEPT" } }],
    ["rejected", "OLD005", { status: "failed", data: { kind: "accounts", statusCode: "REJECT", rejections: [{ rejectCode: "3" }] } }],
    ["refused by the gateway at once", "OLD006", { status: "failed", data: { kind: "accounts" } }],
  ])("a Companies House filing already %s gets no email and is not looked at again", async (_, submissionNumber, settled) => {
    await oldFiling(submissionNumber, { sentDaysAgo: 40, settled });
    await twoFilingRuns();
    expect(kindsFor(submissionNumber)).toEqual([]);
    const { emailOutcomes } = await modules.filingEmails.emailFilersAboutFilings();
    expect(emailOutcomes.map((outcome) => outcome.submissionNumber)).not.toContain(submissionNumber);
  });
});

describe("System: a waiting Companies House filing that a later one replaced", () => {
  const ACCOUNTS = { companyNumber: "01234567", periodEnd: "2026-03-31" };
  const inDays = (days) => new Date(Date.now() + days * 24 * HOUR_MS);
  const file = (userSub, submissionNumber, { kind = "accounts", data = ACCOUNTS } = {}) =>
    modules.filings.recordSubmissionInProgress({ userSub, submissionNumber, kind, data, underOwnPresenter: false });
  async function accept(userSub, submissionNumber, { kind = "accounts", companyNumber = "01234567" } = {}) {
    const persistedRequest = await modules.requests.getAsyncRequest(userSub, submissionNumber, tableName);
    const status = { submissionNumber, statusCode: "ACCEPT", ...(companyNumber ? { companyNumber } : {}), rejections: [] };
    await modules.filingStatus.recordSubmissionStatus({ userSub, submissionNumber, persistedRequest, status, kind });
  }
  const kindsFor = (reference) =>
    emails()
      .filter(({ data }) => data.reference === reference)
      .map(({ kind }) => kind);
  const run = (days) => modules.filingEmails.emailFilersAboutFilings({ now: inDays(days) });
  const dataFor = (reference) => emails().find(({ data }) => data.reference === reference).data;

  test("a filing whose replacement was accepted gets no wait email and no no-answer email", async () => {
    await file("replacer-1", "REP001");
    await file("replacer-1", "REP002");
    await accept("replacer-1", "REP002");
    const { emailOutcomes } = await run(8);
    await run(70);
    expect(emailOutcomes).toContainEqual({ submissionNumber: "REP001", outcome: "replaced" });
    expect(kindsFor("REP001")).toEqual([]);
  });

  test("a filing replaced after its wait email gets no no-answer email", async () => {
    await file("replacer-2", "REP011");
    await run(8);
    await file("replacer-2", "REP012");
    await accept("replacer-2", "REP012");
    await run(70);
    expect(kindsFor("REP011")).toEqual(["filing-waiting"]);
  });

  async function rejectOnSchedule(userSub, submissionNumber, { kind = "accounts" } = {}) {
    const persistedRequest = await modules.requests.getAsyncRequest(userSub, submissionNumber, tableName);
    const status = {
      submissionNumber,
      statusCode: "REJECT",
      rejections: [{ rejectCode: "3", description: "These accounts are already filed", instanceNumber: "1" }],
    };
    await modules.filingStatus.recordSubmissionStatus({ userSub, submissionNumber, persistedRequest, status, kind, onSchedule: true });
  }

  test("a filing rejected after its replacement was accepted gets no refusal email, and is not looked at again", async () => {
    await file("replacer-10", "REP101");
    await file("replacer-10", "REP102");
    await accept("replacer-10", "REP102");
    await rejectOnSchedule("replacer-10", "REP101");
    await run(0);
    expect(kindsFor("REP101")).toEqual([]);
    const { emailOutcomes } = await run(0);
    expect(emailOutcomes.map(({ submissionNumber }) => submissionNumber)).not.toContain("REP101");
  });

  test("a rejected filing whose later filing is not accepted gets its refusal email", async () => {
    await file("replacer-11", "REP111");
    await file("replacer-11", "REP112");
    await rejectOnSchedule("replacer-11", "REP111");
    await run(0);
    expect(kindsFor("REP111")).toEqual(["filing-refused"]);
  });

  test("the rejection of a second filing is told, though the first was accepted after the second was sent", async () => {
    await file("replacer-12", "REP121");
    await new Promise((resolve) => setTimeout(resolve, 5));
    await file("replacer-12", "REP122");
    await accept("replacer-12", "REP121");
    await rejectOnSchedule("replacer-12", "REP122");
    await run(0);
    expect(kindsFor("REP122")).toEqual(["filing-refused"]);
    expect(dataFor("REP122")).toMatchObject({ acceptedForThePeriod: true });
  });

  test("a rejected form with no period gets its refusal email, though a later one was accepted", async () => {
    const officer = { kind: "officer-change", data: { companyNumber: "01234567" } };
    await file("replacer-13", "REP131", officer);
    await file("replacer-13", "REP132", officer);
    await accept("replacer-13", "REP132", { kind: "officer-change" });
    await rejectOnSchedule("replacer-13", "REP131", { kind: "officer-change" });
    await run(0);
    expect(kindsFor("REP131")).toEqual(["filing-refused"]);
    expect(dataFor("REP131")).toMatchObject({ acceptedSince: true });
  });

  test("a rejected statement beside a later-dated one accepted since says so, and beside none asks to file it again", async () => {
    const statement = (madeUpDate) => ({ kind: "confirmation-statement", data: { companyNumber: "01234567", madeUpDate } });
    const kind = "confirmation-statement";
    await file("replacer-14", "REP141", statement("2026-06-01"));
    await file("replacer-14", "REP142", statement("2026-06-03"));
    await accept("replacer-14", "REP142", { kind });
    await rejectOnSchedule("replacer-14", "REP141", { kind });
    await file("replacer-15", "REP151", statement("2026-06-01"));
    await rejectOnSchedule("replacer-15", "REP151", { kind });
    await run(0);
    expect(dataFor("REP141")).toMatchObject({ acceptedSince: true });
    expect(dataFor("REP151")).not.toHaveProperty("acceptedSince");
    expect(dataFor("REP151")).not.toHaveProperty("acceptedForThePeriod");
  });

  test("a later filing that is not accepted yet replaces nothing", async () => {
    await file("replacer-3", "REP021");
    await file("replacer-3", "REP022");
    await run(8);
    expect(kindsFor("REP021")).toEqual(["filing-waiting"]);
  });

  test("an accepted filing that was sent earlier replaces nothing", async () => {
    await file("replacer-4", "REP031");
    await accept("replacer-4", "REP031");
    await file("replacer-4", "REP032");
    await run(8);
    expect(kindsFor("REP032")).toEqual(["filing-waiting"]);
  });

  test.each([
    ["another company", "REP041", { data: { ...ACCOUNTS, companyNumber: "00000009" } }, { companyNumber: "00000009" }],
    ["another period", "REP051", { data: { ...ACCOUNTS, periodEnd: "2025-03-31" } }, {}],
    [
      "another form",
      "REP061",
      { kind: "confirmation-statement", data: { companyNumber: "01234567", madeUpDate: "2026-03-31" } },
      { kind: "confirmation-statement" },
    ],
    ["a revision", "REP071", { data: { ...ACCOUNTS, amended: true } }, {}],
    ["a company that its receipt does not name", "REP081", {}, { companyNumber: null }],
  ])("a later accepted filing of %s replaces nothing", async (_, submissionNumber, later, acceptance) => {
    const userSub = `replacer-${submissionNumber}`;
    const laterNumber = submissionNumber.replace(/1$/, "2");
    await file(userSub, submissionNumber);
    await file(userSub, laterNumber, later);
    await accept(userSub, laterNumber, acceptance);
    await run(8);
    expect(kindsFor(submissionNumber)).toEqual(["filing-waiting"]);
  });

  test("a form with no period cannot tell a replacement from a second filing, so its email goes", async () => {
    const officer = { kind: "officer-change", data: { companyNumber: "01234567" } };
    await file("replacer-9", "REP091", officer);
    await file("replacer-9", "REP092", officer);
    await accept("replacer-9", "REP092", { kind: "officer-change" });
    await run(8);
    expect(kindsFor("REP091")).toEqual(["filing-waiting"]);
  });
});
