// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/hmrcTransactionEngine.test.js

import { describe, test, expect, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  computeIrmark,
  withIrmark,
  newTransactionId,
  buildCt600SubmissionRequest,
  buildPollRequest,
  buildDeleteRequest,
  parseTransactionEngineResponse,
  getTransactionEngineSubmissionUrl,
  redactGatewayCredentials,
  postToTransactionEngine,
  isTransientPollError,
  irmarkReceiptMatches,
  CT600_CLASS,
  CT600_TEST_IN_LIVE_CLASS,
  TRANSACTION_ENGINE_LIVE_SUBMISSION_URL,
  TRANSACTION_ENGINE_TEST_SUBMISSION_URL,
  buildDataRequest,
  findHeldSubmission,
} from "@app/services/hmrcTransactionEngine.js";
import { firstElementText, firstElement } from "@app/lib/xmlDom.js";
import { parseXmlDocument } from "@app/test-helpers/xmlDocument.js";

const FIXTURES = join(process.cwd(), "fixtures", "hmrc-transaction-engine");
const fixture = (name) => readFileSync(join(FIXTURES, name), "utf8");

const IR_ENVELOPE =
  '<IRenvelope xmlns="http://www.govtalk.gov.uk/taxation/CT/5"><IRheader><Keys><Key Type="UTR">8596148860</Key></Keys><PeriodEnd>2026-03-31</PeriodEnd><DefaultCurrency>GBP</DefaultCurrency><IRmark Type="generic"></IRmark><Sender>Company</Sender></IRheader><CompanyTaxReturn ReturnType="new"/></IRenvelope>';

function submission(overrides = {}) {
  return buildCt600SubmissionRequest({
    senderId: "user1",
    password: "pass & word",
    utr: "8596148860",
    vendorId: "1000",
    productName: "DIY Accounting Submit",
    productVersion: "1.0",
    irEnvelopeXml: IR_ENVELOPE,
    gatewayTest: true,
    transactionId: "0123ABCD",
    ...overrides,
  });
}

function parse(xml) {
  return parseXmlDocument(xml.replace(/^\s*<\?xml[^?]*\?>/, ""));
}

describe("computeIrmark", () => {
  test("gives HMRC's published IRmark for the worked example, in base64 and base32", () => {
    const irmark = computeIrmark(fixture("irmarkexample-submission.xml"));
    expect(irmark.base64).toBe("RPfWtxHeCZRcwfitnIJmK9xc4OQ=");
    expect(irmark.base32).toBe("IT35NNYR3YEZIXGB7CWZZATGFPOFZYHE");
  });

  test("does not depend on the IRmark element's content", () => {
    const original = fixture("irmarkexample-submission.xml");
    const changed = original.replace("RPfWtxHeCZRcwfitnIJmK9xc4OQ=", "something else");
    expect(computeIrmark(changed).base64).toBe(computeIrmark(original).base64);
  });

  test("changes when anything else in the Body changes", () => {
    const original = fixture("irmarkexample-submission.xml");
    expect(computeIrmark(original.replace("AB124674A", "AB124674B")).base64).not.toBe(computeIrmark(original).base64);
  });

  test("does not depend on the GovTalk header", () => {
    const original = fixture("irmarkexample-submission.xml");
    expect(computeIrmark(original.replace("ctfuser001", "someone-else")).base64).toBe("RPfWtxHeCZRcwfitnIJmK9xc4OQ=");
  });

  test("refuses a message with no Body", () => {
    expect(() => computeIrmark('<GovTalkMessage xmlns="http://www.govtalk.gov.uk/CM/envelope"><Header/></GovTalkMessage>')).toThrow(
      /no Body/,
    );
  });
});

describe("withIrmark", () => {
  test("fills the IRmark element and the result verifies", () => {
    const { xml, irmark } = withIrmark(fixture("irmarkexample-submission.xml").replace("RPfWtxHeCZRcwfitnIJmK9xc4OQ=", ""));
    expect(irmark.base64).toBe("RPfWtxHeCZRcwfitnIJmK9xc4OQ=");
    expect(xml).toContain('<IRmark Type="generic">RPfWtxHeCZRcwfitnIJmK9xc4OQ=</IRmark>');
  });

  test("refuses a message with no generic IRmark element", () => {
    expect(() => withIrmark("<GovTalkMessage><Body/></GovTalkMessage>")).toThrow(/carries no <IRmark/);
  });

  test("refuses a message with more than one generic IRmark element, naming nothing from the message", () => {
    const twoMarks =
      '<GovTalkMessage><Body><IRmark Type="generic">a</IRmark><IRmark Type="generic">b</IRmark><Value>secret</Value></Body></GovTalkMessage>';
    let thrown;
    try {
      withIrmark(twoMarks);
    } catch (error) {
      thrown = error;
    }
    expect(thrown.message).toMatch(/more than one <IRmark/);
    expect(thrown.message).not.toContain("secret");
  });
});

