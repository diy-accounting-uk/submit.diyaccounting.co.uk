// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/hmrcCtSubmissionStatus.test.js

import { describe, test, beforeEach, afterEach, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const mockGetAsyncRequest = vi.fn();
const mockPutAsyncRequest = vi.fn();
const mockClaimRecording = vi.fn();
const mockReleaseRecording = vi.fn();
const mockReleaseSubmissionLock = vi.fn();
vi.mock("@app/data/dynamoDbAsyncRequestRepository.js", () => ({
  getAsyncRequest: (...args) => mockGetAsyncRequest(...args),
  putAsyncRequest: (...args) => mockPutAsyncRequest(...args),
  claimRecording: (...args) => mockClaimRecording(...args),
  releaseRecording: (...args) => mockReleaseRecording(...args),
  ctReturnLockId: ({ utr, periodStart, periodEnd }) => `lock#ct600#${utr}#${periodStart}#${periodEnd}`,
  releaseSubmissionLock: (...args) => mockReleaseSubmissionLock(...args),
  RECORDING_CLAIM_STALE_MINUTES: 20,
}));

const mockPutReceipt = vi.fn();
vi.mock("@app/data/dynamoDbReceiptRepository.js", () => ({ putReceipt: (...args) => mockPutReceipt(...args) }));

const mockRequestCustomerEmail = vi.fn();
vi.mock("@app/lib/customerEmailRequest.js", () => ({ requestCustomerEmail: (...args) => mockRequestCustomerEmail(...args) }));

vi.mock("@app/lib/activityAlert.js", () => ({
  publishActivityEvent: vi.fn().mockResolvedValue(undefined),
  publishActivityFailureEvent: vi.fn().mockResolvedValue(undefined),
  resolveActorClass: () => "test",
}));
vi.mock("@app/services/tokenEnforcement.js", () => ({ chargeTokenOnSuccess: vi.fn() }));

const mockSleep = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("node:timers/promises", () => ({ setTimeout: mockSleep }));

const mockPost = vi.fn();
vi.mock("@app/services/hmrcTransactionEngine.js", async (importOriginal) => ({
  ...(await importOriginal()),
  postToTransactionEngine: (...args) => mockPost(...args),
}));

const mockLogger = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), trace: vi.fn(), fatal: vi.fn() }));
vi.mock("@app/lib/logger.js", async (importOriginal) => ({ ...(await importOriginal()), createLogger: () => mockLogger }));

import { pollCtSubmission, findHeldCtSubmission, ctPendingRetention } from "@app/services/hmrcCtSubmissionStatus.js";
import { TRANSACTION_ENGINE_TEST_SUBMISSION_URL } from "@app/services/hmrcTransactionEngine.js";
import { CT_RETURN_KIND } from "@app/services/ctReturnKind.js";
import { chargeTokenOnSuccess } from "@app/services/tokenEnforcement.js";
import { publishActivityEvent, publishActivityFailureEvent } from "@app/lib/activityAlert.js";

const CORRELATION_ID = "46DCD4CC7E194088B99857931C185829";
// base64 of 20 bytes 0x00..0x13 and the same bytes in base32
const IRMARK_BASE64 = "AAECAwQFBgcICQoLDA0ODxAREhM=";
const IRMARK_BASE32 = "AAAQEAYEAUDAOCAJBIFQYDIOB4IBCEQT";

function message(qualifier, functionName, { errors = "", body = "" } = {}) {
  return {
    ok: true,
    status: 200,
    data: `<?xml version="1.0"?><GovTalkMessage xmlns="http://www.govtalk.gov.uk/CM/envelope"><EnvelopeVersion>2.0</EnvelopeVersion><Header><MessageDetails><Class>HMRC-CT-CT600</Class><Qualifier>${qualifier}</Qualifier><Function>${functionName}</Function><CorrelationID>${CORRELATION_ID}</CorrelationID><Transformation>XML</Transformation></MessageDetails></Header><GovTalkDetails><Keys/>${errors}</GovTalkDetails><Body>${body}</Body></GovTalkMessage>`,
  };
}

const gatewayError = (number, type = "fatal") =>
  message("error", "submit", {
    errors: `<GovTalkErrors><Error><RaisedBy>Gateway</RaisedBy><Number>${number}</Number><Type>${type}</Type><Text>x</Text></Error></GovTalkErrors>`,
  });

const deleteError = (number) =>
  message("error", "delete", {
    errors: `<GovTalkErrors><Error><RaisedBy>Gateway</RaisedBy><Number>${number}</Number><Type>fatal</Type><Text>x</Text></Error></GovTalkErrors>`,
  });

