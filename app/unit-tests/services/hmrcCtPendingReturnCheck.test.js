// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/hmrcCtPendingReturnCheck.test.js
// The scheduled Company Tax Return status check with the page's own poll: the markers and the
// async requests are in-memory stand-ins, and the Transaction Engine answers are canned.

import { describe, test, beforeEach, expect, vi } from "vitest";

const markers = new Map();
const claims = [];
let refuseClaims = false;
vi.mock("@app/data/dynamoDbCtPendingReturnRepository.js", () => ({
  listPendingCtReturns: async () => [...markers.values()],
  openPendingCtFiler: async (marker) => marker.sealedFiler.replace("sealed:", ""),
  claimPendingCtCheck: async (correlationId, { now, intervalSeconds }) => {
    claims.push({ correlationId, now, intervalSeconds });
    return !refuseClaims;
  },
  deletePendingCtReturn: async (correlationId) => {
    markers.delete(correlationId);
  },
}));
vi.mock("@app/data/ctPendingReturnMarker.js", () => ({
  getUnrecordedCtReturn: async (correlationId) => {
    const marker = markers.get(correlationId);
    return marker?.sent ? { ...marker.sent, sentAt: marker.sentAt } : null;
  },
}));

const asyncRequests = new Map();
const asyncPuts = [];
const locks = new Map();
vi.mock("@app/data/dynamoDbAsyncRequestRepository.js", async (importOriginal) => ({
  ctReturnLockId: (await importOriginal()).ctReturnLockId,
  LOCK_HELD_FOR_GOOD: (await importOriginal()).LOCK_HELD_FOR_GOOD,
  holdSubmissionLock: async (userSub, lockId, owner, hold) => {
    if (locks.get(lockId)?.holder !== owner) return false;
    locks.set(lockId, hold);
    return true;
  },
  releaseSubmissionLock: async (userSub, lockId, owner) => {
    if (locks.get(lockId)?.holder === owner) locks.delete(lockId);
  },
  putAsyncRequest: async (userSub, requestId, status, data, tableName, retention, { onlyIfNew = false } = {}) => {
    if (onlyIfNew && asyncRequests.has(`${userSub}/${requestId}`)) return false;
    asyncPuts.push({ userSub, requestId, status, data, retention });
    const existing = asyncRequests.get(`${userSub}/${requestId}`);
    asyncRequests.set(`${userSub}/${requestId}`, { ...existing, status, data, createdAt: existing?.createdAt ?? new Date().toISOString() });
  },
  getAsyncRequest: async (userSub, requestId) => asyncRequests.get(`${userSub}/${requestId}`) ?? null,
  // The conditional write, in one step: pending becomes recording for the first caller only.
  claimRecording: async (userSub, requestId) => {
    const item = asyncRequests.get(`${userSub}/${requestId}`);
    if (item?.status !== "pending") return false;
    asyncRequests.set(`${userSub}/${requestId}`, { ...item, status: "recording", recordingSince: new Date().toISOString() });
    return true;
  },
  releaseRecording: async (userSub, requestId) => {
    const item = asyncRequests.get(`${userSub}/${requestId}`);
    if (item?.status === "recording") asyncRequests.set(`${userSub}/${requestId}`, { ...item, status: "pending" });
  },
  RECORDING_CLAIM_STALE_MINUTES: 20,
}));

// The marks of the emails asked for, on the in-memory request: taken once, and a wait's only while the filing is pending.
vi.mock("@app/data/dynamoDbFilingEmailRepository.js", async (importOriginal) => {
  const { FILING_EMAIL_MARKS } = await importOriginal();
  return {
    FILING_EMAIL_MARKS,
    claimFilingEmail: async (userSub, requestId, kind, tableName, { whilePending = false } = {}) => {
      const item = asyncRequests.get(`${userSub}/${requestId}`);
      if (!item || item[FILING_EMAIL_MARKS[kind]] || (whilePending && item.status !== "pending")) return false;
      asyncRequests.set(`${userSub}/${requestId}`, { ...item, [FILING_EMAIL_MARKS[kind]]: "asked" });
      return true;
    },
    releaseFilingEmail: async (userSub, requestId, kind) => {
      const { [FILING_EMAIL_MARKS[kind]]: _mark, ...item } = asyncRequests.get(`${userSub}/${requestId}`);
      asyncRequests.set(`${userSub}/${requestId}`, item);
    },
  };
});