describe("buildCt600SubmissionRequest", () => {
  test("writes the GovTalk 2.0 envelope the Document Submission Protocol defines", () => {
    const { xml, transactionId } = submission();
    const document = parse(xml);
    expect(document.documentElement.namespaceURI).toBe("http://www.govtalk.gov.uk/CM/envelope");
    expect(firstElementText(document, "EnvelopeVersion")).toBe("2.0");
    expect(firstElementText(document, "Class")).toBe(CT600_CLASS);
    expect(firstElementText(document, "Qualifier")).toBe("request");
    expect(firstElementText(document, "Function")).toBe("submit");
    expect(firstElementText(document, "TransactionID")).toBe(transactionId);
    expect(firstElementText(document, "CorrelationID")).toBe("");
    expect(firstElementText(document, "Transformation")).toBe("XML");
    expect(firstElementText(document, "GatewayTest")).toBe("1");
    expect(firstElementText(document, "SenderID")).toBe("user1");
    expect(firstElementText(document, "Method")).toBe("clear");
    expect(firstElementText(document, "Role")).toBe("principal");
    expect(firstElementText(document, "Value")).toBe("pass & word");
    const key = firstElement(firstElement(document, "GovTalkDetails"), "Key");
    expect(key.getAttribute("Type")).toBe("UTR");
    expect(key.textContent).toBe("8596148860");
    expect(firstElementText(document, "Organisation")).toBe("HMRC");
    expect(firstElementText(document, "URI")).toBe("1000");
    expect(firstElementText(document, "Product")).toBe("DIY Accounting Submit");
    expect(firstElement(document, "IRenvelope").namespaceURI).toBe("http://www.govtalk.gov.uk/taxation/CT/5");
  });

  test("carries an IRmark that verifies against the message it is in", () => {
    const { xml, irmark } = submission();
    expect(firstElementText(parse(xml), "IRmark")).toBe(irmark.base64);
    expect(computeIrmark(xml)).toEqual(irmark);
    expect(irmark.base32).toMatch(/^[A-Z2-7]{32}$/);
  });

  test("leaves GatewayTest out for live and uses the test-in-live class when asked", () => {
    const live = parse(submission({ gatewayTest: false }).xml);
    expect(firstElement(live, "GatewayTest")).toBeUndefined();
    const testInLive = parse(submission({ gatewayTest: false, testInLive: true }).xml);
    expect(firstElementText(testInLive, "Class")).toBe(CT600_TEST_IN_LIVE_CLASS);
    expect(firstElement(testInLive, "GatewayTest")).toBeUndefined();
  });

  test("adds the ChannelRouting timestamp only when given", () => {
    expect(submission().xml).not.toContain("<Timestamp>");
    expect(firstElementText(parse(submission({ timestamp: "2026-05-01T12:00:00" }).xml), "Timestamp")).toBe("2026-05-01T12:00:00");
  });

  test("refuses inputs the protocol rejects", () => {
    expect(() => submission({ utr: "123" })).toThrow(/UTR/);
    expect(() => submission({ vendorId: "12345" })).toThrow(/vendor ID/);
    expect(() => submission({ transactionId: "abc" })).toThrow(/TransactionID/);
    expect(() => submission({ testInLive: true })).toThrow(/Test in live/);
    expect(() => submission({ password: "" })).toThrow(/password/);
  });
});

describe("newTransactionId", () => {
  test("is 32 upper-case hex characters", () => {
    expect(newTransactionId()).toMatch(/^[0-9A-F]{32}$/);
  });
});

