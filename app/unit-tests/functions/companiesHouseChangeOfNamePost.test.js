// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/companiesHouseChangeOfNamePost.test.js
import { describe, test, beforeEach, expect, vi } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";
import { buildLambdaEvent } from "@app/test-helpers/eventBuilders.js";
import { setupTestEnv, parseResponseBody } from "@app/test-helpers/mockHelpers.js";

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

const mockRefundsCreate = vi.fn(async () => ({ id: "re_held_1" }));
vi.mock("@app/lib/stripeClient.js", () => ({
  getStripeClient: async () => ({ refunds: { create: mockRefundsCreate } }),
}));

const mockBuildFormSubmission = vi.fn();
const mockAllocateSubmissionNumber = vi.fn();
const mockResolvePresenterCredentials = vi.fn();
const mockPostToGateway = vi.fn();
const mockParseGatewayResponse = vi.fn();
vi.mock("@app/services/companiesHouseXmlGateway.js", async (importOriginal) => ({
  gatewayRequestNotDelivered: (await importOriginal()).gatewayRequestNotDelivered,
  buildFormSubmission: (...args) => mockBuildFormSubmission(...args),
  allocateSubmissionNumber: (...args) => mockAllocateSubmissionNumber(...args),
  postToGateway: (...args) => mockPostToGateway(...args),
  parseGatewayResponse: (...args) => mockParseGatewayResponse(...args),
  resolvePresenterCredentials: (...args) => mockResolvePresenterCredentials(...args),
}));

import { ingestHandler } from "@app/functions/companies-house/companiesHouseChangeOfNamePost.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const PDF_BASE64 = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n").toString("base64");

function buildNameBody(overrides = {}) {
  return {
    companyNumber: "00000001",
    companyName: "SIMULATOR EXAMPLE COMPANY LIMITED",
    companyAuthCode: "SIMCS01",
    dateSigned: "2026-11-22",
    method: "resolution",
    proposedName: "Bramwell Tennant Trading Limited",
    meetingDate: "2026-11-20",
    sameDay: false,
    noticeGiven: true,
    ...overrides,
  };
}

function buildEvent({ body = buildNameBody(), headers = {}, authorizer, method = "POST" } = {}) {
  const options = {
    method,
    path: "/api/v1/companies-house/change-of-name",
    body,
    headers: { Authorization: "Bearer test-cognito-token", ...headers },
  };
  if (authorizer !== undefined) options.authorizer = authorizer;
  return buildLambdaEvent(options);
}