const mockPutReceipt = vi.fn();
vi.mock("@app/data/dynamoDbReceiptRepository.js", () => ({ putReceipt: (...args) => mockPutReceipt(...args) }));
const mockRequestCustomerEmail = vi.fn();
vi.mock("@app/lib/customerEmailRequest.js", () => ({ requestCustomerEmail: (...args) => mockRequestCustomerEmail(...args) }));
vi.mock("@app/lib/activityAlert.js", () => ({
  publishActivityEvent: vi.fn().mockResolvedValue(undefined),
  publishActivityFailureEvent: vi.fn().mockResolvedValue(undefined),
  resolveActorClass: () => "customer",
}));
vi.mock("@app/services/tokenEnforcement.js", () => ({ chargeTokenOnSuccess: vi.fn() }));

const mockPost = vi.fn();
vi.mock("@app/services/hmrcTransactionEngine.js", async (importOriginal) => ({
  ...(await importOriginal()),
  postToTransactionEngine: (...args) => mockPost(...args),
}));

const mockLogger = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), trace: vi.fn(), fatal: vi.fn() }));
vi.mock("@app/lib/logger.js", async (importOriginal) => ({ ...(await importOriginal()), createLogger: () => mockLogger }));

import { checkPendingCtReturns, CT_PENDING_CHECK_INTERVAL_SECONDS } from "@app/services/hmrcCtPendingReturnCheck.js";
import { pollCtSubmission } from "@app/services/hmrcCtSubmissionStatus.js";
import { ctReturnLockId, LOCK_HELD_FOR_GOOD } from "@app/data/dynamoDbAsyncRequestRepository.js";
import { CT_RETURN_KIND } from "@app/services/ctReturnKind.js";
import { chargeTokenOnSuccess } from "@app/services/tokenEnforcement.js";
import { publishActivityEvent } from "@app/lib/activityAlert.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const IRMARK_BASE64 = "AAECAwQFBgcICQoLDA0ODxAREhM=";
const IRMARK_BASE32 = "AAAQEAYEAUDAOCAJBIFQYDIOB4IBCEQT";

function message(correlationId, qualifier, functionName, { errors = "", body = "" } = {}) {
  return {
    ok: true,
    status: 200,
    data: `<?xml version="1.0"?><GovTalkMessage xmlns="http://www.govtalk.gov.uk/CM/envelope"><EnvelopeVersion>2.0</EnvelopeVersion><Header><MessageDetails><Class>HMRC-CT-CT600</Class><Qualifier>${qualifier}</Qualifier><Function>${functionName}</Function><CorrelationID>${correlationId}</CorrelationID><Transformation>XML</Transformation></MessageDetails></Header><GovTalkDetails><Keys/>${errors}</GovTalkDetails><Body>${body}</Body></GovTalkMessage>`,
  };
}
const acknowledgement = (id) => message(id, "acknowledgement", "submit");
const success = (id) =>
  message(id, "response", "submit", {
    body: `<SuccessResponse xmlns="http://www.inlandrevenue.gov.uk/SuccessResponse"><IRmarkReceipt><dsig:Signature xmlns:dsig="http://www.w3.org/2000/09/xmldsig#"><dsig:SignedInfo><dsig:Reference><dsig:DigestValue>${IRMARK_BASE64}</dsig:DigestValue></dsig:Reference></dsig:SignedInfo></dsig:Signature><Message code="0000">Received</Message></IRmarkReceipt></SuccessResponse>`,
  });
const rejection = (id) =>
  message(id, "error", "submit", {
    errors: `<GovTalkErrors><Error><RaisedBy>ChRIS</RaisedBy><Number>3001</Number><Type>business</Type><Text>Business validation errors</Text></Error></GovTalkErrors>`,
  });
const deleteResponse = (id) => message(id, "response", "delete");

function sendReturn(correlationId, userSub, { sentDaysAgo = 1, nextPollAt = new Date(Date.now() - 1000).toISOString() } = {}) {
  const sentAt = new Date(Date.now() - sentDaysAgo * DAY_MS).toISOString();
  markers.set(correlationId, { correlationId, sentAt, sealedFiler: `sealed:${userSub}` });
  asyncRequests.set(`${userSub}/${correlationId}`, {
    status: "pending",
    createdAt: sentAt,
    data: {
      kind: CT_RETURN_KIND,
      pollUrl: "https://example.test/poll",
      pollIntervalSeconds: 10,
      nextPollAt,
      gatewayTest: true,
      messageClass: "HMRC-CT-CT600",
      utr: "8596148860",
      irmark: IRMARK_BASE32,
    },
  });
  return sentAt;
}