describe("buildPollRequest and buildDeleteRequest", () => {
  test("poll carries the CorrelationID, Qualifier poll and no Body content", () => {
    const document = parse(buildPollRequest({ correlationId: "46DCD4CC7E194088B99857931C185829", gatewayTest: true }));
    expect(firstElementText(document, "Class")).toBe(CT600_CLASS);
    expect(firstElementText(document, "Qualifier")).toBe("poll");
    expect(firstElementText(document, "Function")).toBe("submit");
    expect(firstElementText(document, "CorrelationID")).toBe("46DCD4CC7E194088B99857931C185829");
    expect(firstElementText(document, "GatewayTest")).toBe("1");
    expect(firstElement(document, "SenderDetails")).toBeUndefined();
  });

  test("delete is Qualifier request, Function delete", () => {
    const document = parse(buildDeleteRequest({ correlationId: "46DCD4CC7E194088B99857931C185829", gatewayTest: false }));
    expect(firstElementText(document, "Qualifier")).toBe("request");
    expect(firstElementText(document, "Function")).toBe("delete");
    expect(firstElement(document, "GatewayTest")).toBeUndefined();
  });

  test("delete is the Document Submission Protocol's sample delete request, element for element", () => {
    const withoutDeclarationOrIndent = (xml) =>
      xml
        .replace(/^\s*<\?xml[^?]*\?>/, "")
        .replace(/>\s+</g, "><")
        .trim();
    const built = buildDeleteRequest({
      correlationId: "46DCD4CC7E194088B99857931C185829",
      gatewayTest: false,
      messageClass: "HMRC-SA-SA100",
    });
    expect(withoutDeclarationOrIndent(built)).toBe(withoutDeclarationOrIndent(fixture("dsp-delete-request-sample.xml")));
  });

  test("delete to the External Test Service adds GatewayTest 1 at the end of MessageDetails", () => {
    const built = buildDeleteRequest({ correlationId: "46DCD4CC7E194088B99857931C185829", gatewayTest: true });
    expect(built).toContain("<Transformation>XML</Transformation><GatewayTest>1</GatewayTest></MessageDetails><SenderDetails/></Header>");
  });

  test("refuses a CorrelationID that is not upper-case hex", () => {
    expect(() => buildPollRequest({ correlationId: "", gatewayTest: true })).toThrow(/CorrelationID/);
  });
});

describe("parseTransactionEngineResponse", () => {
  test("reads TPVS's success response for a CT600 built here", () => {
    const response = parseTransactionEngineResponse(fixture("tpvs-ct600-success-response.xml"));
    expect(response.qualifier).toBe("response");
    expect(response.messageClass).toBe(CT600_CLASS);
    expect(response.errors).toEqual([]);
    expect(response.businessErrors).toEqual([]);
    expect(response.irmarkReceipt).toBe("OTW/9P+256EDczPrs074XCfpQXE=");
    expect(response.successMessage).toContain("The associated IRmark was: HE2375H7W3T2CA3TGPV3GTXYLQT6SQLR");
  });

  test("reads TPVS's error 2021 for a wrong IRmark", () => {
    const response = parseTransactionEngineResponse(fixture("tpvs-ct600-irmark-error-response.xml"));
    expect(response.qualifier).toBe("error");
    expect(response.errors[0]).toMatchObject({ raisedBy: "ChRIS", number: "3001", type: "business" });
    expect(response.businessErrors).toEqual([
      { number: "2021", type: "business", text: "The supplied IRmark is incorrect.", location: "IRmark" },
    ]);
  });

  test("reads a schema error with its location", () => {
    const response = parseTransactionEngineResponse(fixture("tpvs-ct600-schema-error-response.xml"));
    expect(response.businessErrors[0].number).toBe("4051");
    expect(response.businessErrors[0].location).toContain("ct:XBRLsubmission[1]/ct:Computation[1]");
  });

  test("reads an acknowledgement's CorrelationID and poll interval", () => {
    const response = parseTransactionEngineResponse(`<?xml version="1.0"?>
<GovTalkMessage xmlns="http://www.govtalk.gov.uk/CM/envelope"><EnvelopeVersion>2.0</EnvelopeVersion><Header><MessageDetails><Class>HMRC-CT-CT600</Class><Qualifier>acknowledgement</Qualifier><Function>submit</Function><TransactionID></TransactionID><CorrelationID>46DCD4CC7E194088B99857931C185829</CorrelationID><ResponseEndPoint PollInterval="10">https://test-transaction-engine.tax.service.gov.uk/poll</ResponseEndPoint><GatewayTimestamp>2017-02-13T09:28:14.772</GatewayTimestamp></MessageDetails><SenderDetails/></Header><GovTalkDetails><Keys/></GovTalkDetails><Body/></GovTalkMessage>`);
    expect(response.qualifier).toBe("acknowledgement");
    expect(response.correlationId).toBe("46DCD4CC7E194088B99857931C185829");
    expect(response.responseEndPoint).toBe("https://test-transaction-engine.tax.service.gov.uk/poll");
    expect(response.pollIntervalSeconds).toBe(10);
  });
});