const successResponse = (digest) =>
  message("response", "submit", {
    body: `<SuccessResponse xmlns="http://www.inlandrevenue.gov.uk/SuccessResponse"><IRmarkReceipt><dsig:Signature xmlns:dsig="http://www.w3.org/2000/09/xmldsig#"><dsig:SignedInfo><dsig:Reference><dsig:DigestValue>${digest}</dsig:DigestValue></dsig:Reference></dsig:SignedInfo></dsig:Signature><Message code="0000">Received</Message></IRmarkReceipt></SuccessResponse>`,
  });

const deleteResponse = () => message("response", "delete");

function pendingRequest() {
  return {
    status: "pending",
    data: {
      kind: CT_RETURN_KIND,
      pollUrl: "https://example.test/poll",
      gatewayTest: true,
      messageClass: "HMRC-CT-CT600",
      utr: "8596148860",
      irmark: IRMARK_BASE32,
    },
  };
}

const deleteCalls = () => mockPost.mock.calls.filter(([, xml]) => xml.includes("<Function>delete</Function>"));
const statusWrites = () => mockPutAsyncRequest.mock.calls.map((call) => call[2]);

beforeEach(() => {
  mockClaimRecording.mockResolvedValue(true);
  mockReleaseRecording.mockResolvedValue(undefined);
});