const polls = () => mockPost.mock.calls.filter(([, xml]) => xml.includes("<Qualifier>poll</Qualifier>"));

describe("checkPendingCtReturns", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    markers.clear();
    asyncRequests.clear();
    asyncPuts.length = 0;
    locks.clear();
    claims.length = 0;
    refuseClaims = false;
    mockRequestCustomerEmail.mockResolvedValue({ requested: true });
  });

  test("polls each pending return with its stored correlation ID and response end point, as the filer", async () => {
    sendReturn("AAA1", "filer-a");
    sendReturn("BBB2", "filer-b");
    mockPost.mockImplementation(async (url, xml) => acknowledgement(xml.match(/<CorrelationID>(\w+)</)[1]));
    const result = await checkPendingCtReturns();
    expect(result.checked).toBe(2);
    expect(result.outcomes).toEqual([
      { correlationId: "AAA1", outcome: "pending" },
      { correlationId: "BBB2", outcome: "pending" },
    ]);
    expect(polls().map(([url]) => url)).toEqual(["https://example.test/poll", "https://example.test/poll"]);
    expect(polls()[0][1]).toContain("<CorrelationID>AAA1</CorrelationID>");
    expect(asyncRequests.get("filer-b/BBB2").status).toBe("pending");
    expect(markers.size).toBe(2);
  });

  test("an accepted return writes the receipt, the accepted event and the token charge, and drops its marker", async () => {
    sendReturn("AAA1", "filer-a");
    mockPost.mockResolvedValueOnce(success("AAA1")).mockResolvedValueOnce(deleteResponse("AAA1"));
    const { outcomes } = await checkPendingCtReturns();
    expect(outcomes).toEqual([{ correlationId: "AAA1", outcome: "ACCEPT" }]);
    expect(mockPutReceipt).toHaveBeenCalledTimes(1);
    expect(mockPutReceipt.mock.calls[0][0]).toBe("filer-a");
    expect(mockPutReceipt.mock.calls[0][2]).toMatchObject({ statusCode: "ACCEPT", correlationId: "AAA1" });
    expect(publishActivityEvent).toHaveBeenCalledWith(expect.objectContaining({ event: "hmrc-ct-return-accepted", userSub: "filer-a" }));
    expect(chargeTokenOnSuccess).toHaveBeenCalledWith("filer-a", "file-company-tax-return");
    expect(asyncRequests.get("filer-a/AAA1").status).toBe("completed");
    expect(markers.has("AAA1")).toBe(false);
  });

  test("a rejected return records the rejection, charges nothing and drops its marker", async () => {
    sendReturn("AAA1", "filer-a");
    mockPost.mockResolvedValueOnce(rejection("AAA1")).mockResolvedValueOnce(deleteResponse("AAA1"));
    const { outcomes } = await checkPendingCtReturns();
    expect(outcomes).toEqual([{ correlationId: "AAA1", outcome: "REJECT" }]);
    expect(asyncRequests.get("filer-a/AAA1")).toMatchObject({ status: "failed", data: { statusCode: "REJECT" } });
    expect(mockPutReceipt).not.toHaveBeenCalled();
    expect(chargeTokenOnSuccess).not.toHaveBeenCalled();
    expect(markers.has("AAA1")).toBe(false);
  });

  test("a return inside HMRC's poll interval is not asked about", async () => {
    sendReturn("AAA1", "filer-a", { nextPollAt: new Date(Date.now() + 60_000).toISOString() });
    const { outcomes } = await checkPendingCtReturns();
    expect(outcomes).toEqual([{ correlationId: "AAA1", outcome: "pending" }]);
    expect(mockPost).not.toHaveBeenCalled();
    expect(asyncPuts).toHaveLength(0);
  });

  test("a return another run checked within the interval is skipped", async () => {
    sendReturn("AAA1", "filer-a");
    refuseClaims = true;
    const { outcomes } = await checkPendingCtReturns();
    expect(outcomes).toEqual([{ correlationId: "AAA1", outcome: "checked-recently" }]);
    expect(mockPost).not.toHaveBeenCalled();
    expect(claims[0].intervalSeconds).toBe(CT_PENDING_CHECK_INTERVAL_SECONDS);
  });

  test("a return waiting 30 days is recorded as no answer from HMRC, without asking, and its marker goes", async () => {
    sendReturn("AAA1", "filer-a", { sentDaysAgo: 30 });
    const { outcomes } = await checkPendingCtReturns();
    expect(outcomes).toEqual([{ correlationId: "AAA1", outcome: "NO_ANSWER" }]);
    expect(mockPost).not.toHaveBeenCalled();
    expect(asyncRequests.get("filer-a/AAA1")).toMatchObject({ status: "failed", data: { statusCode: "NO_ANSWER", correlationId: "AAA1" } });
    expect(chargeTokenOnSuccess).not.toHaveBeenCalled();
    expect(markers.has("AAA1")).toBe(false);
  });

  test("a run in the day after the 30-day wait records no answer, before the pending request's retention ends", async () => {
    sendReturn("AAA1", "filer-a", { sentDaysAgo: 30 + 10 / (24 * 60) });
    const { outcomes } = await checkPendingCtReturns();
    expect(outcomes).toEqual([{ correlationId: "AAA1", outcome: "NO_ANSWER" }]);
  });

  test("a return whose pending request could not be stored is found from its marker, and its acceptance is recorded once", async () => {
    sendReturn("AAA1", "filer-a");
    const { pollUrl, nextPollAt, pollIntervalSeconds, ...returnToSend } = asyncRequests.get("filer-a/AAA1").data;
    asyncRequests.clear();
    asyncRequests.set("filer-a/request-1", { status: "sending", data: returnToSend, createdAt: new Date().toISOString() });
    const sent = { requestId: "request-1", acknowledged: { pollUrl, nextPollAt, pollIntervalSeconds } };
    markers.set("AAA1", { ...markers.get("AAA1"), sent });

    expect(await pollCtSubmission({ userSub: "filer-b", correlationId: "AAA1" })).toMatchObject({ notFound: true });
    mockPost.mockResolvedValueOnce(success("AAA1")).mockResolvedValueOnce(deleteResponse("AAA1"));
    const { outcomes } = await checkPendingCtReturns();
    expect(outcomes).toEqual([{ correlationId: "AAA1", outcome: "ACCEPT" }]);
    expect(asyncRequests.get("filer-a/AAA1").status).toBe("completed");
    expect(mockPutReceipt).toHaveBeenCalledTimes(1);
    expect(chargeTokenOnSuccess).toHaveBeenCalledTimes(1);
  });

  describe("the lock of an amended return", () => {
    const period = { utr: "8596148860", periodStart: "2025-04-01", periodEnd: "2026-03-31" };
    const originalLock = ctReturnLockId(period);
    const amendedLock = ctReturnLockId({ ...period, amended: true });
    const heldForGood = { holder: "ORIGINAL", lockedUntil: LOCK_HELD_FOR_GOOD };

    const sendAmendment = (options) => {
      sendReturn("AAA1", "filer-a", options);
      const { data } = asyncRequests.get("filer-a/AAA1");
      Object.assign(data, { amended: true, gatewayTest: false, filed: { boxes: { 30: period.periodStart, 35: period.periodEnd } } });
      locks.set(originalLock, heldForGood);
      locks.set(amendedLock, { holder: "AAA1", lockedUntil: "2027-01-01T00:00:00.000Z" });
      return data;
    };

    test.each([
      ["ACCEPT", 1, success],
      ["REJECT", 1, rejection],
      ["NO_ANSWER", 30, null],
    ])("%s from the scheduled check gives it back, and the accepted original keeps its own", async (outcome, sentDaysAgo, answer) => {
      sendAmendment({ sentDaysAgo });
      if (answer) mockPost.mockResolvedValueOnce(answer("AAA1")).mockResolvedValueOnce(deleteResponse("AAA1"));
      expect((await checkPendingCtReturns()).outcomes).toEqual([{ correlationId: "AAA1", outcome }]);
      expect([...locks]).toEqual([[originalLock, heldForGood]]);
    });

    test("is taken from the claim of the send when neither the hold nor the pending request could be stored", async () => {
      const { pollUrl, nextPollAt, pollIntervalSeconds, ...returnToSend } = sendAmendment();
      locks.set(amendedLock, { holder: "request-1", lockedUntil: "2027-01-01T00:00:00.000Z" });
      asyncRequests.clear();
      asyncRequests.set("filer-a/request-1", { status: "sending", data: returnToSend, createdAt: new Date().toISOString() });
      const acknowledged = { pollUrl, nextPollAt, pollIntervalSeconds, lockClaimedBy: "request-1" };
      markers.set("AAA1", { ...markers.get("AAA1"), sent: { requestId: "request-1", acknowledged } });

      mockPost.mockResolvedValueOnce(acknowledgement("AAA1"));
      expect((await checkPendingCtReturns()).outcomes).toEqual([{ correlationId: "AAA1", outcome: "pending" }]);
      expect(locks.get(amendedLock).holder).toBe("AAA1");
      expect(locks.get(originalLock)).toBe(heldForGood);
    });
  });

  test("a marker whose request is gone is dropped", async () => {
    sendReturn("AAA1", "filer-a");
    asyncRequests.clear();
    const { outcomes } = await checkPendingCtReturns();
    expect(outcomes).toEqual([{ correlationId: "AAA1", outcome: "not-held" }]);
    expect(markers.has("AAA1")).toBe(false);
  });

  test("a failed poll of one return is logged, keeps its marker, and the next return is still checked", async () => {
    sendReturn("AAA1", "filer-a");
    sendReturn("BBB2", "filer-b");
    mockPost.mockRejectedValueOnce(new Error("socket hang up")).mockResolvedValueOnce(acknowledgement("BBB2"));
    const { outcomes } = await checkPendingCtReturns();
    expect(outcomes).toEqual([
      { correlationId: "AAA1", outcome: "error" },
      { correlationId: "BBB2", outcome: "pending" },
    ]);
    expect(markers.has("AAA1")).toBe(true);
    expect(mockLogger.error).toHaveBeenCalledWith(expect.objectContaining({ hmrcCorrelationId: "AAA1", error: "socket hang up" }));
  });

  test("the page's poll and the scheduled check reading one final answer at once record it once", async () => {
    sendReturn("AAA1", "filer-a");
    // Each poll waits until both have asked, so both read the return as pending and get the answer.
    const waitingPolls = [];
    mockPost.mockImplementation(async (url, xml) => {
      if (xml.includes("<Function>delete</Function>")) return deleteResponse("AAA1");
      await new Promise((resolve) => {
        waitingPolls.push(resolve);
        if (waitingPolls.length === 2) waitingPolls.forEach((release) => release());
      });
      return success("AAA1");
    });

    const [page, scheduled] = await Promise.all([pollCtSubmission({ userSub: "filer-a", correlationId: "AAA1" }), checkPendingCtReturns()]);

    expect(polls()).toHaveLength(2);
    expect(mockPutReceipt).toHaveBeenCalledTimes(1);
    expect(mockRequestCustomerEmail).toHaveBeenCalledTimes(1);
    expect(publishActivityEvent.mock.calls.filter(([event]) => event.event === "hmrc-ct-return-accepted")).toHaveLength(1);
    expect(chargeTokenOnSuccess).toHaveBeenCalledTimes(1);
    expect(asyncRequests.get("filer-a/AAA1").status).toBe("completed");
    expect([page.data.statusCode, scheduled.outcomes[0].outcome]).toContain("ACCEPT");
  });

  describe("the emails about a return that is not accepted", () => {
    const emails = (kind) => mockRequestCustomerEmail.mock.calls.map(([email]) => email).filter((email) => !kind || email.kind === kind);
    const refuse = (id) => mockPost.mockResolvedValueOnce(rejection(id)).mockResolvedValueOnce(deleteResponse(id));
    const laterRun = (minutes) => ({ now: new Date(Date.now() + minutes * 60 * 1000) });

    test("a return that has waited a day tells the filer once, however many runs find it waiting", async () => {
      sendReturn("AAA1", "filer-a");
      mockPost.mockImplementation(async () => acknowledgement("AAA1"));
      await checkPendingCtReturns();
      await checkPendingCtReturns(laterRun(15));
      expect(emails()).toHaveLength(1);
      expect(emails()[0]).toMatchObject({
        kind: "filing-waiting",
        userSub: "filer-a",
        synthetic: true,
        data: { regulator: "hmrc", reference: "AAA1" },
      });
    });

    test("a return that has waited less than a day sends nothing", async () => {
      sendReturn("AAA1", "filer-a", { sentDaysAgo: 0.99 });
      mockPost.mockResolvedValueOnce(acknowledgement("AAA1"));
      await checkPendingCtReturns();
      expect(emails()).toHaveLength(0);
    });

    test("a refusal the check finds tells the filer once, with HMRC's reason, and the page never sees the email's record", async () => {
      sendReturn("AAA1", "filer-a");
      refuse("AAA1");
      await checkPendingCtReturns();
      expect(emails()).toEqual([
        expect.objectContaining({
          kind: "filing-refused",
          data: expect.objectContaining({ reasons: [{ code: "3001", text: "Business validation errors" }] }),
        }),
      ]);
      const page = await pollCtSubmission({ userSub: "filer-a", correlationId: "AAA1" });
      expect(page.data.statusCode).toBe("REJECT");
      expect(page.data).not.toHaveProperty("outcomeEmail");
    });

    test("a refusal the page finds sends nothing, and the next check sends nothing either", async () => {
      sendReturn("AAA1", "filer-a");
      refuse("AAA1");
      expect((await pollCtSubmission({ userSub: "filer-a", correlationId: "AAA1" })).data.statusCode).toBe("REJECT");
      const { outcomes } = await checkPendingCtReturns();
      expect(outcomes).toEqual([{ correlationId: "AAA1", outcome: "REJECT" }]);
      expect(emails()).toHaveLength(0);
      expect(markers.has("AAA1")).toBe(false);
    });

    test("a refusal the check finds while the page is open waits, and is not sent once the page has shown it", async () => {
      sendReturn("AAA1", "filer-a");
      asyncRequests.get("filer-a/AAA1").data.pageAskedAt = new Date(Date.now() - 20_000).toISOString();
      refuse("AAA1");
      expect((await checkPendingCtReturns()).outcomes).toEqual([{ correlationId: "AAA1", outcome: "email-owed" }]);
      expect(markers.has("AAA1")).toBe(true);
      expect((await pollCtSubmission({ userSub: "filer-a", correlationId: "AAA1" })).data.statusCode).toBe("REJECT");
      await checkPendingCtReturns(laterRun(15));
      expect(emails()).toHaveLength(0);
      expect(markers.has("AAA1")).toBe(false);
    });

    test("a refusal the check finds while the page is open is sent by the next run when the page closed without it", async () => {
      sendReturn("AAA1", "filer-a");
      asyncRequests.get("filer-a/AAA1").data.pageAskedAt = new Date(Date.now() - 20_000).toISOString();
      refuse("AAA1");
      await checkPendingCtReturns();
      expect(emails()).toHaveLength(0);
      await checkPendingCtReturns(laterRun(15));
      expect(emails("filing-refused")).toHaveLength(1);
      expect(markers.has("AAA1")).toBe(false);
    });

    test("a refusal whose email could not be asked for keeps its marker, and the next run sends it", async () => {
      sendReturn("AAA1", "filer-a");
      refuse("AAA1");
      mockRequestCustomerEmail.mockResolvedValueOnce({ requested: false });
      await checkPendingCtReturns();
      expect(markers.has("AAA1")).toBe(true);
      await checkPendingCtReturns(laterRun(15));
      await checkPendingCtReturns(laterRun(30));
      expect(emails("filing-refused")).toHaveLength(2);
      expect(await mockRequestCustomerEmail.mock.results[1].value).toEqual({ requested: true });
      expect(markers.has("AAA1")).toBe(false);
    });

    test("a return with no answer after 30 days tells the filer once", async () => {
      sendReturn("AAA1", "filer-a", { sentDaysAgo: 30 });
      await checkPendingCtReturns();
      await checkPendingCtReturns(laterRun(15));
      expect(emails()).toHaveLength(1);
      expect(emails()[0].kind).toBe("filing-no-answer");
    });

    test("an accepted return sends its receipt and nothing else", async () => {
      sendReturn("AAA1", "filer-a");
      mockPost.mockResolvedValueOnce(success("AAA1")).mockResolvedValueOnce(deleteResponse("AAA1"));
      await checkPendingCtReturns();
      expect(emails().map(({ kind }) => kind)).toEqual(["submission-receipt"]);
    });
  });
});