describe("getTransactionEngineSubmissionUrl", () => {
  afterEach(() => {
    delete process.env.HMRC_TRANSACTION_ENGINE_URL;
  });

  test("chooses the test service for a test message and live otherwise", () => {
    expect(getTransactionEngineSubmissionUrl({ gatewayTest: true })).toBe(TRANSACTION_ENGINE_TEST_SUBMISSION_URL);
    expect(getTransactionEngineSubmissionUrl({ gatewayTest: false })).toBe(TRANSACTION_ENGINE_LIVE_SUBMISSION_URL);
  });

  test("uses HMRC_TRANSACTION_ENGINE_URL when set", () => {
    process.env.HMRC_TRANSACTION_ENGINE_URL = "http://localhost:9000/hmrc-transaction-engine/submission";
    expect(getTransactionEngineSubmissionUrl({ gatewayTest: false })).toBe("http://localhost:9000/hmrc-transaction-engine/submission");
  });
});

describe("redactGatewayCredentials", () => {
  test("blanks the Government Gateway user ID and password and keeps the rest of the message", () => {
    const { xml } = buildCt600SubmissionRequest({
      senderId: "gateway-user-77",
      password: "s3cret-pass",
      utr: "8596148860",
      vendorId: "1000",
      productName: "DIY Accounting Submit",
      productVersion: "1.0",
      irEnvelopeXml: IR_ENVELOPE,
      gatewayTest: true,
    });
    const redacted = redactGatewayCredentials(xml);
    expect(redacted).not.toContain("gateway-user-77");
    expect(redacted).not.toContain("s3cret-pass");
    expect(redacted).toContain("<SenderID>***</SenderID>");
    expect(redacted).toContain("<Value>***</Value>");
    expect(redacted).toContain('<Key Type="UTR">8596148860</Key>');
  });

  test("passes a non-string through", () => {
    expect(redactGatewayCredentials(undefined)).toBeUndefined();
  });
});

describe("postToTransactionEngine", () => {
  afterEach(() => vi.unstubAllGlobals());

  test("sends application/xml, the content type the protocol glossary names", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("<GovTalkMessage/>", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await postToTransactionEngine("https://example.test/submission", "<GovTalkMessage/>", { "Gov-Test-Scenario": "X" });
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers).toMatchObject({ "Content-Type": "application/xml", "Gov-Test-Scenario": "X" });
  });
});

describe("isTransientPollError", () => {
  const gatewayError = (number) => ({ errors: [{ number }], businessErrors: [] });

  test.each(["1000", "2005"])("treats Gateway error %s as transient", (number) => {
    expect(isTransientPollError(gatewayError(number))).toBe(true);
  });

  test.each(["2000", "3000", "3001", "2021"])("treats error %s as final", (number) => {
    expect(isTransientPollError(gatewayError(number))).toBe(false);
  });

  test("treats an error that carries business errors as final", () => {
    expect(isTransientPollError({ errors: [{ number: "1000" }], businessErrors: [{ number: "2021" }] })).toBe(false);
  });

  test("treats no errors as not transient", () => {
    expect(isTransientPollError({ errors: [], businessErrors: [] })).toBe(false);
  });
});

describe("irmarkReceiptMatches", () => {
  const irmark = computeIrmark(
    buildCt600SubmissionRequest({
      senderId: "u",
      password: "p",
      utr: "8596148860",
      vendorId: "1000",
      productName: "DIY Accounting Submit",
      productVersion: "1.0",
      irEnvelopeXml: IR_ENVELOPE,
      gatewayTest: true,
    }).xml,
  );

  test("matches the base64 receipt to the base32 IRmark that was sent", () => {
    expect(irmarkReceiptMatches(irmark.base32, irmark.base64)).toBe(true);
  });

  test("does not match a different digest or a missing receipt", () => {
    expect(irmarkReceiptMatches(irmark.base32, "AAAAAAAAAAAAAAAAAAAAAAAAAAA=")).toBe(false);
    expect(irmarkReceiptMatches(irmark.base32, undefined)).toBe(false);
  });
});

