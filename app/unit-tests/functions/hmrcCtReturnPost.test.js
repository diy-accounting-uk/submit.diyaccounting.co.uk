// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/hmrcCtReturnPost.test.js
import { describe, test, beforeAll, beforeEach, afterEach, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { buildLambdaEvent } from "@app/test-helpers/eventBuilders.js";
import { setupTestEnv, parseResponseBody } from "@app/test-helpers/mockHelpers.js";
import { buildCtReturnBodyFromBook, buildLongPeriodRequestBody } from "@app/test-helpers/ctReturnFixture.js";
import { submissionLockTable } from "@app/test-helpers/submissionLockTable.js";
import { hashSub } from "@app/services/subHasher.js";
import { extractAndValidateCtReturnParameters, buildCtReturnDocuments } from "@app/services/hmrcCtReturnRequest.js";
import { TRANSACTION_ENGINE_TEST_SUBMISSION_URL, CT_MESSAGE_MAX_BYTES } from "@app/services/hmrcTransactionEngine.js";

const packageJson = JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url)));

const mockSend = vi.fn();

vi.mock("@aws-sdk/lib-dynamodb", () => {
  class QueryCommand {
    constructor(input) {
      this.input = input;
    }
  }
  return {
    DynamoDBDocumentClient: { from: () => ({ send: mockSend }) },
    QueryCommand,
    PutCommand: class {
      constructor(input) {
        this.input = input;
      }
    },
    GetCommand: class {
      constructor(input) {
        this.input = input;
      }
    },
    UpdateCommand: class {
      constructor(input) {
        this.input = input;
      }
    },
  };
});

// The writes of the request and its marker, leaving out the lock a filing takes on its company and period.
// The writes of a return that HMRC has: neither its lock nor the request stored before the send.
function requestUpdates(lib) {
  return mockSend.mock.calls
    .map(([cmd]) => cmd)
    .filter((cmd) => cmd instanceof lib.UpdateCommand && !String(cmd.input.Key?.requestId).startsWith("lock#"))
    .filter((cmd) => cmd.input.ExpressionAttributeValues?.[":status"] !== "sending");
}

const mockSealFor = vi.fn(async (purpose, value, boundTo) => `sealed(${purpose}|${boundTo}|${value.userSub})`);
vi.mock("@app/lib/codesSeal.js", () => ({ sealFor: (...args) => mockSealFor(...args), openFor: vi.fn() }));

vi.mock("@aws-sdk/client-dynamodb", () => ({
  DynamoDBClient: class {
    constructor() {}
  },
}));

const mockEventBridgeSend = vi.fn().mockResolvedValue({});
vi.mock("@aws-sdk/client-eventbridge", () => ({
  EventBridgeClient: class {
    send(...args) {
      return mockEventBridgeSend(...args);
    }
  },
  PutEventsCommand: class {
    constructor(input) {
      this.input = input;
    }
  },
}));

vi.mock("node:timers/promises", () => ({ setTimeout: vi.fn().mockResolvedValue(undefined) }));

const mockPostToTransactionEngine = vi.fn();
let buildSubmissionOverride;
vi.mock("@app/services/hmrcTransactionEngine.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    postToTransactionEngine: (...args) => mockPostToTransactionEngine(...args),
    buildCt600SubmissionRequest: (...args) =>
      buildSubmissionOverride ? buildSubmissionOverride(...args) : actual.buildCt600SubmissionRequest(...args),
  };
});

let jointActivityOverride;
let revisedActivityOverride;
vi.mock("@app/services/productCatalog.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    loadCatalogFromRoot: (...args) => {
      const catalog = actual.loadCatalogFromRoot(...args);
      if (!jointActivityOverride && !revisedActivityOverride) return catalog;
      const activities = catalog.activities.map((activity) => {
        if (activity.id === "file-company-tax-return-with-accounts") return { ...activity, ...jointActivityOverride };
        if (activity.id === "file-revised-accounts") return { ...activity, ...revisedActivityOverride };
        return activity;
      });
      return { ...catalog, activities };
    },
  };
});

const mockLogs = [];
const mockErrorLogs = [];
vi.mock("@app/lib/logger.js", async (importOriginal) => {
  const actual = await importOriginal();
  const record = (obj) => mockLogs.push(JSON.stringify(obj));
  const recordError = (obj) => {
    record(obj);
    mockErrorLogs.push(JSON.stringify(obj));
  };
  return {
    ...actual,
    createLogger: () => ({ info: record, warn: record, error: recordError, debug: record, trace: record, fatal: recordError }),
  };
});

import { ingestHandler as hmrcCtReturnPostHandler } from "@app/functions/hmrc/hmrcCtReturnPost.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PASSWORD = "gateway-password-9";
const USER_ID = "gateway-user-9";
const CORRELATION_ID = "46DCD4CC7E194088B99857931C185829";

function acknowledgementXml(endPoint = "https://test-transaction-engine.tax.service.gov.uk/poll") {
  return `<?xml version="1.0"?><GovTalkMessage xmlns="http://www.govtalk.gov.uk/CM/envelope"><EnvelopeVersion>2.0</EnvelopeVersion><Header><MessageDetails><Class>HMRC-CT-CT600</Class><Qualifier>acknowledgement</Qualifier><Function>submit</Function><CorrelationID>${CORRELATION_ID}</CorrelationID><ResponseEndPoint PollInterval="7">${endPoint}</ResponseEndPoint><Transformation>XML</Transformation></MessageDetails><SenderDetails/></Header><GovTalkDetails><Keys/></GovTalkDetails><Body/></GovTalkMessage>`;
}

const GATEWAY_ERROR_XML = `<?xml version="1.0"?><GovTalkMessage xmlns="http://www.govtalk.gov.uk/CM/envelope"><EnvelopeVersion>2.0</EnvelopeVersion><Header><MessageDetails><Class>HMRC-CT-CT600</Class><Qualifier>error</Qualifier><Function>submit</Function><CorrelationID></CorrelationID><Transformation>XML</Transformation></MessageDetails><SenderDetails/></Header><GovTalkDetails><Keys/><GovTalkErrors><Error><RaisedBy>Gateway</RaisedBy><Number>1046</Number><Type>fatal</Type><Text>Authentication Failure</Text><Location></Location></Error></GovTalkErrors></GovTalkDetails><Body/></GovTalkMessage>`;

let baseBody;

function buildEvent({
  body = { ...baseBody, gatewayUserId: USER_ID, gatewayPassword: PASSWORD },
  headers = {},
  authorizer,
  method = "POST",
} = {}) {
  const options = {
    method,
    path: "/api/v1/hmrc/ct/return",
    body,
    headers: { Authorization: "Bearer test-cognito-token", ...headers },
  };
  if (authorizer !== undefined) options.authorizer = authorizer;
  return buildLambdaEvent(options);
}

const submittedActivityDetails = () =>
  mockEventBridgeSend.mock.calls
    .flatMap(([command]) => command.input?.Entries ?? [])
    .map((entry) => JSON.parse(entry.Detail))
    .filter((detail) => detail.event === "hmrc-ct-return-submitted");

// A DATA_RESPONSE from the Transaction Engine listing the submissions it holds.
const dataResponseXml = (records = "") =>
  `<?xml version="1.0"?><GovTalkMessage xmlns="http://www.govtalk.gov.uk/CM/envelope"><EnvelopeVersion>2.0</EnvelopeVersion><Header><MessageDetails><Class>HMRC-CT-CT600</Class><Qualifier>response</Qualifier><Function>list</Function><CorrelationID></CorrelationID></MessageDetails><SenderDetails/></Header><GovTalkDetails><Keys/></GovTalkDetails><Body><StatusReport><SenderID/><StartTimeStamp/><EndTimeStamp/>${records}</StatusReport></Body></GovTalkMessage>`;