describe("pollCtSubmission", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAsyncRequest.mockResolvedValue(pendingRequest());
  });

  describe("when Submit last asked", () => {
    const acknowledgement = () => message("acknowledgement", "submit");

    test("an acknowledgement keeps the request pending and records when the Transaction Engine was asked", async () => {
      mockPost.mockResolvedValueOnce(acknowledgement());
      const before = new Date().toISOString();
      await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      const [[, , status, data]] = mockPutAsyncRequest.mock.calls;
      expect(status).toBe("pending");
      expect(data.lastCheckedAt >= before).toBe(true);
      expect(data).toMatchObject({ kind: CT_RETURN_KIND, utr: "8596148860" });
    });

    test("a transient error records when the Transaction Engine was asked", async () => {
      mockPost.mockResolvedValueOnce(gatewayError("1000"));
      await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      expect(mockPutAsyncRequest.mock.calls[0][3].lastCheckedAt).toEqual(expect.any(String));
    });

    test("a read inside the poll interval asks nothing and records nothing", async () => {
      const request = pendingRequest();
      request.data.nextPollAt = new Date(Date.now() + 60000).toISOString();
      request.data.lastCheckedAt = "2026-11-26T09:00:00.000Z";
      mockGetAsyncRequest.mockResolvedValueOnce(request);
      await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      expect(mockPost).not.toHaveBeenCalled();
      expect(mockPutAsyncRequest).not.toHaveBeenCalled();
    });
  });

  describe("transient poll errors", () => {
    test.each(["1000", "2005"])("error %s keeps the submission pending and deletes nothing", async (number) => {
      mockPost.mockResolvedValueOnce(gatewayError(number));
      const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      expect(data).toMatchObject({ statusCode: "PENDING", correlationId: CORRELATION_ID });
      expect(statusWrites()).toEqual(["pending"]);
      expect(deleteCalls()).toHaveLength(0);
    });

    test.each(["3000", "2000"])("error %s ends the submission as a reject and deletes it", async (number) => {
      mockPost.mockResolvedValueOnce(gatewayError(number)).mockResolvedValueOnce(deleteResponse());
      const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      expect(data.statusCode).toBe("REJECT");
      expect(statusWrites()).toEqual(["failed"]);
      expect(deleteCalls()).toHaveLength(1);
    });
  });

  describe("a refusal's log line and event", () => {
    test.each([
      [
        "1046",
        "government-gateway-details-refused",
        "HMRC refused the filer's Government Gateway details for a Company Tax Return (error 1046: x)",
      ],
      ["3001", "transaction-engine-rejected-submission", "HMRC Company Tax Return rejected by the Transaction Engine (error 3001: x)"],
    ])("error %s is logged below error level and named once", async (number, failure, summary) => {
      mockPost.mockResolvedValueOnce(gatewayError(number)).mockResolvedValueOnce(deleteResponse());
      const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      expect(data.errors[0]).toMatchObject({ number, text: "x" });
      expect(mockLogger.error).not.toHaveBeenCalled();
      expect(mockLogger.warn).toHaveBeenCalledWith(expect.objectContaining({ failure }));
      expect(publishActivityFailureEvent.mock.calls).toEqual([
        [
          expect.objectContaining({
            event: "hmrc-ct-return-failed",
            failure,
            summary,
            detail: { activityId: "file-company-tax-return", correlationId: CORRELATION_ID, errorNumbers: [number] },
          }),
        ],
      ]);
    });
  });

  describe("delete retry", () => {
    test("sends the delete again after a SUBMISSION_ERROR and stops at DELETE_RESPONSE", async () => {
      mockPost
        .mockResolvedValueOnce(successResponse(IRMARK_BASE64))
        .mockResolvedValueOnce(deleteError("1000"))
        .mockRejectedValueOnce(new Error("socket hang up"))
        .mockResolvedValueOnce(deleteResponse());
      const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      expect(data.statusCode).toBe("ACCEPT");
      expect(deleteCalls()).toHaveLength(3);
    });

    test("sends the delete to the submission endpoint, not the poll address", async () => {
      mockPost.mockResolvedValueOnce(successResponse(IRMARK_BASE64)).mockResolvedValueOnce(deleteResponse());
      await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      expect(mockPost.mock.calls[0][0]).toBe("https://example.test/poll");
      expect(deleteCalls().map(([url]) => url)).toEqual([TRANSACTION_ENGINE_TEST_SUBMISSION_URL]);
    });

    test("stops sending the delete on error 2000", async () => {
      mockPost.mockResolvedValueOnce(successResponse(IRMARK_BASE64)).mockResolvedValueOnce(deleteError("2000"));
      await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      expect(deleteCalls()).toHaveLength(1);
    });

    test("gives up after three failed attempts and the result stays accepted", async () => {
      mockPost.mockResolvedValueOnce(successResponse(IRMARK_BASE64)).mockResolvedValue(deleteError("1000"));
      const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      expect(data.statusCode).toBe("ACCEPT");
      expect(deleteCalls()).toHaveLength(3);
      expect(data.deleteOwed).toBeUndefined();
    });

    describe("after three failed attempts", () => {
      const OWED = { gatewayTest: true, messageClass: "HMRC-CT-CT600" };

      function completedWithDeleteOwed(status = "completed") {
        return {
          status,
          data: {
            kind: CT_RETURN_KIND,
            statusCode: status === "completed" ? "ACCEPT" : "REJECT",
            correlationId: CORRELATION_ID,
            deleteOwed: OWED,
          },
        };
      }

      test("stores a delete owed mark with what the next delete needs", async () => {
        mockPost.mockResolvedValueOnce(successResponse(IRMARK_BASE64)).mockResolvedValue(deleteError("1000"));
        await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
        const owedWrite = mockPutAsyncRequest.mock.calls.find((call) => call[3].deleteOwed);
        expect(owedWrite[2]).toBe("completed");
        expect(owedWrite[3].deleteOwed).toEqual(OWED);
      });

      test("stores the mark on a rejected request too", async () => {
        mockPost.mockResolvedValueOnce(gatewayError("3000")).mockResolvedValue(deleteError("1000"));
        await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
        const owedWrite = mockPutAsyncRequest.mock.calls.find((call) => call[3].deleteOwed);
        expect(owedWrite[2]).toBe("failed");
      });

      test("the next status read sends the delete, answers without the mark, and clears it on DELETE_RESPONSE", async () => {
        mockGetAsyncRequest.mockResolvedValue(completedWithDeleteOwed());
        mockPost.mockResolvedValueOnce(deleteResponse());
        const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
        expect(deleteCalls()).toHaveLength(1);
        expect(deleteCalls()[0][0]).toBe(TRANSACTION_ENGINE_TEST_SUBMISSION_URL);
        expect(data.deleteOwed).toBeUndefined();
        expect(data.statusCode).toBe("ACCEPT");
        expect(mockPutAsyncRequest).toHaveBeenCalledTimes(1);
        expect(mockPutAsyncRequest.mock.calls[0][3].deleteOwed).toBeUndefined();
      });

      test("error 2000 on the next read clears the mark", async () => {
        mockGetAsyncRequest.mockResolvedValue(completedWithDeleteOwed("failed"));
        mockPost.mockResolvedValueOnce(deleteError("2000"));
        await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
        expect(mockPutAsyncRequest.mock.calls[0][2]).toBe("failed");
        expect(mockPutAsyncRequest.mock.calls[0][3].deleteOwed).toBeUndefined();
      });

      test("keeps the mark when the delete still fails, and sends it again on the read after", async () => {
        mockGetAsyncRequest.mockResolvedValue(completedWithDeleteOwed());
        mockPost.mockResolvedValue(deleteError("1000"));
        await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
        expect(mockPutAsyncRequest.mock.calls[0][3].deleteOwed).toEqual(OWED);
        await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
        expect(deleteCalls()).toHaveLength(6);
      });

      test("a completed request with no mark sends no delete", async () => {
        mockGetAsyncRequest.mockResolvedValue({ status: "completed", data: { kind: CT_RETURN_KIND, statusCode: "ACCEPT" } });
        await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
        expect(mockPost).not.toHaveBeenCalled();
      });
    });
  });

  describe("receipt IRmark", () => {
    test("a matching receipt IRmark is stored without a mismatch flag", async () => {
      mockPost.mockResolvedValueOnce(successResponse(IRMARK_BASE64)).mockResolvedValueOnce(deleteResponse());
      const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      expect(data.irmarkReceiptMismatch).toBeUndefined();
      expect(mockPutReceipt.mock.calls[0][2].irmarkReceiptMismatch).toBeUndefined();
      expect(mockLogger.error).not.toHaveBeenCalled();
    });

    test("a different receipt IRmark is logged as an error and recorded on the result and the receipt", async () => {
      mockPost.mockResolvedValueOnce(successResponse("AAAAAAAAAAAAAAAAAAAAAAAAAAA=")).mockResolvedValueOnce(deleteResponse());
      const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      expect(data).toMatchObject({ statusCode: "ACCEPT", irmarkReceiptMismatch: true });
      expect(mockPutReceipt.mock.calls[0][2].irmarkReceiptMismatch).toBe(true);
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.objectContaining({ hmrcCorrelationId: CORRELATION_ID, sentIrmark: IRMARK_BASE32 }),
      );
    });

    test("a response without a receipt IRmark is a mismatch", async () => {
      mockPost.mockResolvedValueOnce(message("response", "submit", { body: "<SuccessResponse/>" })).mockResolvedValueOnce(deleteResponse());
      const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      expect(data.irmarkReceiptMismatch).toBe(true);
    });
  });

  describe("accepted activity event", () => {
    test("carries HMRC's correlation ID, the IRmark and the receipt id, and sets the lake columns", async () => {
      mockPost.mockResolvedValueOnce(successResponse(IRMARK_BASE64)).mockResolvedValueOnce(deleteResponse());
      const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      const accepted = publishActivityEvent.mock.calls
        .map(([params]) => params)
        .find((params) => params.event === "hmrc-ct-return-accepted");
      expect(accepted.detail).toEqual({
        outcome: "success",
        activityId: "file-company-tax-return",
        hmrcStatus: "ACCEPT",
        correlationId: CORRELATION_ID,
        irmark: IRMARK_BASE32,
        receiptId: data.receiptId,
      });
      expect(data.receiptId).toMatch(new RegExp(`-${CORRELATION_ID}$`));
    });
  });

  describe("one of the two returns of a long period of account", () => {
    const FILING_ID = "0b8f3a52-6f1e-4c8e-9a47-5d2f7c1e4b10";
    const longPeriod = (part) => ({
      filingId: FILING_ID,
      part,
      parts: 2,
      periodOfAccountStart: "2025-01-01",
      periodOfAccountEnd: "2026-03-31",
    });
    const pendingPart = (part) => {
      const request = pendingRequest();
      return { ...request, data: { ...request.data, jointFilingId: FILING_ID, longPeriod: longPeriod(part) } };
    };

    test("part 1 writes the long period into the receipt and the result, and charges one token", async () => {
      mockGetAsyncRequest.mockResolvedValue(pendingPart(1));
      mockPost.mockResolvedValueOnce(successResponse(IRMARK_BASE64)).mockResolvedValueOnce(deleteResponse());
      const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      expect(data).toMatchObject({ statusCode: "ACCEPT", longPeriod: longPeriod(1) });
      expect(mockPutReceipt.mock.calls[0][2].longPeriod).toEqual(longPeriod(1));
      expect(chargeTokenOnSuccess).toHaveBeenCalledTimes(1);
      expect(chargeTokenOnSuccess).toHaveBeenCalledWith("u", "file-company-tax-return");
    });

    test("part 2 writes the long period into the receipt and charges no token", async () => {
      mockGetAsyncRequest.mockResolvedValue(pendingPart(2));
      mockPost.mockResolvedValueOnce(successResponse(IRMARK_BASE64)).mockResolvedValueOnce(deleteResponse());
      const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      expect(data).toMatchObject({ statusCode: "ACCEPT", longPeriod: longPeriod(2) });
      expect(mockPutReceipt.mock.calls[0][2].longPeriod).toEqual(longPeriod(2));
      expect(chargeTokenOnSuccess).not.toHaveBeenCalled();
    });

    test("a rejection keeps the long period on the result and charges nothing", async () => {
      mockGetAsyncRequest.mockResolvedValue(pendingPart(1));
      mockPost.mockResolvedValueOnce(gatewayError("3000")).mockResolvedValueOnce(deleteResponse());
      const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      expect(data).toMatchObject({ statusCode: "REJECT", longPeriod: longPeriod(1) });
      expect(chargeTokenOnSuccess).not.toHaveBeenCalled();
    });

    test("a return that is not part of a long period writes no long period", async () => {
      mockPost.mockResolvedValueOnce(successResponse(IRMARK_BASE64)).mockResolvedValueOnce(deleteResponse());
      const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      expect(data).not.toHaveProperty("longPeriod");
      expect(mockPutReceipt.mock.calls[0][2]).not.toHaveProperty("longPeriod");
    });
  });
});