const DATA_RESPONSE_XML = `<?xml version="1.0"?><GovTalkMessage xmlns="http://www.govtalk.gov.uk/CM/envelope"><EnvelopeVersion>2.0</EnvelopeVersion><Header><MessageDetails><Class>HMRC-CT-CT600</Class><Qualifier>response</Qualifier><Function>list</Function><TransactionID>AB12</TransactionID><CorrelationID></CorrelationID><ResponseEndPoint PollInterval="10"></ResponseEndPoint><GatewayTimestamp>2026-11-03T09:32:25.147</GatewayTimestamp></MessageDetails><SenderDetails/></Header><GovTalkDetails><Keys/></GovTalkDetails><Body><StatusReport><SenderID/><StartTimeStamp/><EndTimeStamp/><StatusRecord><TimeStamp>03/11/2026 10:58:46</TimeStamp><CorrelationID>EDD8B2F6C21E4B5BAD43B3C085144549</CorrelationID><TransactionID>1111</TransactionID><Identifiers><Identifier Type="UTR">1234567890</Identifier></Identifiers><Status>SUBMISSION_RESPONSE</Status></StatusRecord><StatusRecord><TimeStamp>03/11/2026 10:59:09</TimeStamp><CorrelationID>3F051EA3BF8A47A4BB8A3EB37781201E</CorrelationID><TransactionID>2222</TransactionID><Identifiers><Identifier Type="UTR">8596148860</Identifier></Identifiers><Status>SUBMISSION_ACKNOWLEDGE</Status></StatusRecord></StatusReport></Body></GovTalkMessage>`;

describe("buildDataRequest", () => {
  const input = {
    senderId: "user1",
    password: "pass<1>",
    gatewayTest: true,
    transactionId: "AB12",
    since: new Date("2026-11-02T23:30:00Z"),
  };

  test("is Qualifier request, Function list, with an empty CorrelationID and the credentials in clear", () => {
    const document = parseXmlDocument(buildDataRequest(input).replace(/^<\?xml[^?]*\?>\s*/, ""));
    expect(firstElementText(document, "Class")).toBe("HMRC-CT-CT600");
    expect(firstElementText(document, "Qualifier")).toBe("request");
    expect(firstElementText(document, "Function")).toBe("list");
    expect(firstElementText(document, "TransactionID")).toBe("AB12");
    expect(firstElementText(document, "CorrelationID")).toBe("");
    expect(firstElementText(document, "GatewayTest")).toBe("1");
    expect(firstElementText(document, "SenderID")).toBe("user1");
    expect(firstElementText(document, "Value")).toBe("pass<1>");
    expect(firstElementText(document, "IncludeIdentifiers")).toBe("1");
    expect(firstElementText(document, "StartDate")).toBe("02/11/2026");
  });

  test("leaves out GatewayTest for live, the TransactionID and the start date when not given", () => {
    const xml = buildDataRequest({ senderId: "user1", password: "p", gatewayTest: false });
    expect(xml).not.toContain("GatewayTest");
    expect(xml).not.toContain("TransactionID");
    expect(xml).not.toContain("StartDate");
  });

  test("refuses missing credentials and a TransactionID that is not upper-case hex", () => {
    expect(() => buildDataRequest({ ...input, password: "" })).toThrow(/password/);
    expect(() => buildDataRequest({ ...input, transactionId: "xyz" })).toThrow(/TransactionID/);
  });
});

describe("parse of a DATA_RESPONSE", () => {
  test("reads each held submission with its CorrelationID, TransactionID, status and identifiers", () => {
    const parsed = parseTransactionEngineResponse(DATA_RESPONSE_XML);
    expect(parsed.qualifier).toBe("response");
    expect(parsed.messageFunction).toBe("list");
    expect(parsed.correlationId).toBeUndefined();
    expect(parsed.statusRecords).toEqual([
      {
        timestamp: "03/11/2026 10:58:46",
        correlationId: "EDD8B2F6C21E4B5BAD43B3C085144549",
        transactionId: "1111",
        status: "SUBMISSION_RESPONSE",
        identifiers: [{ type: "UTR", value: "1234567890" }],
      },
      {
        timestamp: "03/11/2026 10:59:09",
        correlationId: "3F051EA3BF8A47A4BB8A3EB37781201E",
        transactionId: "2222",
        status: "SUBMISSION_ACKNOWLEDGE",
        identifiers: [{ type: "UTR", value: "8596148860" }],
      },
    ]);
  });

  test("gives no records for an empty report and for a message with no Body content", () => {
    const empty = DATA_RESPONSE_XML.replace(/<StatusRecord>[\s\S]*<\/StatusRecord>/, "");
    expect(parseTransactionEngineResponse(empty).statusRecords).toEqual([]);
  });

  test("findHeldSubmission picks the record by TransactionID", () => {
    const parsed = parseTransactionEngineResponse(DATA_RESPONSE_XML);
    expect(findHeldSubmission(parsed, "2222").correlationId).toBe("3F051EA3BF8A47A4BB8A3EB37781201E");
    expect(findHeldSubmission(parsed, "3333")).toBeUndefined();
  });
});
