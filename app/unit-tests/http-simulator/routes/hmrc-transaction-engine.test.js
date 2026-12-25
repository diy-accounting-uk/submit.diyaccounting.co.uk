// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/routes/hmrc-transaction-engine.test.js

import { describe, test, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import {
  apiEndpoint,
  SUBMISSION_PATH,
  POLL_PATH,
  REJECT_IRMARK_SCENARIO,
  TRANSIENT_POLL_ERROR_SCENARIO,
  LOST_REPLY_SCENARIO,
  LOST_REQUEST_SCENARIO,
  REJECT_SECOND_RETURN_SCENARIO,
  resetTransactionEngineSubmissions,
} from "@app/http-simulator/routes/hmrc-transaction-engine.js";
import {
  buildCt600SubmissionRequest,
  buildPollRequest,
  buildDeleteRequest,
  buildDataRequest,
  findHeldSubmission,
  parseTransactionEngineResponse,
} from "@app/services/hmrcTransactionEngine.js";

const IR_ENVELOPE =
  '<IRenvelope xmlns="http://www.govtalk.gov.uk/taxation/CT/5"><IRheader><Keys><Key Type="UTR">8596148860</Key></Keys><PeriodEnd>2026-03-31</PeriodEnd><DefaultCurrency>GBP</DefaultCurrency><IRmark Type="generic"></IRmark><Sender>Company</Sender></IRheader><CompanyTaxReturn ReturnType="new"/></IRenvelope>';

function submissionXml(irEnvelopeXml = IR_ENVELOPE) {
  return buildCt600SubmissionRequest({
    senderId: "user1",
    password: "password1",
    utr: "8596148860",
    vendorId: "1000",
    productName: "DIY Accounting Submit",
    productVersion: "1.0",
    irEnvelopeXml,
    gatewayTest: true,
  });
}

function app() {
  const server = express();
  apiEndpoint(server);
  return server;
}

async function post(server, path, xml, headers = {}) {
  const response = await request(server).post(path).set("Content-Type", "text/xml").set(headers).send(xml);
  expect(response.status).toBe(200);
  return parseTransactionEngineResponse(response.text);
}

describe("HMRC Transaction Engine simulator", () => {
  beforeEach(() => {
    resetTransactionEngineSubmissions();
  });

  test("acknowledges a submission, answers the poll with a receipt for its IRmark, then deletes it", async () => {
    const server = app();
    const { xml, irmark } = submissionXml();
    const acknowledgement = await post(server, SUBMISSION_PATH, xml);
    expect(acknowledgement.qualifier).toBe("acknowledgement");
    expect(acknowledgement.correlationId).toMatch(/^[0-9A-F]{32}$/);
    expect(acknowledgement.responseEndPoint).toBe(POLL_PATH);
    expect(acknowledgement.pollIntervalSeconds).toBe(1);

    const pollRequest = buildPollRequest({ correlationId: acknowledgement.correlationId, gatewayTest: true });
    const stillProcessing = await post(server, POLL_PATH, pollRequest);
    expect(stillProcessing).toMatchObject({ qualifier: "acknowledgement", correlationId: acknowledgement.correlationId });
    expect(stillProcessing.pollIntervalSeconds).toBe(1);

    const response = await post(server, POLL_PATH, pollRequest);
    expect(response.qualifier).toBe("response");
    expect(response.irmarkReceipt).toBe(irmark.base64);
    expect(response.successMessage).toContain(irmark.base32);

    const deleted = await post(server, POLL_PATH, buildDeleteRequest({ correlationId: acknowledgement.correlationId, gatewayTest: true }));
    expect(deleted).toMatchObject({ qualifier: "response", messageFunction: "delete" });
    const afterDelete = await post(server, POLL_PATH, pollRequest);
    expect(afterDelete.qualifier).toBe("error");
  });

  test("answers error 2021 when the IRmark does not match the Body", async () => {
    const server = app();
    const tampered = submissionXml().xml.replace("<Sender>Company</Sender>", "<Sender>Agent</Sender>");
    const acknowledgement = await post(server, SUBMISSION_PATH, tampered);
    const pollRequest = buildPollRequest({ correlationId: acknowledgement.correlationId, gatewayTest: true });
    await post(server, POLL_PATH, pollRequest);
    const response = await post(server, POLL_PATH, pollRequest);
    expect(response.qualifier).toBe("error");
    expect(response.businessErrors[0]).toMatchObject({ number: "2021", text: "The supplied IRmark is incorrect." });
  });

  test("answers error 2021 for a correct IRmark when the submission names the reject scenario", async () => {
    const server = app();
    const acknowledgement = await post(server, SUBMISSION_PATH, submissionXml().xml, { "Gov-Test-Scenario": REJECT_IRMARK_SCENARIO });
    const pollRequest = buildPollRequest({ correlationId: acknowledgement.correlationId, gatewayTest: true });
    expect((await post(server, POLL_PATH, pollRequest)).qualifier).toBe("acknowledgement");
    const response = await post(server, POLL_PATH, pollRequest);
    expect(response.qualifier).toBe("error");
    expect(response.businessErrors[0].number).toBe("2021");
  });

  describe("business validation of the return", () => {
    const envelopeForPeriod = (from, to) =>
      IR_ENVELOPE.replace(
        '<CompanyTaxReturn ReturnType="new"/>',
        `<CompanyTaxReturn ReturnType="new"><CompanyInformation><PeriodCovered><From>${from}</From><To>${to}</To></PeriodCovered></CompanyInformation></CompanyTaxReturn>`,
      );

    async function finalAnswer(server, irEnvelopeXml, headers = {}) {
      const acknowledgement = await post(server, SUBMISSION_PATH, submissionXml(irEnvelopeXml).xml, headers);
      const pollRequest = buildPollRequest({ correlationId: acknowledgement.correlationId, gatewayTest: true });
      expect((await post(server, POLL_PATH, pollRequest)).qualifier).toBe("acknowledgement");
      return post(server, POLL_PATH, pollRequest);
    }

    test("answers business error 9101 for a return period longer than 12 months", async () => {
      const response = await finalAnswer(app(), envelopeForPeriod("2025-01-01", "2026-03-31"));
      expect(response.qualifier).toBe("error");
      expect(response.businessErrors).toHaveLength(1);
      expect(response.businessErrors[0].number).toBe("9101");
      expect(response.businessErrors[0].text).toBe("The return period covered in Boxes 30 and 35 must not be longer than 12 months");
    });

    test("accepts a return period of exactly 12 months", async () => {
      const response = await finalAnswer(app(), envelopeForPeriod("2025-01-01", "2025-12-31"));
      expect(response.qualifier).toBe("response");
      expect(response.irmarkReceipt).toBeTruthy();
    });

    test("accepts the first submission of the second-return scenario and answers 9043 to the next", async () => {
      const server = app();
      const headers = { "Gov-Test-Scenario": REJECT_SECOND_RETURN_SCENARIO };
      const first = await finalAnswer(server, envelopeForPeriod("2025-01-01", "2025-12-31"), headers);
      expect(first.qualifier).toBe("response");
      const second = await finalAnswer(server, envelopeForPeriod("2026-01-01", "2026-03-31"), headers);
      expect(second.qualifier).toBe("error");
      expect(second.businessErrors[0].number).toBe("9043");
      expect(second.businessErrors[0].text).toBe(
        "For V3 submissions - Check that Box 435 agrees with the result of the computation of marginal relief.",
      );
    });

    test("the second-return scenario gives a later filing of two returns the same two answers", async () => {
      const server = app();
      const headers = { "Gov-Test-Scenario": REJECT_SECOND_RETURN_SCENARIO };
      const qualifiers = [];
      for (let send = 0; send < 4; send++) qualifiers.push((await finalAnswer(server, IR_ENVELOPE, headers)).qualifier);
      expect(qualifiers).toEqual(["response", "error", "response", "error"]);
    });

    test("a submission without the second-return scenario is accepted after the scenario has rejected one", async () => {
      const server = app();
      const headers = { "Gov-Test-Scenario": REJECT_SECOND_RETURN_SCENARIO };
      await finalAnswer(server, IR_ENVELOPE, headers);
      await finalAnswer(server, IR_ENVELOPE, headers);
      expect((await finalAnswer(server, IR_ENVELOPE)).qualifier).toBe("response");
    });

    test("a reset forgets the first submission of the scenario", async () => {
      const server = app();
      const headers = { "Gov-Test-Scenario": REJECT_SECOND_RETURN_SCENARIO };
      await finalAnswer(server, IR_ENVELOPE, headers);
      resetTransactionEngineSubmissions();
      expect((await finalAnswer(server, IR_ENVELOPE, headers)).qualifier).toBe("response");
    });
  });

  test("answers Gateway error 1000 on the second poll for the transient scenario, then the receipt", async () => {
    const server = app();
    const { xml, irmark } = submissionXml();
    const acknowledgement = await post(server, SUBMISSION_PATH, xml, { "Gov-Test-Scenario": TRANSIENT_POLL_ERROR_SCENARIO });
    const pollRequest = buildPollRequest({ correlationId: acknowledgement.correlationId, gatewayTest: true });
    expect((await post(server, POLL_PATH, pollRequest)).qualifier).toBe("acknowledgement");
    const transient = await post(server, POLL_PATH, pollRequest);
    expect(transient.qualifier).toBe("error");
    expect(transient.errors[0].number).toBe("1000");
    const response = await post(server, POLL_PATH, pollRequest);
    expect(response.irmarkReceipt).toBe(irmark.base64);
  });

  test("answers a fatal error for a badly formed message or another class", async () => {
    const server = app();
    const malformed = await post(server, SUBMISSION_PATH, "<GovTalkMessage><Body>");
    expect(malformed.qualifier).toBe("error");
    expect(malformed.errors[0].type).toBe("fatal");
    const otherClass = await post(
      server,
      SUBMISSION_PATH,
      submissionXml().xml.replace("<Class>HMRC-CT-CT600</Class>", "<Class>HMRC-SA-SA100</Class>"),
    );
    expect(otherClass.errors[0].text).toContain("HMRC-SA-SA100");
  });

  test("accepts an amended return and answers its receipt like any other", async () => {
    const server = app();
    const { xml, irmark } = submissionXml(IR_ENVELOPE.replace('ReturnType="new"', 'ReturnType="amended"'));
    const acknowledgement = await post(server, SUBMISSION_PATH, xml);
    expect(acknowledgement.qualifier).toBe("acknowledgement");
    const pollRequest = buildPollRequest({ correlationId: acknowledgement.correlationId, gatewayTest: true });
    await post(server, POLL_PATH, pollRequest);
    const response = await post(server, POLL_PATH, pollRequest);
    expect(response.qualifier).toBe("response");
    expect(response.irmarkReceipt).toBe(irmark.base64);
  });

  test("answers a fatal error for a return type that is neither new nor amended", async () => {
    const response = await post(
      app(),
      SUBMISSION_PATH,
      submissionXml(IR_ENVELOPE.replace('ReturnType="new"', 'ReturnType="duplicate"')).xml,
    );
    expect(response.qualifier).toBe("error");
    expect(response.errors[0].text).toContain("duplicate");
  });
  describe("DATA_REQUEST", () => {
    const dataRequest = (transactionId) => buildDataRequest({ senderId: "user1", password: "password1", gatewayTest: true, transactionId });

    test("lists a held submission under its TransactionID, on either path", async () => {
      const server = app();
      const { xml, transactionId } = submissionXml();
      const acknowledgement = await post(server, SUBMISSION_PATH, xml);
      for (const path of [SUBMISSION_PATH, POLL_PATH]) {
        const listed = await post(server, path, dataRequest("AB12"));
        expect(listed).toMatchObject({ qualifier: "response", messageFunction: "list" });
        expect(findHeldSubmission(listed, transactionId)).toMatchObject({
          correlationId: acknowledgement.correlationId,
          status: "SUBMISSION_ACKNOWLEDGE",
          identifiers: [{ type: "UTR", value: "8596148860" }],
        });
      }
    });

    test("lists nothing for a submission that was deleted, and nothing before any submission", async () => {
      const server = app();
      expect((await post(server, SUBMISSION_PATH, dataRequest())).statusRecords).toEqual([]);
      const { xml, transactionId } = submissionXml();
      const acknowledgement = await post(server, SUBMISSION_PATH, xml);
      await post(server, POLL_PATH, buildDeleteRequest({ correlationId: acknowledgement.correlationId, gatewayTest: true }));
      expect(findHeldSubmission(await post(server, SUBMISSION_PATH, dataRequest()), transactionId)).toBeUndefined();
    });

    test("serves a poll sent to the submission path", async () => {
      const server = app();
      const acknowledgement = await post(server, SUBMISSION_PATH, submissionXml().xml);
      const polled = await post(
        server,
        SUBMISSION_PATH,
        buildPollRequest({ correlationId: acknowledgement.correlationId, gatewayTest: true }),
      );
      expect(polled.qualifier).toBe("acknowledgement");
    });
  });

  describe("lost reply scenarios", () => {
    async function postRaw(server, xml, headers) {
      return request(server).post(SUBMISSION_PATH).set("Content-Type", "text/xml").set(headers).send(xml);
    }

    test("CT600_LOST_REPLY answers 504 with no body but keeps the submission", async () => {
      const server = app();
      const { xml, transactionId } = submissionXml();
      const lost = await postRaw(server, xml, { "Gov-Test-Scenario": LOST_REPLY_SCENARIO });
      expect(lost.status).toBe(504);
      expect(lost.text).toBe("");
      const listed = await post(server, SUBMISSION_PATH, buildDataRequest({ senderId: "u", password: "p", gatewayTest: true }));
      expect(findHeldSubmission(listed, transactionId)).toBeDefined();
    });

    test("CT600_LOST_REQUEST answers 504 and keeps nothing", async () => {
      const server = app();
      const { xml, transactionId } = submissionXml();
      expect((await postRaw(server, xml, { "Gov-Test-Scenario": LOST_REQUEST_SCENARIO })).status).toBe(504);
      const listed = await post(server, SUBMISSION_PATH, buildDataRequest({ senderId: "u", password: "p", gatewayTest: true }));
      expect(findHeldSubmission(listed, transactionId)).toBeUndefined();
    });
  });
});