describe("hmrcCtReturnPost ingestHandler", () => {
  beforeAll(async () => {
    const body = await buildCtReturnBodyFromBook();
    const request = extractAndValidateCtReturnParameters({ body: JSON.stringify(body) }, [], {
      requireGatewayCredentials: false,
      requireReviewedBoxes: false,
    });
    baseBody = { ...body, reviewedBoxes: buildCtReturnDocuments(request).boxes };
  });

  beforeEach(() => {
    Object.assign(
      process.env,
      setupTestEnv({
        ENVIRONMENT_NAME: "test",
        COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME: "test-companies-house-accounts-async-requests-table",
        HMRC_CT_VENDOR_ID: "1000",
        HMRC_CT_GATEWAY_TEST: "true",
      }),
    );
    delete process.env.HMRC_TRANSACTION_ENGINE_URL;
    vi.clearAllMocks();
    mockLogs.length = 0;
    mockErrorLogs.length = 0;
    jointActivityOverride = undefined;
    revisedActivityOverride = undefined;
    mockEventBridgeSend.mockResolvedValue({});
    mockSend.mockImplementation(async (cmd) => {
      const lib = await import("@aws-sdk/lib-dynamodb");
      if (cmd instanceof lib.QueryCommand) {
        return { Items: [{ bundleId: "resident-pro", subscriptionStatus: "active", tokensGranted: 100, tokensConsumed: 0 }], Count: 1 };
      }
      return {};
    });
    mockPostToTransactionEngine.mockResolvedValue({ ok: true, status: 200, data: acknowledgementXml(), headers: {}, duration: 1 });
  });

  afterEach(() => {
    delete process.env.HMRC_TRANSACTION_ENGINE_URL;
  });

  test("posts the signed CT600 to the External Test Service and records a pending request", async () => {
    const response = await hmrcCtReturnPostHandler(buildEvent());
    expect(response.statusCode).toBe(201);
    const body = parseResponseBody(response);
    expect(body.correlationId).toBe(CORRELATION_ID);
    expect(body.irmark).toMatch(/^[A-Z2-7]{32}$/);
    expect(body.pollIntervalSeconds).toBe(7);

    const [url, xml] = mockPostToTransactionEngine.mock.calls[0];
    expect(url).toBe(TRANSACTION_ENGINE_TEST_SUBMISSION_URL);
    expect(xml).toContain(`<SenderID>${USER_ID}</SenderID>`);
    expect(xml).toContain(`<Value>${PASSWORD}</Value>`);
    expect(xml).toContain("<GatewayTest>1</GatewayTest>");
    expect(xml).toContain(`<Version>${packageJson.version}</Version>`);
    expect(xml).toMatch(/<IRmark Type="generic">[A-Za-z0-9+/]{27}=<\/IRmark>/);

    const lib = await import("@aws-sdk/lib-dynamodb");
    const update = requestUpdates(lib)[0];
    expect(update.input.Key.requestId).toBe(CORRELATION_ID);
    expect(update.input.ExpressionAttributeValues[":status"]).toBe("pending");
    expect(update.input.ExpressionAttributeValues[":data"]).toMatchObject({
      kind: "company-tax-return",
      pollUrl: "https://test-transaction-engine.tax.service.gov.uk/poll",
      irmark: body.irmark,
      utr: baseBody.utr,
      gatewayTest: true,
    });
    expect(JSON.stringify(update.input)).not.toContain(PASSWORD);
    expect(JSON.stringify(update.input)).not.toContain(USER_ID);
  });

  test("keeps the pending request 31 days from sending and gives the scheduled check a marker with the sealed filer", async () => {
    const before = Math.floor(Date.now() / 1000);
    const response = await hmrcCtReturnPostHandler(buildEvent());
    expect(response.statusCode).toBe(201);
    const lib = await import("@aws-sdk/lib-dynamodb");
    const [pending, marker] = requestUpdates(lib);
    const ttl = pending.input.ExpressionAttributeValues[":ttl"];
    expect(ttl).toBeGreaterThanOrEqual(before + 31 * 86400);
    expect(ttl).toBeLessThanOrEqual(Math.floor(Date.now() / 1000) + 31 * 86400);
    expect(marker.input.Key).toEqual({ hashedSub: "hmrc-ct-pending", requestId: CORRELATION_ID });
    expect(marker.input.ExpressionAttributeValues[":sealedFiler"]).toBe(
      `sealed(hmrc-ct-pending-filer|hmrc-ct-pending#${CORRELATION_ID}|test-sub)`,
    );
    expect(Date.parse(marker.input.ExpressionAttributeValues[":sentAt"])).toBeGreaterThanOrEqual(before * 1000);
  });

  test("a marker that cannot be written leaves the return filed and pending", async () => {
    mockSealFor.mockRejectedValueOnce(new Error("Missing required environment variable MCP_OAUTH_BLOB_KEY_SECRET_ARN"));
    const response = await hmrcCtReturnPostHandler(buildEvent());
    expect(response.statusCode).toBe(201);
    expect(submittedActivityDetails()).toHaveLength(1);
  });

  test("the submitted activity event carries HMRC's correlation ID and the IRmark, and sets the lake columns", async () => {
    const response = await hmrcCtReturnPostHandler(buildEvent());
    const body = parseResponseBody(response);
    const submitted = submittedActivityDetails();
    expect(submitted).toHaveLength(1);
    expect(submitted[0]).toMatchObject({
      outcome: "success",
      activityId: "file-company-tax-return",
      hmrcStatus: "acknowledgement",
      correlationId: CORRELATION_ID,
      irmark: body.irmark,
      transactionId: body.transactionId,
    });
    expect(submitted[0].receiptId).toBeUndefined();
  });

  test("resolves a relative poll end point against the submission URL and forwards Gov-Test-Scenario", async () => {
    process.env.HMRC_TRANSACTION_ENGINE_URL = "http://localhost:9000/hmrc-transaction-engine/submission";
    mockPostToTransactionEngine.mockResolvedValue({
      ok: true,
      status: 200,
      data: acknowledgementXml("/hmrc-transaction-engine/poll"),
      headers: {},
      duration: 1,
    });
    const response = await hmrcCtReturnPostHandler(buildEvent({ headers: { "Gov-Test-Scenario": "CT600_REJECT_IRMARK" } }));
    expect(response.statusCode).toBe(201);
    expect(mockPostToTransactionEngine.mock.calls[0][0]).toBe("http://localhost:9000/hmrc-transaction-engine/submission");
    expect(mockPostToTransactionEngine.mock.calls[0][2]).toEqual({ "Gov-Test-Scenario": "CT600_REJECT_IRMARK" });

    const lib = await import("@aws-sdk/lib-dynamodb");
    const update = requestUpdates(lib)[0];
    expect(update.input.ExpressionAttributeValues[":data"].pollUrl).toBe("http://localhost:9000/hmrc-transaction-engine/poll");
  });

  test("refuses a return whose accounts carry no going concern answer, as the accounts routes do", async () => {
    const errors = [];
    const { goingConcernBasis, ...smallCompany } = baseBody.smallCompany;
    expect(goingConcernBasis).toBe("going-concern");
    extractAndValidateCtReturnParameters({ body: JSON.stringify({ ...baseBody, smallCompany }) }, errors, {
      requireGatewayCredentials: false,
      requireReviewedBoxes: false,
    });
    expect(errors).toEqual([expect.stringContaining("Missing or invalid smallCompany.goingConcernBasis")]);
  });

  describe("the message size limit", () => {
    afterEach(() => {
      buildSubmissionOverride = undefined;
    });

    function builderReturning(bytes) {
      return () => ({ xml: "x".repeat(bytes), irmark: { base32: "A".repeat(32) }, transactionId: "ABCDEF" });
    }

    test("sends a message of exactly the limit", async () => {
      buildSubmissionOverride = builderReturning(CT_MESSAGE_MAX_BYTES);
      const response = await hmrcCtReturnPostHandler(buildEvent());
      expect(response.statusCode).toBe(201);
      expect(mockPostToTransactionEngine).toHaveBeenCalledTimes(1);
    });

    test("answers 400 and sends nothing for a message one byte over the limit", async () => {
      buildSubmissionOverride = builderReturning(CT_MESSAGE_MAX_BYTES + 1);
      const response = await hmrcCtReturnPostHandler(buildEvent());
      expect(response.statusCode).toBe(400);
      expect(parseResponseBody(response).message).toContain("Nothing was sent");
      expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
      const lib = await import("@aws-sdk/lib-dynamodb");
      expect(requestUpdates(lib).length > 0).toBe(false);
    });
  });

  describe("errors HMRC raises only on the live service", () => {
    const LIVE_ONLY_ERRORS = [
      ["1608", "The IRmark is not valid for this message."],
      ["1610", "The message could not be processed on the live service."],
      ["1611", "There must be an existing successfully processed return for the same UTR and accounting period."],
      ["1612", "The submission was refused on the live service."],
      ["3300", "A business rule only the live service checks has failed."],
      ["3304", "A second business rule only the live service checks has failed."],
      ["7752", "A document rule only the live service checks has failed."],
    ];

    test.each(LIVE_ONLY_ERRORS)("answers 502 with HMRC's error %s and its text", async (number, text) => {
      const xml = GATEWAY_ERROR_XML.replace("<Number>1046</Number>", `<Number>${number}</Number>`).replace("Authentication Failure", text);
      mockPostToTransactionEngine.mockResolvedValue({ ok: true, status: 200, data: xml, headers: {}, duration: 1 });
      const response = await hmrcCtReturnPostHandler(buildEvent());
      expect(response.statusCode).toBe(502);
      expect(parseResponseBody(response).errors[0]).toMatchObject({ number, text });
    });
  });

  test("answers 409 naming the boxes that differ from the reviewed boxes, and calls nothing", async () => {
    const reviewedBoxes = { ...baseBody.reviewedBoxes, 155: baseBody.reviewedBoxes[155] + 1 };
    const response = await hmrcCtReturnPostHandler(
      buildEvent({ body: { ...baseBody, reviewedBoxes, gatewayUserId: USER_ID, gatewayPassword: PASSWORD } }),
    );
    expect(response.statusCode).toBe(409);
    const body = parseResponseBody(response);
    expect(body.differingBoxes).toEqual(["155"]);
    expect(body.message).toContain("box 155");
    expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
    expect(JSON.stringify(body)).not.toContain(PASSWORD);
  });

  test("answers 409 when a reviewed box is missing", async () => {
    const { 155: _dropped, ...reviewedBoxes } = baseBody.reviewedBoxes;
    const response = await hmrcCtReturnPostHandler(
      buildEvent({ body: { ...baseBody, reviewedBoxes, gatewayUserId: USER_ID, gatewayPassword: PASSWORD } }),
    );
    expect(response.statusCode).toBe(409);
    expect(parseResponseBody(response).differingBoxes).toContain("155");
  });

  test("answers 400 when reviewedBoxes is absent", async () => {
    const { reviewedBoxes: _removed, ...withoutReviewed } = baseBody;
    const response = await hmrcCtReturnPostHandler(
      buildEvent({ body: { ...withoutReviewed, gatewayUserId: USER_ID, gatewayPassword: PASSWORD } }),
    );
    expect(response.statusCode).toBe(400);
    expect(JSON.stringify(parseResponseBody(response))).toMatch(/reviewedBoxes/);
    expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
  });

  test("logs that a return goes to HMRC, and never the Government Gateway sign-in or anything of the return itself", async () => {
    await hmrcCtReturnPostHandler(buildEvent());
    const logged = mockLogs.join("\n");
    expect(logged).toContain("HMRC Transaction Engine CT600 submission request");
    expect(logged).not.toContain(PASSWORD);
    expect(logged).not.toContain(USER_ID);
    const sent = mockPostToTransactionEngine.mock.calls[0][1];
    const values = [...sent.matchAll(/<(?:CompanyName|Reference|Turnover|Name)>([^<]+)</g)].map(([, value]) => value);
    expect(values).toContain(baseBody.utr);
    expect(values).toContain(baseBody.declarant.name);
    for (const value of values) expect(logged).not.toContain(value);
  });

  const failureEvents = () =>
    mockEventBridgeSend.mock.calls
      .flatMap(([command]) => command.input.Entries.map((entry) => JSON.parse(entry.Detail)))
      .filter((detail) => detail.event === "hmrc-ct-return-failed");

  test("answers 422 with HMRC's number and text, and logs no error, when HMRC refuses the filer's Government Gateway details", async () => {
    mockPostToTransactionEngine.mockResolvedValue({ ok: true, status: 200, data: GATEWAY_ERROR_XML, headers: {}, duration: 1 });
    const response = await hmrcCtReturnPostHandler(buildEvent());
    expect(response.statusCode).toBe(422);
    expect(parseResponseBody(response).errors[0]).toMatchObject({ number: "1046", text: "Authentication Failure" });
    expect(mockErrorLogs).toEqual([]);
    expect(failureEvents()).toHaveLength(1);
    expect(failureEvents()[0]).toMatchObject({
      failure: "government-gateway-details-refused",
      summary: "HMRC refused the filer's Government Gateway details for a Company Tax Return (error 1046: Authentication Failure)",
    });
    expect(JSON.stringify(failureEvents())).not.toContain(PASSWORD);
    expect(JSON.stringify(failureEvents())).not.toContain(USER_ID);
    const lib = await import("@aws-sdk/lib-dynamodb");
    expect(requestUpdates(lib).length > 0).toBe(false);
  });

  test("answers 502 and logs an error when HMRC refuses Submit's own vendor ID", async () => {
    const xml = GATEWAY_ERROR_XML.replace("<Number>1046</Number>", "<Number>1020</Number>").replace(
      "Authentication Failure",
      "The vendor ID is not recognised",
    );
    mockPostToTransactionEngine.mockResolvedValue({ ok: true, status: 200, data: xml, headers: {}, duration: 1 });
    const response = await hmrcCtReturnPostHandler(buildEvent());
    expect(response.statusCode).toBe(502);
    expect(mockErrorLogs.join("\n")).toContain("Responding");
    expect(failureEvents()[0]).toMatchObject({
      failure: "transaction-engine-rejected-submission",
      summary: "HMRC Company Tax Return rejected by the Transaction Engine (error 1020: The vendor ID is not recognised)",
    });
  });

  describe("when the submission reply never comes", () => {
    const sentTransactionId = () => mockPostToTransactionEngine.mock.calls[0][1].match(/<TransactionID>([0-9A-F]+)<\/TransactionID>/)[1];
    const heldRecord = () =>
      `<StatusRecord><TimeStamp>03/11/2026 10:00:01</TimeStamp><CorrelationID>${CORRELATION_ID}</CorrelationID><TransactionID>${sentTransactionId()}</TransactionID><Status>SUBMISSION_ACKNOWLEDGE</Status></StatusRecord>`;
    const activityEvents = () => mockLogs.join("\n");

    test("continues with the held submission's CorrelationID and records it as pending", async () => {
      mockPostToTransactionEngine
        .mockRejectedValueOnce(new Error("timed out"))
        .mockImplementationOnce(async () => ({ ok: true, status: 200, data: dataResponseXml(heldRecord()), headers: {}, duration: 1 }));
      const response = await hmrcCtReturnPostHandler(buildEvent());
      expect(response.statusCode).toBe(201);
      const body = parseResponseBody(response);
      expect(body.correlationId).toBe(CORRELATION_ID);
      expect(body.transactionId).toBe(sentTransactionId());

      const dataRequestXml = mockPostToTransactionEngine.mock.calls[1][1];
      expect(dataRequestXml).toContain("<Function>list</Function>");
      expect(dataRequestXml).toContain(`<SenderID>${USER_ID}</SenderID>`);
      const lib = await import("@aws-sdk/lib-dynamodb");
      const update = requestUpdates(lib)[0];
      expect(update.input.Key.requestId).toBe(CORRELATION_ID);
      expect(update.input.ExpressionAttributeValues[":status"]).toBe("pending");
      expect(update.input.ExpressionAttributeValues[":data"]).toMatchObject({
        kind: "company-tax-return",
        pollUrl: "https://test-transaction-engine.tax.service.gov.uk/submission",
        irmark: body.irmark,
      });
      expect(activityEvents()).not.toContain(PASSWORD);
      expect(submittedActivityDetails()[0]).toMatchObject({ hmrcStatus: "held", correlationId: CORRELATION_ID, irmark: body.irmark });
    });

    test("recovers from an HTTP 504 and from an unreadable reply the same way", async () => {
      for (const lost of [
        { ok: false, status: 504, data: "", headers: {}, duration: 1 },
        { ok: true, status: 200, data: "<GovTalkMessage><Header>", headers: {}, duration: 1 },
      ]) {
        vi.clearAllMocks();
        mockPostToTransactionEngine
          .mockResolvedValueOnce(lost)
          .mockImplementationOnce(async () => ({ ok: true, status: 200, data: dataResponseXml(heldRecord()), headers: {}, duration: 1 }));
        const response = await hmrcCtReturnPostHandler(buildEvent());
        expect(response.statusCode).toBe(201);
        expect(parseResponseBody(response).correlationId).toBe(CORRELATION_ID);
      }
    });

    test("answers 502 not-received, with nothing recorded, when the Transaction Engine holds no such submission", async () => {
      mockPostToTransactionEngine
        .mockRejectedValueOnce(new Error("timed out"))
        .mockResolvedValueOnce({ ok: true, status: 200, data: dataResponseXml(), headers: {}, duration: 1 });
      const response = await hmrcCtReturnPostHandler(buildEvent());
      expect(response.statusCode).toBe(502);
      const body = parseResponseBody(response);
      expect(body.submissionStatus).toBe("not-received");
      expect(body.message).toContain("you can file it again");
      expect(body.transactionId).toBe(sentTransactionId());
      const lib = await import("@aws-sdk/lib-dynamodb");
      expect(requestUpdates(lib).length > 0).toBe(false);
    });

    test("answers 502 unconfirmed and never invites a second filing when the Transaction Engine does not answer", async () => {
      mockPostToTransactionEngine.mockRejectedValue(new Error("socket hang up"));
      const response = await hmrcCtReturnPostHandler(buildEvent());
      expect(response.statusCode).toBe(502);
      const body = parseResponseBody(response);
      expect(body.submissionStatus).toBe("unknown");
      expect(body.message).toContain("Do not file it again");
      expect(body.message).not.toContain("you can file it again");
      expect(JSON.stringify(body)).not.toContain(PASSWORD);
    });

    test("does not ask the Transaction Engine what it holds when it answered with an error", async () => {
      mockPostToTransactionEngine.mockResolvedValue({ ok: true, status: 200, data: GATEWAY_ERROR_XML, headers: {}, duration: 1 });
      await hmrcCtReturnPostHandler(buildEvent());
      expect(mockPostToTransactionEngine).toHaveBeenCalledTimes(1);
    });
  });

  test.each([
    ["no user ID", { gatewayUserId: "" }, /gatewayUserId/],
    ["no password", { gatewayPassword: undefined }, /gatewayPassword/],
    ["an unaccepted declaration", { declarationAccepted: false }, /declaration/],
  ])("answers 400 without calling HMRC for %s", async (_label, overrides, message) => {
    const response = await hmrcCtReturnPostHandler(
      buildEvent({ body: { ...baseBody, gatewayUserId: USER_ID, gatewayPassword: PASSWORD, ...overrides } }),
    );
    expect(response.statusCode).toBe(400);
    expect(JSON.stringify(parseResponseBody(response))).toMatch(message);
    expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
  });

  test("returns 401 when the Cognito bearer token is missing", async () => {
    const response = await hmrcCtReturnPostHandler(buildEvent({ authorizer: {} }));
    expect(response.statusCode).toBe(401);
    expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
  });

  test("refuses a return whose accounts carry a revision where revised accounts are not offered, and sends nothing", async () => {
    revisedActivityOverride = { environments: ["prod"] };
    const revision = { originalDateOfApproval: "2026-01-10", nonCompliance: "A", amendments: "B" };
    const response = await hmrcCtReturnPostHandler(buildEvent({ body: { ...baseBody, revision } }));
    expect(response.statusCode).toBe(403);
    expect(parseResponseBody(response)).toMatchObject({ code: "ACTIVITY_ENVIRONMENT_RESTRICTED", activityId: "file-revised-accounts" });
    expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
  });

  test("returns 403 when the environment does not list the matched activity", async () => {
    process.env.ENVIRONMENT_NAME = "unlisted-environment";
    const response = await hmrcCtReturnPostHandler(buildEvent());
    expect(response.statusCode).toBe(403);
    expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
  });

  describe("the form the return was made from", () => {
    const formValues = { turnover: "1000", declarationAccepted: true, gatewayPassword: "leaked", companyAuthCode: "ABC123" };

    test("stores the sanitised form answers with the pending request", async () => {
      const response = await hmrcCtReturnPostHandler(
        buildEvent({ body: { ...baseBody, gatewayUserId: USER_ID, gatewayPassword: PASSWORD, formValues } }),
      );
      expect(response.statusCode).toBe(201);
      const lib = await import("@aws-sdk/lib-dynamodb");
      const update = requestUpdates(lib)[0];
      const data = update.input.ExpressionAttributeValues[":data"];
      expect(data.formRequest.values).toEqual({ turnover: "1000", declarationAccepted: true });
      expect(JSON.stringify(data)).not.toContain("leaked");
      expect(JSON.stringify(data)).not.toContain("ABC123");
      expect(JSON.stringify(data)).not.toContain(PASSWORD);
    });

    test("stores the reader's Welsh choice, so the emails about the return are in it, and never the credentials", async () => {
      const event = buildEvent();
      event.headers = { ...event.headers, "X-Site-Language": "cy" };
      await hmrcCtReturnPostHandler(event);
      const lib = await import("@aws-sdk/lib-dynamodb");
      const data = requestUpdates(lib)[0].input.ExpressionAttributeValues[":data"];
      expect(data.language).toBe("cy");
      expect(JSON.stringify(data)).not.toContain(PASSWORD);
      expect(JSON.stringify(data)).not.toContain(USER_ID);
    });

    test("stores no form request when the page sent no answers", async () => {
      await hmrcCtReturnPostHandler(buildEvent());
      const lib = await import("@aws-sdk/lib-dynamodb");
      const update = requestUpdates(lib)[0];
      expect(update.input.ExpressionAttributeValues[":data"]).not.toHaveProperty("formRequest");
    });
  });

  describe("a return sent as half of a pair", () => {
    const JOINT_FILING_ID = "7d1c0f0e-5a3b-4c8e-9f21-0a6b3c9d4e11";

    test("stores the jointFilingId with the pending request", async () => {
      const response = await hmrcCtReturnPostHandler(
        buildEvent({ body: { ...baseBody, gatewayUserId: USER_ID, gatewayPassword: PASSWORD, jointFilingId: JOINT_FILING_ID } }),
      );
      expect(response.statusCode).toBe(201);
      const lib = await import("@aws-sdk/lib-dynamodb");
      const update = requestUpdates(lib)[0];
      expect(update.input.ExpressionAttributeValues[":data"]).toMatchObject({ jointFilingId: JOINT_FILING_ID });
    });

    const jointBody = () => ({ ...baseBody, gatewayUserId: USER_ID, gatewayPassword: PASSWORD, jointFilingId: JOINT_FILING_ID });

    test("answers 403 and sends nothing when the joint filing activity is not enabled in the environment", async () => {
      jointActivityOverride = { environments: ["prod"] };
      const response = await hmrcCtReturnPostHandler(buildEvent({ body: jointBody() }));
      expect(response.statusCode).toBe(403);
      expect(parseResponseBody(response)).toMatchObject({
        message: "Forbidden: filing the accounts and the Company Tax Return together is not available in this environment",
        code: "ACTIVITY_ENVIRONMENT_RESTRICTED",
        activityId: "file-company-tax-return-with-accounts",
        environmentName: "test",
      });
      expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
    });

    test("answers 403 for a joint filing under preview features against a synthetic HMRC account when the activity is not listed", async () => {
      jointActivityOverride = { environments: ["prod"] };
      const headers = { "x-preview-features": "on", "hmrcAccount": "synthetic" };
      const response = await hmrcCtReturnPostHandler(buildEvent({ body: jointBody(), headers }));
      expect(response.statusCode).toBe(403);
      expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
    });

    test("answers 403 and sends nothing when the caller holds none of the joint filing bundles", async () => {
      jointActivityOverride = { bundles: ["resident-guest"] };
      const response = await hmrcCtReturnPostHandler(buildEvent({ body: jointBody() }));
      expect(response.statusCode).toBe(403);
      expect(parseResponseBody(response)).toMatchObject({ code: "BUNDLE_FORBIDDEN", requiredBundleIds: ["resident-guest"] });
      expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
    });

    test("sends a return without a jointFilingId although the joint filing activity is not enabled", async () => {
      jointActivityOverride = { environments: ["prod"] };
      const response = await hmrcCtReturnPostHandler(buildEvent());
      expect(response.statusCode).toBe(201);
    });

    test("stores no jointFilingId for a return sent alone", async () => {
      await hmrcCtReturnPostHandler(buildEvent());
      const lib = await import("@aws-sdk/lib-dynamodb");
      const update = requestUpdates(lib)[0];
      expect(update.input.ExpressionAttributeValues[":data"]).not.toHaveProperty("jointFilingId");
    });

    test("refuses a jointFilingId that is not a UUID and sends nothing", async () => {
      const response = await hmrcCtReturnPostHandler(
        buildEvent({ body: { ...baseBody, gatewayUserId: USER_ID, gatewayPassword: PASSWORD, jointFilingId: "12345" } }),
      );
      expect(response.statusCode).toBe(400);
      expect(JSON.stringify(parseResponseBody(response))).toContain("Invalid jointFilingId");
      expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
    });
  });

  describe("the token balance", () => {
    function holdBundle(bundle) {
      mockSend.mockImplementation(async (cmd) => {
        const lib = await import("@aws-sdk/lib-dynamodb");
        if (cmd instanceof lib.QueryCommand) return { Items: [{ subscriptionStatus: "active", ...bundle }], Count: 1 };
        return {};
      });
    }

    test("refuses with 403 tokens_exhausted and sends nothing when no token is left", async () => {
      holdBundle({ bundleId: "resident-pro", tokensGranted: 100, tokensConsumed: 100 });
      const response = await hmrcCtReturnPostHandler(buildEvent());
      expect(response.statusCode).toBe(403);
      expect(parseResponseBody(response)).toMatchObject({ message: "Token limit reached", reason: "tokens_exhausted", tokensRemaining: 0 });
      expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
    });

    test("sends the return when one token is left", async () => {
      holdBundle({ bundleId: "resident-pro", tokensGranted: 100, tokensConsumed: 99 });
      const response = await hmrcCtReturnPostHandler(buildEvent());
      expect(response.statusCode).toBe(201);
    });

    test("sends the return for an unlimited grant whatever it has consumed", async () => {
      holdBundle({ bundleId: "resident-tax-agent", tokensGranted: "unlimited", tokensConsumed: 5000 });
      const response = await hmrcCtReturnPostHandler(buildEvent());
      expect(response.statusCode).toBe(201);
    });
  });

  describe("one of the two returns of a long period of account", () => {
    const FILING_ID = "0b8f3a52-6f1e-4c8e-9a47-5d2f7c1e4b10";
    let receiptItems;

    function longPeriodBody(part, { reviewedPart = part } = {}) {
      const body = buildLongPeriodRequestBody(part);
      const request = extractAndValidateCtReturnParameters({ body: JSON.stringify(body) }, [], {
        requireGatewayCredentials: false,
        requireReviewedBoxes: false,
      });
      const reviewed = buildCtReturnDocuments({ ...request, longPeriod: { ...request.longPeriod, part: reviewedPart } });
      return { ...body, reviewedBoxes: reviewed.boxes, gatewayUserId: USER_ID, gatewayPassword: PASSWORD };
    }

    function firstReturnReceipt(overrides = {}, hashedSub = hashSub("test-sub")) {
      return {
        hashedSub,
        receiptId: "2026-11-01T10:00:00.000Z-ABC",
        createdAt: "2026-11-01T10:00:00.000Z",
        receipt: {
          kind: "company-tax-return",
          statusCode: "ACCEPT",
          longPeriod: {
            filingId: FILING_ID,
            part: 1,
            parts: 2,
            periodOfAccountStart: "2025-01-01",
            periodOfAccountEnd: "2026-03-31",
            ...overrides,
          },
        },
      };
    }

    // The receipts query reads the table by the caller's hashed sub, as the real one does.
    beforeEach(() => {
      receiptItems = [];
      mockSend.mockImplementation(async (cmd) => {
        const lib = await import("@aws-sdk/lib-dynamodb");
        if (cmd instanceof lib.QueryCommand) {
          if (cmd.input.TableName === "test-receipts-table") {
            const items = receiptItems.filter((item) => item.hashedSub === cmd.input.ExpressionAttributeValues[":hashedSub"]);
            return { Items: items, Count: items.length };
          }
          return { Items: [{ bundleId: "resident-pro", subscriptionStatus: "active", tokensGranted: 100, tokensConsumed: 0 }], Count: 1 };
        }
        return {};
      });
    });

    async function storedData() {
      const lib = await import("@aws-sdk/lib-dynamodb");
      const update = requestUpdates(lib)[0];
      return update?.input.ExpressionAttributeValues[":data"];
    }

    test("sends part 1 and stores the long period with the pending request", async () => {
      const response = await hmrcCtReturnPostHandler(buildEvent({ body: longPeriodBody(1) }));
      expect(response.statusCode).toBe(201);
      expect((await storedData()).longPeriod).toEqual({
        filingId: FILING_ID,
        part: 1,
        parts: 2,
        periodOfAccountStart: "2025-01-01",
        periodOfAccountEnd: "2026-03-31",
      });
      const [, xml] = mockPostToTransactionEngine.mock.calls[0];
      expect(xml).toContain("<To>2025-12-31</To>");
    });

    test("refuses part 2 with 409 and sends nothing when part 1 of the filing is not accepted", async () => {
      const response = await hmrcCtReturnPostHandler(buildEvent({ body: longPeriodBody(2) }));
      expect(response.statusCode).toBe(409);
      expect(parseResponseBody(response)).toMatchObject({
        message: "Return 2 of 2 files after return 1 of 2 is accepted. Send return 1 first.",
        code: "LONG_PERIOD_FIRST_RETURN_NOT_ACCEPTED",
        filingId: FILING_ID,
      });
      expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
    });

    test("sends part 2 with no token left, because part 1 took the one token of the pair", async () => {
      receiptItems = [firstReturnReceipt()];
      mockSend.mockImplementation(async (cmd) => {
        const lib = await import("@aws-sdk/lib-dynamodb");
        if (cmd instanceof lib.QueryCommand) {
          if (cmd.input.TableName === "test-receipts-table") return { Items: receiptItems, Count: receiptItems.length };
          return { Items: [{ bundleId: "resident-pro", subscriptionStatus: "active", tokensGranted: 100, tokensConsumed: 100 }], Count: 1 };
        }
        return {};
      });
      const response = await hmrcCtReturnPostHandler(buildEvent({ body: longPeriodBody(2) }));
      expect(response.statusCode).toBe(201);
    });

    test("refuses part 1 with no token left and sends nothing", async () => {
      mockSend.mockImplementation(async (cmd) => {
        const lib = await import("@aws-sdk/lib-dynamodb");
        if (cmd instanceof lib.QueryCommand) {
          return { Items: [{ bundleId: "resident-pro", subscriptionStatus: "active", tokensGranted: 100, tokensConsumed: 100 }], Count: 1 };
        }
        return {};
      });
      const response = await hmrcCtReturnPostHandler(buildEvent({ body: longPeriodBody(1) }));
      expect(response.statusCode).toBe(403);
      expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
    });

    test("sends part 2 and stores the long period when part 1 of the filing is accepted", async () => {
      receiptItems = [firstReturnReceipt()];
      const response = await hmrcCtReturnPostHandler(buildEvent({ body: longPeriodBody(2) }));
      expect(response.statusCode).toBe(201);
      expect((await storedData()).longPeriod).toMatchObject({ filingId: FILING_ID, part: 2, parts: 2 });
      const [, xml] = mockPostToTransactionEngine.mock.calls[0];
      expect(xml).toContain("<From>2026-01-01</From>");
    });

    test("each return takes the lock of its own accounting period, so return 1 pending does not refuse return 2", async () => {
      const table = submissionLockTable();
      mockSend.mockImplementation(async (cmd) => {
        const lib = await import("@aws-sdk/lib-dynamodb");
        const lockAnswer = table.answer(cmd, lib);
        if (lockAnswer) return lockAnswer;
        if (cmd instanceof lib.QueryCommand) {
          if (cmd.input.TableName === "test-receipts-table") return { Items: receiptItems, Count: receiptItems.length };
          return { Items: [{ bundleId: "resident-pro", subscriptionStatus: "active", tokensGranted: 100, tokensConsumed: 0 }], Count: 1 };
        }
        return {};
      });

      expect((await hmrcCtReturnPostHandler(buildEvent({ body: longPeriodBody(1) }))).statusCode).toBe(201);
      receiptItems = [firstReturnReceipt()];
      expect((await hmrcCtReturnPostHandler(buildEvent({ body: longPeriodBody(2) }))).statusCode).toBe(201);

      const lockIds = [...table.locks.values()].map((lock) => lock.requestId).sort();
      expect(lockIds).toHaveLength(2);
      expect(lockIds[0]).toMatch(/#2025-01-01#2025-12-31$/);
      expect(lockIds[1]).toMatch(/#2026-01-01#2026-03-31$/);
    });

    test("refuses part 2 when part 1 was filed by another user", async () => {
      receiptItems = [firstReturnReceipt({}, hashSub("another-user"))];
      const response = await hmrcCtReturnPostHandler(buildEvent({ body: longPeriodBody(2) }));
      expect(response.statusCode).toBe(409);
      expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
    });

    test("refuses part 2 when the accepted part 1 belongs to another filing", async () => {
      receiptItems = [firstReturnReceipt({ filingId: "9a1c0f0e-5a3b-4c8e-9f21-0a6b3c9d4e11" })];
      const response = await hmrcCtReturnPostHandler(buildEvent({ body: longPeriodBody(2) }));
      expect(response.statusCode).toBe(409);
    });

    test("refuses part 2 when the accepted part 1 is for another period of account", async () => {
      receiptItems = [firstReturnReceipt({ periodOfAccountEnd: "2026-02-28" })];
      const response = await hmrcCtReturnPostHandler(buildEvent({ body: longPeriodBody(2) }));
      expect(response.statusCode).toBe(409);
    });

    test("refuses part 2 when the only receipt of the filing is a part 2", async () => {
      receiptItems = [firstReturnReceipt({ part: 2 })];
      const response = await hmrcCtReturnPostHandler(buildEvent({ body: longPeriodBody(2) }));
      expect(response.statusCode).toBe(409);
    });

    test("answers 409 with the differing boxes when the reviewed boxes are the other part's", async () => {
      receiptItems = [firstReturnReceipt()];
      const response = await hmrcCtReturnPostHandler(buildEvent({ body: longPeriodBody(2, { reviewedPart: 1 }) }));
      expect(response.statusCode).toBe(409);
      expect(parseResponseBody(response).differingBoxes).toContain("30");
      expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
    });

    test("answers 400 when a period over 12 months names no filing and part", async () => {
      const { longPeriod: _longPeriod, ...body } = longPeriodBody(1);
      const response = await hmrcCtReturnPostHandler(buildEvent({ body }));
      expect(response.statusCode).toBe(400);
      expect(JSON.stringify(parseResponseBody(response))).toContain("Missing longPeriod");
    });

    test("answers 400 for a part that is not 1 or 2", async () => {
      const body = { ...longPeriodBody(1), longPeriod: { filingId: FILING_ID, part: 3 } };
      const response = await hmrcCtReturnPostHandler(buildEvent({ body }));
      expect(response.statusCode).toBe(400);
      expect(JSON.stringify(parseResponseBody(response))).toContain("Invalid longPeriod.part");
    });

    test("answers 400 when the jointFilingId is not the long period's filing id", async () => {
      const body = { ...longPeriodBody(1), jointFilingId: "7d1c0f0e-5a3b-4c8e-9f21-0a6b3c9d4e11" };
      const response = await hmrcCtReturnPostHandler(buildEvent({ body }));
      expect(response.statusCode).toBe(400);
      expect(JSON.stringify(parseResponseBody(response))).toContain("jointFilingId must be the same UUID as longPeriod.filingId");
    });
  });

  describe("one return per company and period", () => {
    // The lock items of the async requests table as DynamoDB keeps them, conditional writes included.
    let locks;
    const conditionFailed = () => Object.assign(new Error("The conditional request failed"), { name: "ConditionalCheckFailedException" });
    const lockOf = () => [...locks.values()][0];

    beforeEach(() => {
      locks = new Map();
      mockSend.mockImplementation(async (cmd) => {
        const lib = await import("@aws-sdk/lib-dynamodb");
        const key = cmd.input?.Key;
        if (key?.requestId?.startsWith("lock#")) {
          const id = `${key.hashedSub}|${key.requestId}`;
          const held = locks.get(id);
          const values = cmd.input.ExpressionAttributeValues ?? {};
          if (cmd instanceof lib.GetCommand) return { Item: held };
          if (values[":until"] && values[":now"]) {
            if (held && !(held.lockedUntil < values[":now"])) throw conditionFailed();
            locks.set(id, { requestId: key.requestId, ownerRequestId: values[":owner"], lockedUntil: values[":until"] });
            return {};
          }
          if (!held || held.ownerRequestId !== values[":owner"]) throw conditionFailed();
          locks.set(id, {
            ...held,
            ownerRequestId: values[":holder"] ?? held.ownerRequestId,
            lockedUntil: values[":until"] ?? values[":released"],
          });
          return {};
        }
        if (cmd instanceof lib.QueryCommand) {
          return { Items: [{ bundleId: "resident-pro", subscriptionStatus: "active", tokensGranted: 100, tokensConsumed: 0 }], Count: 1 };
        }
        return {};
      });
    });

    test("a second request while the first is being sent is refused with 409 and never reaches HMRC", async () => {
      let answer;
      mockPostToTransactionEngine.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            answer = () => resolve({ ok: true, status: 200, data: acknowledgementXml(), headers: {}, duration: 1 });
          }),
      );

      const first = hmrcCtReturnPostHandler(buildEvent({ headers: { "x-request-id": "first-request" } }));
      await vi.waitFor(() => expect(mockPostToTransactionEngine).toHaveBeenCalledTimes(1));
      const second = await hmrcCtReturnPostHandler(buildEvent({ headers: { "x-request-id": "second-request" } }));
      answer();

      expect(second.statusCode).toBe(409);
      expect(parseResponseBody(second)).toMatchObject({ code: "CT_RETURN_IN_PROGRESS" });
      expect((await first).statusCode).toBe(201);
      expect(mockPostToTransactionEngine).toHaveBeenCalledTimes(1);
    });

    test("a return HMRC has acknowledged holds the lock under its correlation ID while its answer is pending", async () => {
      const sentAt = Date.now();
      expect((await hmrcCtReturnPostHandler(buildEvent())).statusCode).toBe(201);

      expect(lockOf().ownerRequestId).toBe(CORRELATION_ID);
      expect(Date.parse(lockOf().lockedUntil) - sentAt).toBeGreaterThan(30 * 24 * 60 * 60 * 1000);
      const again = await hmrcCtReturnPostHandler(buildEvent());
      expect(again.statusCode).toBe(409);
      expect(parseResponseBody(again)).toMatchObject({ code: "CT_RETURN_IN_PROGRESS", reference: CORRELATION_ID });
      expect(mockPostToTransactionEngine).toHaveBeenCalledTimes(1);
    });

    test("a failure after HMRC acknowledged the return keeps the lock, so a resend never reaches HMRC while the first is pending", async () => {
      const recordPending = mockSend.getMockImplementation();
      mockSend.mockImplementation(async (cmd) => {
        if (cmd.input?.ExpressionAttributeValues?.[":status"] === "pending") throw new Error("The table could not be written");
        return recordPending(cmd);
      });

      expect((await hmrcCtReturnPostHandler(buildEvent())).statusCode).toBe(201);
      expect(lockOf().ownerRequestId).toBe(CORRELATION_ID);

      mockSend.mockImplementation(recordPending);
      const again = await hmrcCtReturnPostHandler(buildEvent());
      expect(again.statusCode).toBe(409);
      expect(parseResponseBody(again)).toMatchObject({ code: "CT_RETURN_IN_PROGRESS", reference: CORRELATION_ID });
      expect(mockPostToTransactionEngine).toHaveBeenCalledTimes(1);
    });

    test("a pending request that cannot be stored leaves a marker that names the one stored before the send, and an event with the reference", async () => {
      const table = mockSend.getMockImplementation();
      mockSend.mockImplementation(async (cmd) => {
        if (cmd.input?.ExpressionAttributeValues?.[":status"] === "pending") throw new Error("The table could not be written");
        return table(cmd);
      });
      const response = await hmrcCtReturnPostHandler(buildEvent({ headers: { "x-request-id": "first-request" } }));
      expect(parseResponseBody(response).correlationId).toBe(CORRELATION_ID);

      const lib = await import("@aws-sdk/lib-dynamodb");
      const writes = mockSend.mock.calls.map(([cmd]) => cmd).filter((cmd) => cmd instanceof lib.UpdateCommand);
      const beforeSend = writes.find((write) => write.input.ExpressionAttributeValues[":status"] === "sending");
      expect(beforeSend.input.Key.requestId).toBe("first-request");
      expect(beforeSend.input.ExpressionAttributeValues[":data"].filed.boxes).toEqual(baseBody.reviewedBoxes);
      expect(JSON.stringify(beforeSend.input)).not.toContain(PASSWORD);
      const marker = writes.find((write) => write.input.Key.hashedSub === "hmrc-ct-pending");
      expect(marker.input.ExpressionAttributeValues[":sent"]).toMatchObject({
        requestId: "first-request",
        acknowledged: { pollUrl: "https://test-transaction-engine.tax.service.gov.uk/poll", pollIntervalSeconds: 7 },
      });
      const failures = mockEventBridgeSend.mock.calls
        .flatMap(([command]) => command.input.Entries.map((entry) => JSON.parse(entry.Detail)))
        .filter((detail) => detail.event === "hmrc-ct-return-failed");
      expect(failures).toHaveLength(1);
      expect(JSON.stringify(failures[0])).toContain(CORRELATION_ID);
    });

    test("a return that cannot be stored before the send does not go, and gives its lock back", async () => {
      const table = mockSend.getMockImplementation();
      mockSend.mockImplementation(async (cmd) => {
        if (cmd.input?.ExpressionAttributeValues?.[":status"] === "sending") throw new Error("Item size has exceeded the maximum");
        return table(cmd);
      });
      const response = await hmrcCtReturnPostHandler(buildEvent());
      expect(response.statusCode).toBe(500);
      expect(response.body).not.toContain("Item size");
      expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
      expect(lockOf().lockedUntil).toBe("1970-01-01T00:00:00.000Z");
    });

    test("a hold that cannot be stored after HMRC acknowledged the return leaves the claim, so no second return goes", async () => {
      const table = mockSend.getMockImplementation();
      mockSend.mockImplementation(async (cmd) => {
        if (cmd.input?.ExpressionAttributeValues?.[":holder"]) throw new Error("The table could not be written");
        return table(cmd);
      });
      const first = await hmrcCtReturnPostHandler(buildEvent({ headers: { "x-request-id": "first-request" } }));
      expect(first.statusCode).toBe(201);
      expect(lockOf().ownerRequestId).toBe("first-request");
      expect(Date.parse(lockOf().lockedUntil)).toBeGreaterThan(Date.now());
      const lib = await import("@aws-sdk/lib-dynamodb");
      const pending = requestUpdates(lib).find((update) => update.input.ExpressionAttributeValues?.[":status"] === "pending");
      expect(pending.input.ExpressionAttributeValues[":data"].lockClaimedBy).toBe("first-request");

      mockSend.mockImplementation(table);
      const again = await hmrcCtReturnPostHandler(buildEvent({ headers: { "x-request-id": "second-request" } }));
      expect(again.statusCode).toBe(409);
      expect(mockPostToTransactionEngine).toHaveBeenCalledTimes(1);
    });

    test("a send whose outcome HMRC cannot confirm keeps the lock, so a resend does not follow while HMRC may hold the return", async () => {
      // The submission and both questions to the Transaction Engine about what it holds go unanswered.
      mockPostToTransactionEngine
        .mockRejectedValueOnce(new Error("socket hang up"))
        .mockRejectedValueOnce(new Error("socket hang up"))
        .mockRejectedValueOnce(new Error("socket hang up"));
      const first = await hmrcCtReturnPostHandler(buildEvent({ headers: { "x-request-id": "first-request" } }));
      expect(parseResponseBody(first).submissionStatus).toBe("unknown");
      expect(lockOf().ownerRequestId).toBe("first-request");

      const again = await hmrcCtReturnPostHandler(buildEvent({ headers: { "x-request-id": "second-request" } }));
      expect(again.statusCode).toBe(409);
      expect(parseResponseBody(again)).toMatchObject({ code: "CT_RETURN_IN_PROGRESS" });
      expect(mockPostToTransactionEngine).toHaveBeenCalledTimes(3);
    });

    test("a send the Transaction Engine never received gives the lock back, so the return can go again", async () => {
      mockPostToTransactionEngine
        .mockRejectedValueOnce(new Error("timed out"))
        .mockResolvedValueOnce({ ok: true, status: 200, data: dataResponseXml(), headers: {}, duration: 1 });
      expect(parseResponseBody(await hmrcCtReturnPostHandler(buildEvent())).submissionStatus).toBe("not-received");
      expect(lockOf().lockedUntil).toBe("1970-01-01T00:00:00.000Z");

      expect((await hmrcCtReturnPostHandler(buildEvent())).statusCode).toBe(201);
    });

    test("a send HMRC does not acknowledge gives the lock back, so the corrected return can go", async () => {
      mockPostToTransactionEngine.mockResolvedValueOnce({ ok: true, status: 200, data: GATEWAY_ERROR_XML, headers: {}, duration: 1 });
      expect((await hmrcCtReturnPostHandler(buildEvent())).statusCode).toBe(422);
      expect(lockOf().lockedUntil).toBe("1970-01-01T00:00:00.000Z");

      expect((await hmrcCtReturnPostHandler(buildEvent())).statusCode).toBe(201);
      expect(mockPostToTransactionEngine).toHaveBeenCalledTimes(2);
    });

    describe("an amended return, which has a lock of its own", () => {
      const amendment = (requestId) =>
        buildEvent({
          body: { ...baseBody, gatewayUserId: USER_ID, gatewayPassword: PASSWORD, amended: true },
          headers: { "x-request-id": requestId },
        });

      test("holds it under its correlation ID while HMRC checks the return, so the same amendment does not go twice", async () => {
        const sentAt = Date.now();
        expect((await hmrcCtReturnPostHandler(amendment("first-request"))).statusCode).toBe(201);
        expect(lockOf()).toMatchObject({ requestId: expect.stringMatching(/^lock#ct600-amended#/), ownerRequestId: CORRELATION_ID });
        expect(Date.parse(lockOf().lockedUntil) - sentAt).toBeGreaterThan(30 * 24 * 60 * 60 * 1000);

        const again = await hmrcCtReturnPostHandler(amendment("second-request"));
        expect(again.statusCode).toBe(409);
        expect(parseResponseBody(again)).toMatchObject({ code: "CT_RETURN_IN_PROGRESS", reference: CORRELATION_ID });
        expect(mockPostToTransactionEngine).toHaveBeenCalledTimes(1);
        expect(locks.size).toBe(1);
      });

      test("refuses the second one before it looks at the tokens", async () => {
        const table = mockSend.getMockImplementation();
        expect((await hmrcCtReturnPostHandler(amendment("first-request"))).statusCode).toBe(201);
        mockSend.mockImplementation(async (cmd) => {
          const lib = await import("@aws-sdk/lib-dynamodb");
          if (!(cmd instanceof lib.QueryCommand)) return table(cmd);
          return { Items: [{ bundleId: "resident-pro", subscriptionStatus: "active", tokensGranted: 100, tokensConsumed: 100 }], Count: 1 };
        });
        expect((await hmrcCtReturnPostHandler(amendment("second-request"))).statusCode).toBe(409);
      });

      test("leaves the claim, and names it in the pending request, when the hold cannot be stored", async () => {
        const table = mockSend.getMockImplementation();
        mockSend.mockImplementation(async (cmd) => {
          if (cmd.input?.ExpressionAttributeValues?.[":holder"]) throw new Error("The table could not be written");
          return table(cmd);
        });
        expect((await hmrcCtReturnPostHandler(amendment("first-request"))).statusCode).toBe(201);
        expect(lockOf().ownerRequestId).toBe("first-request");
        const lib = await import("@aws-sdk/lib-dynamodb");
        const pending = requestUpdates(lib).find((update) => update.input.ExpressionAttributeValues?.[":status"] === "pending");
        expect(pending.input.ExpressionAttributeValues[":data"]).toMatchObject({ amended: true, lockClaimedBy: "first-request" });

        mockSend.mockImplementation(table);
        expect((await hmrcCtReturnPostHandler(amendment("second-request"))).statusCode).toBe(409);
        expect(mockPostToTransactionEngine).toHaveBeenCalledTimes(1);
      });

      test("does not refuse, and is not refused by, an original for the same period", async () => {
        expect((await hmrcCtReturnPostHandler(buildEvent())).statusCode).toBe(201);
        expect((await hmrcCtReturnPostHandler(amendment("amendment"))).statusCode).toBe(201);
        expect(locks.size).toBe(2);
      });
    });
  });

  describe("an amended return", () => {
    const JOINT_FILING_ID = "7d1c0f0e-5a3b-4c8e-9f21-0a6b3c9d4e11";
    const amendedBody = () => ({
      ...baseBody,
      gatewayUserId: USER_ID,
      gatewayPassword: PASSWORD,
      jointFilingId: JOINT_FILING_ID,
      amended: true,
    });

    test("posts ReturnType amended and stores the amended mark with the jointFilingId", async () => {
      const response = await hmrcCtReturnPostHandler(buildEvent({ body: amendedBody() }));
      expect(response.statusCode).toBe(201);
      expect(mockPostToTransactionEngine.mock.calls[0][1]).toContain('ReturnType="amended"');
      const lib = await import("@aws-sdk/lib-dynamodb");
      const update = requestUpdates(lib)[0];
      expect(update.input.ExpressionAttributeValues[":data"]).toMatchObject({ jointFilingId: JOINT_FILING_ID, amended: true });
    });

    test("an original return posts ReturnType new and stores no amended mark", async () => {
      await hmrcCtReturnPostHandler(buildEvent());
      expect(mockPostToTransactionEngine.mock.calls[0][1]).toContain('ReturnType="new"');
      const lib = await import("@aws-sdk/lib-dynamodb");
      const update = requestUpdates(lib)[0];
      expect(update.input.ExpressionAttributeValues[":data"]).not.toHaveProperty("amended");
    });

    test("an amended return filed with HMRC alone carries the corrected accounts and leaves Companies House out", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch");
      const { jointFilingId, ...hmrcOnly } = amendedBody();
      expect(jointFilingId).toBe(JOINT_FILING_ID);
      const corrected = { ...hmrcOnly, averageEmployees: baseBody.averageEmployees + 4 };
      const response = await hmrcCtReturnPostHandler(buildEvent({ body: corrected }));
      expect(response.statusCode).toBe(201);
      const sent = mockPostToTransactionEngine.mock.calls[0][1];
      expect(sent).toContain('ReturnType="amended"');
      const accounts = Buffer.from(sent.match(/<EncodedInlineXBRLDocument Filename="accounts.html">([^<]*)</)[1], "base64").toString(
        "utf8",
      );
      expect(accounts.match(/name="core:AverageNumberEmployeesDuringPeriod"[^>]*>([^<]*)</)?.[1]).toBe(
        String(baseBody.averageEmployees + 4),
      );
      const lib = await import("@aws-sdk/lib-dynamodb");
      const update = requestUpdates(lib)[0];
      expect(update.input.ExpressionAttributeValues[":data"]).toMatchObject({ amended: true });
      expect(update.input.ExpressionAttributeValues[":data"]).not.toHaveProperty("jointFilingId");
      expect(update.input.ExpressionAttributeValues[":data"]).not.toHaveProperty("revision");
      expect(mockPostToTransactionEngine).toHaveBeenCalledTimes(1);
      expect(fetchSpy.mock.calls.map(([url]) => String(url)).filter((url) => /companieshouse|company-information/.test(url))).toEqual([]);
      fetchSpy.mockRestore();
    });

    test("refuses an amended flag that is not true or false and sends nothing", async () => {
      const response = await hmrcCtReturnPostHandler(buildEvent({ body: { ...amendedBody(), amended: "yes" } }));
      expect(response.statusCode).toBe(400);
      expect(JSON.stringify(parseResponseBody(response))).toContain("Invalid amended");
      expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
    });
  });

  describe("a client filing by a practice", () => {
    const CLIENT_TABLE = "test-practice-clients-table";
    const CLIENT_UTR = "1234567890";
    const CLIENT_COMPANY_NUMBER = "00000099";
    const CLIENT_ROW = {
      clientId: "client-1",
      displayName: "Precision Code Ltd",
      identifiers: { utr: CLIENT_UTR, companyNumber: CLIENT_COMPANY_NUMBER },
      archivedAt: null,
    };
    const AGENT = { practiceName: "Example Practice LLP", authorisationConfirmed: true };

    function mockPractice({ bundleId = "resident-tax-agent", client = CLIENT_ROW } = {}) {
      mockSend.mockImplementation(async (cmd) => {
        const lib = await import("@aws-sdk/lib-dynamodb");
        if (cmd instanceof lib.QueryCommand)
          return { Items: [{ bundleId, subscriptionStatus: "active", tokensGranted: "unlimited" }], Count: 1 };
        if (cmd instanceof lib.GetCommand && cmd.input?.TableName === CLIENT_TABLE) return { Item: client };
        return {};
      });
    }

    function clientEvent(overrides = {}) {
      const body = { ...baseBody, clientId: "client-1", agent: AGENT, ...overrides };
      const request = extractAndValidateCtReturnParameters({ body: JSON.stringify(body) }, [], {
        requireGatewayCredentials: false,
        requireReviewedBoxes: false,
        client: CLIENT_ROW,
      });
      const reviewedBoxes = buildCtReturnDocuments(request).boxes;
      return buildEvent({ body: { ...body, reviewedBoxes, gatewayUserId: USER_ID, gatewayPassword: PASSWORD } });
    }

    beforeEach(() => {
      process.env.PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME = CLIENT_TABLE;
      mockPractice();
    });

    test("files as the agent with the client's UTR and company number, not the body's", async () => {
      const response = await hmrcCtReturnPostHandler(clientEvent({ utr: "9999999999", companyNumber: "00000011" }));
      expect(response.statusCode).toBe(201);
      const [, xml] = mockPostToTransactionEngine.mock.calls[0];
      expect(xml).toContain(`<Key Type="UTR">${CLIENT_UTR}</Key>`);
      expect(xml).not.toContain("9999999999");
      expect(xml).toContain("<Sender>Agent</Sender>");
      expect(xml).toContain("<Agent><AgentID>client-1</AgentID><Company>Example Practice LLP</Company></Agent>");
      expect(xml).toContain("<Role>principal</Role>");
      const lib = await import("@aws-sdk/lib-dynamodb");
      const update = requestUpdates(lib)[0];
      expect(update.input.ExpressionAttributeValues[":data"]).toMatchObject({ clientId: "client-1", utr: CLIENT_UTR });
    });

    test("refuses a filing the practice has not confirmed the authorisation for", async () => {
      const response = await hmrcCtReturnPostHandler(clientEvent({ agent: { ...AGENT, authorisationConfirmed: false } }));
      expect(response.statusCode).toBe(400);
      expect(JSON.stringify(parseResponseBody(response))).toContain("authorised it for Corporation Tax");
      expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
    });

    test("answers 403 without the practice licence", async () => {
      mockPractice({ bundleId: "resident-pro" });
      const response = await hmrcCtReturnPostHandler(clientEvent());
      expect(response.statusCode).toBe(403);
      expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
    });

    test("answers 403 for an archived client", async () => {
      mockPractice({ client: { ...CLIENT_ROW, archivedAt: "2026-01-01T00:00:00.000Z" } });
      const response = await hmrcCtReturnPostHandler(clientEvent());
      expect(response.statusCode).toBe(403);
      expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
    });

    test("answers 403 CLIENT_SCOPE_ENVIRONMENT_RESTRICTED where the practice activity is not listed", async () => {
      process.env.ENVIRONMENT_NAME = "prod";
      const response = await hmrcCtReturnPostHandler(clientEvent());
      expect(response.statusCode).toBe(403);
      expect(parseResponseBody(response).code).toBe("CLIENT_SCOPE_ENVIRONMENT_RESTRICTED");
      expect(mockPostToTransactionEngine).not.toHaveBeenCalled();
    });

    test("stops a client with no UTR", async () => {
      mockPractice({ client: { ...CLIENT_ROW, identifiers: { utr: null, companyNumber: CLIENT_COMPANY_NUMBER } } });
      const response = await hmrcCtReturnPostHandler(clientEvent());
      expect(response.statusCode).toBe(400);
      expect(JSON.stringify(parseResponseBody(response))).toContain("UTR");
    });

    test("explains error 1046 as a missing company authorisation", async () => {
      mockPostToTransactionEngine.mockResolvedValue({ ok: true, status: 200, data: GATEWAY_ERROR_XML, headers: {}, duration: 1 });
      const response = await hmrcCtReturnPostHandler(clientEvent());
      expect(response.statusCode).toBe(422);
      expect(parseResponseBody(response).message).toContain("form 64-8 or online");
      expect(parseResponseBody(response).message).toContain("72 hours");
    });
  });

  test("returns 200 with an empty object for a HEAD request", async () => {
    const response = await hmrcCtReturnPostHandler(buildEvent({ method: "HEAD" }));
    expect(response.statusCode).toBe(200);
    expect(parseResponseBody(response)).toEqual({});
  });
});