describe("companiesHouseChangeOfNamePost ingestHandler", () => {
  beforeEach(() => {
    Object.assign(
      process.env,
      setupTestEnv({
        COMPANIES_HOUSE_XMLGW_URI: "https://xmlgw.companieshouse.gov.uk/v1-0/xmlgw/Gateway",
        COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME: "test-companies-house-accounts-async-requests-table",
        COMPANIES_HOUSE_PACKAGE_REFERENCE: "0012",
        COMPANIES_HOUSE_GATEWAY_TEST: "true",
        ACTIVITY_CHARGES_DYNAMODB_TABLE_NAME: "test-activity-charges-table",
        ENVIRONMENT_NAME: "test",
      }),
    );
    vi.clearAllMocks();
    mockEventBridgeSend.mockResolvedValue({});
    mockSend.mockImplementation(async (cmd) => {
      const lib = await import("@aws-sdk/lib-dynamodb");
      if (cmd instanceof lib.QueryCommand) {
        return { Items: [{ bundleId: "resident-pro", subscriptionStatus: "active" }], Count: 1 };
      }
      return {};
    });
    mockAllocateSubmissionNumber.mockResolvedValue("00001A");
    mockResolvePresenterCredentials.mockResolvedValue({ presenterId: "presenter-id", presenterCode: "presenter-code" });
    mockBuildFormSubmission.mockReturnValue("<GovTalkMessage>submission</GovTalkMessage>");
    mockPostToGateway.mockResolvedValue({ ok: true, status: 200, data: "<GovTalkMessage>ack</GovTalkMessage>", headers: {}, duration: 1 });
    mockParseGatewayResponse.mockReturnValue({ errors: [], statuses: [], gatewayTimestamp: "2026-11-22T10:00:00Z", pollInterval: 1 });
  });

  const submission = () => mockBuildFormSubmission.mock.calls[0][0];

  test("a change by resolution is sent in a ChangeOfName envelope with the name in upper case and no document", async () => {
    const response = await ingestHandler(buildEvent());

    expect(response.statusCode).toBe(201);
    expect(parseResponseBody(response)).toMatchObject({ submissionNumber: "00001A", pollInterval: 1 });
    expect(submission()).toMatchObject({
      formIdentifier: "ChangeOfName",
      companyNumber: "00000001",
      companyAuthenticationCode: "SIMCS01",
      submissionNumber: "00001A",
      dateSigned: "2026-11-22",
    });
    expect(submission().document).toBeUndefined();
    expect(submission().formXml).toContain(
      "<MethodOfChange>RESOLUTION</MethodOfChange><ProposedCompanyName>BRAMWELL TENNANT TRADING LIMITED</ProposedCompanyName>" +
        "<MeetingDate>2026-11-20</MeetingDate><SameDay>false</SameDay><NoticeGiven>true</NoticeGiven>",
    );
  });

  test("the same-day service is sent as asked", async () => {
    await ingestHandler(buildEvent({ body: buildNameBody({ sameDay: true }) }));
    expect(submission().formXml).toContain("<SameDay>true</SameDay>");
  });

  test("a change by the articles is refused, as the online service files a change by special resolution only", async () => {
    const response = await ingestHandler(buildEvent({ body: buildNameBody({ method: "articles", meetingDate: undefined }) }));
    expect(response.statusCode).toBe(400);
    expect(parseResponseBody(response).message).toContain("Invalid method - must be one of resolution");
    expect(mockPostToGateway).not.toHaveBeenCalled();
  });

  test("a name with a sensitive word is sent with its permission letter as the envelope's document", async () => {
    const response = await ingestHandler(
      buildEvent({
        body: buildNameBody({
          proposedName: "BRAMWELL ACCREDITED TRAINING LIMITED",
          supportingDocument: { kind: "sensitive-word-permission", contentBase64: PDF_BASE64 },
        }),
      }),
    );

    expect(response.statusCode).toBe(201);
    expect(submission().document).toEqual({
      data: PDF_BASE64,
      date: "2026-11-22",
      filename: "name-permission.pdf",
      contentType: "application/pdf",
      category: "SUPPNAMEAUTH",
    });
  });

  test("the letter is kept out of the filing state and the events", async () => {
    await ingestHandler(
      buildEvent({ body: buildNameBody({ supportingDocument: { kind: "same-as-no-objection", contentBase64: PDF_BASE64 } }) }),
    );
    const lib = await import("@aws-sdk/lib-dynamodb");
    const writes = mockSend.mock.calls
      .map(([cmd]) => cmd)
      .filter((cmd) => cmd instanceof lib.UpdateCommand || cmd instanceof lib.PutCommand);
    const stored = JSON.stringify(writes.map((cmd) => cmd.input));
    expect(stored).toContain('"kind":"change-of-name"');
    expect(stored).not.toContain(PDF_BASE64);
    expect(JSON.stringify(mockEventBridgeSend.mock.calls)).not.toContain(PDF_BASE64);
  });

  test("names a refused proposed name by the page's message id", async () => {
    const response = await ingestHandler(buildEvent({ body: buildNameBody({ proposedName: "BRAMWELL 🚀 LIMITED" }) }));

    expect(response.statusCode).toBe(400);
    expect(parseResponseBody(response).messageIds).toEqual(["ch.name.name-characters"]);
    expect(mockPostToGateway).not.toHaveBeenCalled();
  });

  test("answers 400 in JSON, sending nothing, for each field that is wrong", async () => {
    for (const [overrides, message] of [
      [{ method: "llp" }, "Invalid method"],
      [{ proposedName: "AB" }, "Invalid proposedName - must be 3 to 160 characters"],
      [{ proposedName: "BRAMWELL\tTENNANT LTD" }, "Invalid proposedName - must be 3 to 160 characters"],
      [{ proposedName: "BRAMWELL_TENNANT LTD" }, "Invalid proposedName - must be 3 to 160 characters"],
      [{ proposedName: "simulator example company limited" }, "must differ from the company's present name"],
      [{ meetingDate: undefined }, "Missing meetingDate"],
      [{ meetingDate: "20/11/2026" }, "Invalid meetingDate - must be YYYY-MM-DD"],
      [{ meetingDate: "2026-11-23" }, "must not be after dateSigned"],
      [{ sameDay: "yes" }, "Invalid sameDay"],
      [{ noticeGiven: false }, "Missing noticeGiven"],
      [{ supportingDocument: { kind: "resolution", contentBase64: PDF_BASE64 } }, "Invalid supportingDocument.kind"],
      [{ supportingDocument: { kind: "sensitive-word-permission", contentBase64: "not base64!" } }, "must be the PDF as base64"],
      [
        { supportingDocument: { kind: "sensitive-word-permission", contentBase64: Buffer.from("GIF89a....").toString("base64") } },
        "must be a PDF",
      ],
      [
        {
          supportingDocument: {
            kind: "sensitive-word-permission",
            contentBase64: Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(3_000_000)]).toString("base64"),
          },
        },
        "at most 3000000 bytes",
      ],
      [{ companyAuthCode: "AB" }, "Invalid companyAuthCode"],
    ]) {
      const response = await ingestHandler(buildEvent({ body: buildNameBody(overrides) }));
      expect(response.statusCode, message).toBe(400);
      expect(response.headers["Content-Type"]).toBe("application/json");
      expect(JSON.stringify(parseResponseBody(response))).toContain(message);
    }
    expect(mockPostToGateway).not.toHaveBeenCalled();
  });

  describe("the fee", () => {
    const STANDARD_KEY = "charge#change-company-name#00000001:standard:BRAMWELL TENNANT TRADING LIMITED";
    const SAME_DAY_KEY = "charge#change-company-name#00000001:same-day:BRAMWELL TENNANT TRADING LIMITED";

    // The filer's activity charges, by charge key, as the table holds them, and the account's holds.
    function chargesHeld(charges, holds = []) {
      mockSend.mockImplementation(async (cmd) => {
        const lib = await import("@aws-sdk/lib-dynamodb");
        if (cmd instanceof lib.QueryCommand && cmd.input.ExpressionAttributeValues?.[":prefix"] === "hold#") return { Items: holds };
        if (cmd instanceof lib.QueryCommand) return { Items: [{ bundleId: "resident-pro", subscriptionStatus: "active" }], Count: 1 };
        if (cmd instanceof lib.GetCommand && cmd.input.Key?.chargeKey) return { Item: charges[cmd.input.Key.chargeKey] };
        return {};
      });
    }

    const writes = async () => {
      const lib = await import("@aws-sdk/lib-dynamodb");
      return mockSend.mock.calls.map(([cmd]) => cmd).filter((cmd) => cmd instanceof lib.UpdateCommand);
    };

    test.each([
      [false, "standard", "00000001:standard:BRAMWELL TENNANT TRADING LIMITED"],
      [true, "same-day", "00000001:same-day:BRAMWELL TENNANT TRADING LIMITED"],
    ])(
      "on a live gateway under our presenter, unpaid, the same-day service %s answers 402 fee-due naming the %s price",
      async (sameDay, priceKey, subjectKey) => {
        delete process.env.COMPANIES_HOUSE_GATEWAY_TEST;
        chargesHeld({});
        const response = await ingestHandler(buildEvent({ body: buildNameBody({ sameDay }) }));

        expect(response.statusCode).toBe(402);
        expect(response.headers["Content-Type"]).toBe("application/json");
        expect(parseResponseBody(response)).toMatchObject({
          code: "fee-due",
          activityId: "change-company-name",
          priceKey,
          subjectKey,
          fee: { standard: 20, sameDay: 85 },
        });
        expect(mockAllocateSubmissionNumber).not.toHaveBeenCalled();
        expect(mockPostToGateway).not.toHaveBeenCalled();
      },
    );

    test("a held account's paid fee is refunded, nothing is sent and the answer is 403 fee-account-held", async () => {
      delete process.env.COMPANIES_HOUSE_GATEWAY_TEST;
      mockRefundsCreate.mockClear();
      chargesHeld({ [STANDARD_KEY]: { status: "paid", priceKey: "standard", stripePaymentIntentId: "pi_held" } }, [
        { chargeKey: "hold#dp_1", holdId: "dp_1", reason: "dispute" },
      ]);

      const response = await ingestHandler(buildEvent({ body: buildNameBody({ sameDay: false }) }));

      expect(response.statusCode).toBe(403);
      expect(parseResponseBody(response)).toMatchObject({ code: "fee-account-held", refunded: true });
      expect(mockRefundsCreate).toHaveBeenCalledWith(expect.objectContaining({ payment_intent: "pi_held" }), {
        idempotencyKey: "refund-pi_held",
      });
      const refunded = (await writes()).find((cmd) => cmd.input.ExpressionAttributeValues?.[":refunded"] === "refunded");
      expect(refunded.input.Key.chargeKey).toBe(STANDARD_KEY);
      expect(mockAllocateSubmissionNumber).not.toHaveBeenCalled();
      expect(mockPostToGateway).not.toHaveBeenCalled();
    });

    test("a held account whose paid fee has no payment to refund is told so, and nothing is sent", async () => {
      delete process.env.COMPANIES_HOUSE_GATEWAY_TEST;
      mockRefundsCreate.mockClear();
      chargesHeld({ [STANDARD_KEY]: { status: "paid", priceKey: "standard" } }, [
        { chargeKey: "hold#dp_1", holdId: "dp_1", reason: "dispute" },
      ]);

      const response = await ingestHandler(buildEvent({ body: buildNameBody({ sameDay: false }) }));

      expect(response.statusCode).toBe(403);
      expect(parseResponseBody(response)).toMatchObject({ code: "fee-account-held", refunded: false, refundReason: "no-payment" });
      expect(mockRefundsCreate).not.toHaveBeenCalled();
      expect(mockPostToGateway).not.toHaveBeenCalled();
    });

    test("an unpaid filing whose payment was refused answers 402 with the refusal's code", async () => {
      delete process.env.COMPANIES_HOUSE_GATEWAY_TEST;
      chargesHeld({ [STANDARD_KEY]: { status: "refunded", priceKey: "standard", refusedCode: "fee-subscriber-cap" } });

      const response = await ingestHandler(buildEvent({ body: buildNameBody({ sameDay: false }) }));

      expect(response.statusCode).toBe(402);
      expect(parseResponseBody(response).code).toBe("fee-subscriber-cap");
      expect(mockPostToGateway).not.toHaveBeenCalled();
    });

    test.each([
      [false, STANDARD_KEY, "standard"],
      [true, SAME_DAY_KEY, "same-day"],
    ])(
      "paid for the service asked (same day %s), the filing is sent, keeps the charge for a refund, and marks it used",
      async (sameDay, chargeKey, priceKey) => {
        delete process.env.COMPANIES_HOUSE_GATEWAY_TEST;
        chargesHeld({ [chargeKey]: { status: "paid", priceKey, stripePaymentIntentId: "pi_1" } });
        const response = await ingestHandler(buildEvent({ body: buildNameBody({ sameDay }) }));

        expect(response.statusCode).toBe(201);
        expect(submission().formXml).toContain(`<SameDay>${sameDay}</SameDay>`);
        const updates = await writes();
        const pending = updates.find((cmd) => cmd.input.ExpressionAttributeValues?.[":status"] === "pending");
        expect(pending.input.ExpressionAttributeValues[":data"].feeCharge).toEqual({
          activityId: "change-company-name",
          subjectKey: chargeKey.replace("charge#change-company-name#", ""),
          refundOnReject: true,
        });
        const used = updates.find((cmd) => cmd.input.Key?.chargeKey === chargeKey);
        expect(used.input.ExpressionAttributeValues[":used"]).toBe("used");
      },
    );

    test("a payment for the standard service does not file the same-day service, and a used payment files nothing", async () => {
      delete process.env.COMPANIES_HOUSE_GATEWAY_TEST;
      chargesHeld({ [STANDARD_KEY]: { status: "paid", priceKey: "standard" } });
      expect((await ingestHandler(buildEvent({ body: buildNameBody({ sameDay: true }) }))).statusCode).toBe(402);

      chargesHeld({ [STANDARD_KEY]: { status: "used", priceKey: "standard" } });
      expect((await ingestHandler(buildEvent({ body: buildNameBody({ sameDay: false }) }))).statusCode).toBe(402);
      expect(mockPostToGateway).not.toHaveBeenCalled();
    });

    test("a payment the gateway refuses at the envelope stays paid for the next attempt", async () => {
      delete process.env.COMPANIES_HOUSE_GATEWAY_TEST;
      chargesHeld({ [STANDARD_KEY]: { status: "paid", priceKey: "standard" } });
      mockParseGatewayResponse.mockReturnValue({ errors: [{ number: "604", text: "Invalid Request" }], statuses: [] });
      const response = await ingestHandler(buildEvent());

      expect(response.statusCode).toBe(500);
      expect((await writes()).some((cmd) => cmd.input.Key?.chargeKey === STANDARD_KEY)).toBe(false);
    });

    test("on a live gateway no request field or header turns the fee into a test submission", async () => {
      delete process.env.COMPANIES_HOUSE_GATEWAY_TEST;
      chargesHeld({});
      for (const [overrides, headers] of [
        [{ gatewayTest: true, GatewayTest: "1", testFlag: "1", COMPANIES_HOUSE_GATEWAY_TEST: "true" }, {}],
        [{ sameDay: false }, { "Gov-Test-Scenario": "ACCEPT" }],
        [{ ownPresenter: null }, { "X-Presenter-Id": "66666666000", "X-Presenter-Code": "OWNCODE1" }],
      ]) {
        const response = await ingestHandler(buildEvent({ body: buildNameBody(overrides), headers }));
        expect(response.statusCode).toBe(402);
        expect(response.headers["Content-Type"]).toBe("application/json");
      }
      expect(mockAllocateSubmissionNumber).not.toHaveBeenCalled();
      expect(mockPostToGateway).not.toHaveBeenCalled();
    });

    test("on a live gateway under the filer's own presenter, whose credit account pays the fee, the filing is sent", async () => {
      delete process.env.COMPANIES_HOUSE_GATEWAY_TEST;
      chargesHeld({});
      const response = await ingestHandler(buildEvent({ body: buildNameBody({ ownPresenter: { id: "66666666000", code: "OWNCODE1" } }) }));

      expect(response.statusCode).toBe(201);
      expect(submission()).toMatchObject({ presenterId: "66666666000", presenterCode: "OWNCODE1" });
    });
  });

  test("answers 500 in JSON and marks the filing failed when the gateway rejects the envelope", async () => {
    mockParseGatewayResponse.mockReturnValue({ errors: [{ number: "604", text: "Invalid Request" }], statuses: [] });
    const response = await ingestHandler(buildEvent());
    expect(response.statusCode).toBe(500);
    expect(parseResponseBody(response).message).toBe("Companies House rejected the change of company name submission envelope");
  });

  test("returns 401 when the Cognito bearer token is missing", async () => {
    const response = await ingestHandler(buildEvent({ authorizer: {} }));
    expect(response.statusCode).toBe(401);
    expect(mockPostToGateway).not.toHaveBeenCalled();
  });

  test("refuses the form on prod, where it is not listed, and sends nothing", async () => {
    process.env.ENVIRONMENT_NAME = "prod";
    delete process.env.COMPANIES_HOUSE_GATEWAY_TEST;
    const response = await ingestHandler(buildEvent());
    expect(response.statusCode).toBe(403);
    expect(parseResponseBody(response)).toMatchObject({ code: "ACTIVITY_ENVIRONMENT_RESTRICTED", activityId: "change-company-name" });
    expect(mockPostToGateway).not.toHaveBeenCalled();
  });
});