describe("retention and the wait for HMRC's answer", () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const acknowledgement = () => message("acknowledgement", "submit");

  function sentDaysAgo(days, seconds = 0) {
    return { ...pendingRequest(), createdAt: new Date(Date.now() - days * DAY_MS - seconds * 1000).toISOString() };
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("a pending return keeps a day past the 30-day wait, counted from when it was sent", () => {
    expect(ctPendingRetention("2026-01-01T00:00:00.000Z")).toEqual({ days: 31, from: new Date("2026-01-01T00:00:00.000Z") });
  });

  test("a poll that finds the return still pending keeps the retention counted from sending, not from the poll", async () => {
    const request = sentDaysAgo(3);
    mockGetAsyncRequest.mockResolvedValue(request);
    mockPost.mockResolvedValueOnce(acknowledgement());
    await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
    const [[, , status, , , retention]] = mockPutAsyncRequest.mock.calls;
    expect(status).toBe("pending");
    expect(retention).toEqual({ days: 31, from: new Date(request.createdAt) });
  });

  test("a transient error keeps the retention counted from sending too", async () => {
    const request = sentDaysAgo(1);
    mockGetAsyncRequest.mockResolvedValue(request);
    mockPost.mockResolvedValueOnce(gatewayError("1000"));
    await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
    expect(mockPutAsyncRequest.mock.calls[0][5]).toEqual({ days: 31, from: new Date(request.createdAt) });
  });

  test("an accepted return takes the retention of a finished request", async () => {
    mockGetAsyncRequest.mockResolvedValue(sentDaysAgo(2));
    mockPost.mockResolvedValueOnce(successResponse(IRMARK_BASE64)).mockResolvedValueOnce(deleteResponse());
    await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
    const completed = mockPutAsyncRequest.mock.calls.find((call) => call[2] === "completed");
    expect(completed[5]).toBeUndefined();
  });

  describe("a refused return", () => {
    const refusedWrites = () => mockPutAsyncRequest.mock.calls.filter((call) => call[2] === "failed");

    function wholeReturn() {
      const request = sentDaysAgo(2);
      Object.assign(request.data, {
        clientId: "client-1",
        amended: true,
        formRequest: {
          company: { companyName: "EXAMPLE LIMITED", companyNumber: "00000001", sicCodes: ["62012"] },
          values: { turnover: "91234" },
        },
        filed: {
          boxes: { 1: "EXAMPLE LIMITED", 3: "8596148860", 30: "2025-04-01", 35: "2026-03-31", 145: "91234" },
          ct600a: { total: "91234" },
          computationsIxbrl: "<html>91234</html>",
          accountsIxbrl: "<html>91234</html>",
        },
      });
      return request;
    }

    test("keeps HMRC's reasons, the company and the period for 30 days from HMRC's answer, and nothing else of the return", async () => {
      mockGetAsyncRequest.mockResolvedValue(wholeReturn());
      mockPost.mockResolvedValueOnce(gatewayError("3000")).mockResolvedValueOnce(deleteResponse());
      const before = Date.now();
      const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      const [[, , , stored, , retention]] = refusedWrites();
      expect(refusedWrites()).toHaveLength(1);
      expect(Object.keys(stored).sort()).toEqual(
        [
          "amended",
          "answeredAt",
          "businessErrors",
          "clientId",
          "correlationId",
          "errors",
          "filed",
          "formRequest",
          "irmark",
          "kind",
          "statusCode",
        ].sort(),
      );
      expect(stored.formRequest).toEqual({ company: { companyName: "EXAMPLE LIMITED", companyNumber: "00000001" } });
      expect(stored.filed).toEqual({ boxes: { 30: "2025-04-01", 35: "2026-03-31" } });
      expect(JSON.stringify(stored)).not.toMatch(/8596148860|91234/);
      expect(Date.parse(stored.answeredAt)).toBeGreaterThanOrEqual(before);
      expect(retention).toEqual({ days: 30, from: new Date(stored.answeredAt) });
      expect(data.answeredAt).toBe(stored.answeredAt);
    });

    test("gives its lock back, so the corrected return can go at once", async () => {
      const request = wholeReturn();
      delete request.data.amended;
      mockGetAsyncRequest.mockResolvedValue(request);
      mockPost.mockResolvedValueOnce(gatewayError("3000")).mockResolvedValueOnce(deleteResponse());
      await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      expect(mockReleaseSubmissionLock.mock.calls.map(([userSub, lockId, owner]) => [userSub, lockId, owner])).toEqual([
        ["u", "lock#ct600#8596148860#2025-04-01#2026-03-31", CORRELATION_ID],
      ]);
    });

    test("keeps the same 30 days when the delete at HMRC is owed", async () => {
      mockGetAsyncRequest.mockResolvedValue(wholeReturn());
      mockPost.mockResolvedValueOnce(gatewayError("3000")).mockResolvedValue(deleteError("1000"));
      await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      const [first, owed] = refusedWrites();
      expect(owed[3].deleteOwed).toBeDefined();
      expect(owed[5]).toEqual({ days: 30, from: new Date(first[3].answeredAt) });
    });

    test.each([
      ["sends the owed delete", () => deleteResponse()],
      ["still fails to send it", () => deleteError("1000")],
    ])("a later read that %s does not move the 30 days", async (_, answer) => {
      const answeredAt = new Date(Date.now() - 20 * DAY_MS).toISOString();
      const deleteOwed = { gatewayTest: true, messageClass: "HMRC-CT-CT600" };
      mockGetAsyncRequest.mockResolvedValue({
        status: "failed",
        data: { kind: CT_RETURN_KIND, statusCode: "REJECT", answeredAt, correlationId: CORRELATION_ID, deleteOwed },
      });
      mockPost.mockImplementation(async () => answer());
      await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
      expect(refusedWrites()).toHaveLength(1);
      expect(refusedWrites()[0][5]).toEqual({ days: 30, from: new Date(answeredAt) });
      mockPost.mockReset();
    });
  });

  test("an accepted return whose delete is owed keeps the retention of a finished request", async () => {
    mockGetAsyncRequest.mockResolvedValue(sentDaysAgo(2));
    mockPost.mockResolvedValueOnce(successResponse(IRMARK_BASE64)).mockResolvedValue(deleteError("1000"));
    await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
    const completed = mockPutAsyncRequest.mock.calls.filter((call) => call[2] === "completed");
    expect(completed.map((call) => call[5])).toEqual([undefined, undefined]);
    mockPost.mockReset();
  });

  test("a return 30 days after sending is recorded as no answer from HMRC, and HMRC is not asked", async () => {
    mockGetAsyncRequest.mockResolvedValue(sentDaysAgo(30, 1));
    const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
    expect(mockPost).not.toHaveBeenCalled();
    expect(data).toMatchObject({ kind: CT_RETURN_KIND, statusCode: "NO_ANSWER", correlationId: CORRELATION_ID, irmark: IRMARK_BASE32 });
    const [[, , status, stored, , retention]] = mockPutAsyncRequest.mock.calls;
    expect(status).toBe("failed");
    expect(stored.statusCode).toBe("NO_ANSWER");
    expect(retention).toEqual({ days: 30 });
    expect(chargeTokenOnSuccess).not.toHaveBeenCalled();
  });

  test("a return just inside 30 days is still asked about", async () => {
    mockGetAsyncRequest.mockResolvedValue(sentDaysAgo(29));
    mockPost.mockResolvedValueOnce(acknowledgement());
    const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
    expect(data.statusCode).toBe("PENDING");
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  test("a return still held in the day after the 30-day wait is recorded as no answer by the next poll", async () => {
    mockGetAsyncRequest.mockResolvedValue(sentDaysAgo(30, 20 * 3600));
    const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
    expect(data.statusCode).toBe("NO_ANSWER");
    expect(mockPost).not.toHaveBeenCalled();
  });

  test("a stored no answer is answered from the record without asking HMRC", async () => {
    mockGetAsyncRequest.mockResolvedValue({
      status: "failed",
      data: { kind: CT_RETURN_KIND, statusCode: "NO_ANSWER", correlationId: CORRELATION_ID },
    });
    const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
    expect(data.statusCode).toBe("NO_ANSWER");
    expect(mockPost).not.toHaveBeenCalled();
    expect(mockPutAsyncRequest).not.toHaveBeenCalled();
  });
});

describe("receipt signature", () => {
  const SIGNED_RECEIPT = readFileSync(
    join(process.cwd(), "fixtures", "hmrc-transaction-engine", "receipt-signed-test-certificate.xml"),
    "utf8",
  );
  // base32 of the receipt's DigestValue XwHjMbO6v3X19HZ5W3M1WuioQPE=
  const SIGNED_RECEIPT_IRMARK = "L4A6GMNTXK7XL5PUOZ4VW4ZVLLUKQQHR";
  const TRUSTED_SHA256 = "13FDCF9678B707C605A97CA8F7AD3F5321D522FBC7E46DB8F09295165861D733";

  const receiptResponse = () => ({ ok: true, status: 200, data: SIGNED_RECEIPT });
  const logged = (level, text) => mockLogger[level].mock.calls.map(([entry]) => entry).filter((entry) => entry.message?.includes(text));

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAsyncRequest.mockResolvedValue({ ...pendingRequest(), data: { ...pendingRequest().data, irmark: SIGNED_RECEIPT_IRMARK } });
    mockPost.mockResolvedValueOnce(receiptResponse()).mockResolvedValueOnce(deleteResponse());
  });

  afterEach(() => {
    delete process.env.HMRC_RECEIPT_CERTIFICATE_SHA256;
  });

  test("a trusted certificate is stored as valid and logged with HMRC's correlation ID and the receipt IRmark", async () => {
    process.env.HMRC_RECEIPT_CERTIFICATE_SHA256 = TRUSTED_SHA256;
    const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
    expect(data).toMatchObject({ statusCode: "ACCEPT", receiptSignature: "valid" });
    expect(data.irmarkReceiptMismatch).toBeUndefined();
    expect(mockPutReceipt.mock.calls[0][2]).toMatchObject({ receiptSignature: "valid", gatewayTest: true });
    expect(data.gatewayTest).toBe(true);
    expect(mockRequestCustomerEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "submission-receipt",
        userSub: "u",
        synthetic: true,
        data: expect.objectContaining({ receiptKind: "ct-return" }),
      }),
    );
    expect(logged("info", "receipt signature")[0]).toMatchObject({
      hmrcCorrelationId: CORRELATION_ID,
      receiptIrmark: "XwHjMbO6v3X19HZ5W3M1WuioQPE=",
      receiptSignature: "valid",
      certificateSha256: TRUSTED_SHA256,
    });
  });

  test("no trusted certificate is stored as unknown-certificate and the return stays accepted", async () => {
    const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
    expect(data).toMatchObject({ statusCode: "ACCEPT", receiptSignature: "unknown-certificate" });
    expect(logged("warn", "receipt signature")[0]).toMatchObject({
      receiptSignature: "unknown-certificate",
      hmrcCorrelationId: CORRELATION_ID,
    });
    expect(deleteCalls()).toHaveLength(1);
  });

  test("a receipt whose digest is not reproduced is stored as such, logged at info with both digests, and stays accepted", async () => {
    mockPost.mockReset();
    mockPost.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: SIGNED_RECEIPT.replace("XwHjMbO6v3X19HZ5W3M1WuioQPE=", "XwHjMbO6v3X19HZ5W3M1WuioQPF="),
    });
    mockPost.mockResolvedValueOnce(deleteResponse());
    process.env.HMRC_RECEIPT_CERTIFICATE_SHA256 = TRUSTED_SHA256;
    const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
    expect(data.statusCode).toBe("ACCEPT");
    expect(data.receiptSignature).toBe("digest-not-reproduced");
    expect(mockPutReceipt).toHaveBeenCalledTimes(1);
    expect(logged("info", "receipt signature")[0]).toMatchObject({
      hmrcCorrelationId: CORRELATION_ID,
      receiptSignature: "digest-not-reproduced",
      computedDigest: expect.stringMatching(/^[0-9a-f]{40}$/),
      signedDigest: expect.stringMatching(/^[0-9a-f]{40}$/),
      canonicalization: "http://www.w3.org/TR/2001/REC-xml-c14n-20010315",
    });
    expect(logged("warn", "receipt signature")).toHaveLength(0);
  });

  test("a receipt whose signature cannot be read is stored as invalid, logged at warn, and stays accepted", async () => {
    mockPost.mockReset();
    mockPost.mockResolvedValueOnce({ ok: true, status: 200, data: SIGNED_RECEIPT.replace(/(<dsig:SignatureValue>)./, "$1A") });
    mockPost.mockResolvedValueOnce(deleteResponse());
    const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
    expect(data.receiptSignature).toBe("invalid");
    expect(logged("warn", "receipt signature")[0]).toMatchObject({ receiptSignature: "invalid" });
  });

  test("a pending or rejected poll checks no signature", async () => {
    mockPost.mockReset();
    mockPost.mockResolvedValueOnce(gatewayError("1000"));
    const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
    expect(data.receiptSignature).toBeUndefined();
    expect(logged("warn", "receipt signature")).toHaveLength(0);
  });
});

describe("findHeldCtSubmission", () => {
  const TRANSACTION_ID = "AB12CD";
  const input = {
    senderId: "user1",
    password: "pass1",
    submissionUrl: "https://example.test/submission",
    gatewayTest: true,
    transactionId: TRANSACTION_ID,
    attemptedAt: new Date("2026-11-03T10:00:00Z"),
    waitSeconds: 10,
  };
  const dataResponse = (records = "") =>
    message("response", "list", { body: `<StatusReport><SenderID/><StartTimeStamp/><EndTimeStamp/>${records}</StatusReport>` });
  const record = (transactionId, correlationId, status = "SUBMISSION_ACKNOWLEDGE") =>
    `<StatusRecord><TimeStamp>03/11/2026 10:00:01</TimeStamp><CorrelationID>${correlationId}</CorrelationID><TransactionID>${transactionId}</TransactionID><Status>${status}</Status></StatusRecord>`;

  beforeEach(() => {
    mockPost.mockReset();
    mockSleep.mockClear();
  });

  test("waits the poll interval, sends a DATA_REQUEST and returns the held submission's CorrelationID", async () => {
    mockPost.mockResolvedValueOnce(dataResponse(record("OTHER", "11") + record(TRANSACTION_ID, CORRELATION_ID, "SUBMISSION_RESPONSE")));
    const result = await findHeldCtSubmission(input);
    expect(result).toEqual({ state: "held", correlationId: CORRELATION_ID, status: "SUBMISSION_RESPONSE" });
    expect(mockSleep).toHaveBeenCalledWith(10000);
    const [url, xml] = mockPost.mock.calls[0];
    expect(url).toBe("https://example.test/submission");
    expect(xml).toContain("<Function>list</Function>");
    expect(xml).toContain(`<TransactionID>${TRANSACTION_ID}</TransactionID>`);
    expect(xml).toContain("<StartDate>02/11/2026</StartDate>");
  });

  test("says not-received when the Transaction Engine answers and holds nothing with the TransactionID", async () => {
    mockPost.mockResolvedValueOnce(dataResponse(record("OTHER", "11")));
    expect(await findHeldCtSubmission(input)).toEqual({ state: "not-received" });
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  test("asks again after a failed request and then answers from the second reply", async () => {
    mockPost.mockRejectedValueOnce(new Error("socket hang up")).mockResolvedValueOnce(dataResponse(record(TRANSACTION_ID, CORRELATION_ID)));
    expect((await findHeldCtSubmission(input)).state).toBe("held");
    expect(mockSleep).toHaveBeenCalledTimes(2);
  });

  test("says unknown when every attempt fails or answers with an error, and never says not-received", async () => {
    mockPost.mockResolvedValueOnce({ ok: false, status: 504, data: "" }).mockResolvedValueOnce(gatewayError("1046"));
    expect(await findHeldCtSubmission(input)).toEqual({ state: "unknown" });
    expect(mockPost).toHaveBeenCalledTimes(2);
  });

  test("forwards the extra headers and keeps the password out of the log", async () => {
    mockPost.mockResolvedValueOnce(dataResponse());
    await findHeldCtSubmission({ ...input, extraHeaders: { "Gov-Test-Scenario": "CT600_LOST_REPLY" } });
    expect(mockPost.mock.calls[0][2]).toEqual({ "Gov-Test-Scenario": "CT600_LOST_REPLY" });
    expect(JSON.stringify([...mockLogger.warn.mock.calls, ...mockLogger.info.mock.calls])).not.toContain("pass1");
  });
});

describe("one record of an accepted return", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockClaimRecording.mockResolvedValue(true);
  });

  test("a poll that finds another poll recording the answer waits and asks HMRC nothing", async () => {
    mockGetAsyncRequest.mockResolvedValue({ ...pendingRequest(), status: "recording", recordingSince: new Date().toISOString() });
    const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
    expect(data.statusCode).toBe("PENDING");
    expect(mockPost).not.toHaveBeenCalled();
  });

  test("a recording claim older than its stale time is taken over by the next poll", async () => {
    mockGetAsyncRequest.mockResolvedValue({
      ...pendingRequest(),
      status: "recording",
      recordingSince: new Date(Date.now() - 21 * 60 * 1000).toISOString(),
    });
    mockPost.mockResolvedValueOnce(successResponse(IRMARK_BASE64)).mockResolvedValueOnce(deleteResponse());
    const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
    expect(data.statusCode).toBe("ACCEPT");
    expect(mockPutReceipt).toHaveBeenCalledTimes(1);
  });

  test("a poll that loses the claim answers from the stored acceptance and records nothing", async () => {
    mockClaimRecording.mockResolvedValue(false);
    mockGetAsyncRequest
      .mockResolvedValueOnce(pendingRequest())
      .mockResolvedValueOnce({ status: "completed", data: { kind: CT_RETURN_KIND, statusCode: "ACCEPT", receiptId: "r-1" } });
    mockPost.mockResolvedValueOnce(successResponse(IRMARK_BASE64));
    const { data } = await pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID });
    expect(data).toMatchObject({ statusCode: "ACCEPT", receiptId: "r-1" });
    expect(mockPutReceipt).not.toHaveBeenCalled();
    expect(chargeTokenOnSuccess).not.toHaveBeenCalled();
    expect(mockPutAsyncRequest).not.toHaveBeenCalled();
  });

  test("a record that fails part-way gives the claim back for the next poll", async () => {
    mockGetAsyncRequest.mockResolvedValue(pendingRequest());
    mockPost.mockResolvedValueOnce(successResponse(IRMARK_BASE64));
    mockPutReceipt.mockRejectedValueOnce(new Error("throttled"));
    await expect(pollCtSubmission({ userSub: "u", correlationId: CORRELATION_ID })).rejects.toThrow("throttled");
    expect(mockReleaseRecording).toHaveBeenCalledWith("u", CORRELATION_ID, expect.anything());
  });
});
