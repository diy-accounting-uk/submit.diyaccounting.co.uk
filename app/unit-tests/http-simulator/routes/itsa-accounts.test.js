// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/routes/itsa-accounts.test.js

import { describe, test, expect } from "vitest";
import express from "express";
import request from "supertest";
import { apiEndpoint as itsaAccountsEndpoint } from "@app/http-simulator/routes/itsa-accounts.js";

const NINO = "TC663795B";
const BASE = `/accounts/self-assessment/${NINO}`;
const BALANCE = `${BASE}/balance-and-transactions?onlyOpenItems=true`;

const app = express();
app.use(express.json());
itsaAccountsEndpoint(app);

const today = () => new Date().toISOString().slice(0, 10);

function get(path, scenario) {
  const req = request(app).get(path);
  return scenario ? req.set("Gov-Test-Scenario", scenario) : req;
}

describe("http-simulator/routes/itsa-accounts", () => {
  describe("balance-and-transactions", () => {
    test("default answers HMRC's example balance, documents and financial details", async () => {
      const response = await get(BALANCE);
      expect(response.status).toBe(200);
      expect(response.headers["x-correlationid"]).toBeDefined();
      expect(Object.keys(response.body)).toEqual(["balanceDetails", "codingDetails", "documentDetails", "financialDetails"]);
      expect(response.body.balanceDetails.payableAmount).toBeTypeOf("number");
      expect(response.body.documentDetails.length).toBeGreaterThan(0);
      expect(response.body.financialDetails.length).toBeGreaterThan(0);
    });

    test("NOT_FOUND answers 404 MATCHING_RESOURCE_NOT_FOUND", async () => {
      const response = await get(BALANCE, "NOT_FOUND");
      expect(response.status).toBe(404);
      expect(response.body.code).toBe("MATCHING_RESOURCE_NOT_FOUND");
    });

    test("an unknown scenario answers 400 RULE_INCORRECT_GOV_TEST_SCENARIO", async () => {
      const response = await get(BALANCE, "NOPE");
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("RULE_INCORRECT_GOV_TEST_SCENARIO");
    });

    test("CLIENT_OR_AGENT_NOT_AUTHORISED answers 403", async () => {
      const response = await get(BALANCE, "CLIENT_OR_AGENT_NOT_AUTHORISED");
      expect(response.status).toBe(403);
      expect(response.body.code).toBe("CLIENT_OR_AGENT_NOT_AUTHORISED");
    });

    test("a bad NINO answers 400 FORMAT_NINO", async () => {
      const response = await get("/accounts/self-assessment/BADNINO/balance-and-transactions?onlyOpenItems=true");
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("FORMAT_NINO");
    });

    test.each([
      ["fromDate=2024-13-01&toDate=2024-12-01", "FORMAT_FROM_DATE"],
      ["fromDate=2024-01-01&toDate=24-12-01", "FORMAT_TO_DATE"],
      ["toDate=2024-12-01", "MISSING_FROM_DATE"],
      ["fromDate=2024-01-01", "MISSING_TO_DATE"],
      ["fromDate=2024-12-01&toDate=2024-01-01", "RANGE_TO_DATE_BEFORE_FROM_DATE"],
      ["docNumber=123", "FORMAT_DOC_NUMBER"],
      ["onlyOpenItems=yes&docNumber=306001319972", "FORMAT_ONLY_OPEN_ITEMS"],
      ["includeLocks=1", "FORMAT_INCLUDE_LOCKS"],
      ["calculateAccruedInterest=1", "FORMAT_CALCULATE_ACCRUED_INTEREST"],
      ["customerPaymentInformation=1", "FORMAT_CUSTOMER_PAYMENT_INFORMATION"],
      ["removePOA=1", "FORMAT_REMOVE_PAYMENT_ON_ACCOUNT"],
      ["includeEstimatedCharges=1", "FORMAT_INCLUDE_ESTIMATED_CHARGES"],
    ])("query %s answers 400 %s", async (query, code) => {
      const response = await get(`${BASE}/balance-and-transactions?${query}`);
      expect(response.status).toBe(400);
      expect(response.body.code).toBe(code);
    });

    test.each(["", "?onlyOpenItems=false", "?onlyOpenItems=false&includeLocks=true"])(
      "query %s with no date range and no docNumber answers 400 RULE_INCONSISTENT_QUERY_PARAMS",
      async (query) => {
        const response = await get(`${BASE}/balance-and-transactions${query}`);
        expect(response.status).toBe(400);
        expect(response.body).toEqual({
          code: "RULE_INCONSISTENT_QUERY_PARAMS",
          message: "Provide date range or docNumber when onlyOpenItems is false.",
        });
      },
    );

    test("a docNumber alone is accepted", async () => {
      const response = await get(`${BASE}/balance-and-transactions?docNumber=306001319972`);
      expect(response.status).toBe(200);
    });

    test("a date range of 733 days answers 400 RULE_INVALID_DATE_RANGE", async () => {
      const response = await get(`${BASE}/balance-and-transactions?fromDate=2023-01-01&toDate=2025-01-03`);
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("RULE_INVALID_DATE_RANGE");
    });

    test("a date range of exactly 732 days is accepted", async () => {
      const response = await get(`${BASE}/balance-and-transactions?fromDate=2023-01-01&toDate=2025-01-02`);
      expect(response.status).toBe(200);
    });
  });

  describe("payments-and-allocations", () => {
    test("default answers one payment of a sole trader's size, made in the past, with its allocation", async () => {
      const response = await get(`${BASE}/payments-and-allocations`);
      expect(response.status).toBe(200);
      const [payment] = response.body.payments;
      expect(payment.paymentLot).toBe("081203010024");
      expect(payment.paymentAmount).toBe(1137.6);
      expect(payment.transactionDate <= today()).toBe(true);
      expect(payment.allocations).toHaveLength(1);
      expect(payment.allocations[0].chargeReference).toBe("XM002610011594");
      expect(payment.allocations[0].clearedAmount).toBe(1137.6);
    });

    test("NOT_FOUND answers 404", async () => {
      const response = await get(`${BASE}/payments-and-allocations`, "NOT_FOUND");
      expect(response.status).toBe(404);
      expect(response.body.code).toBe("MATCHING_RESOURCE_NOT_FOUND");
    });

    test("CLIENT_OR_AGENT_NOT_AUTHORISED answers 403", async () => {
      const response = await get(`${BASE}/payments-and-allocations`, "CLIENT_OR_AGENT_NOT_AUTHORISED");
      expect(response.status).toBe(403);
    });

    test("a bad NINO answers 400 FORMAT_NINO", async () => {
      const response = await get("/accounts/self-assessment/123/payments-and-allocations");
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("FORMAT_NINO");
    });

    test.each([
      ["fromDate=bad&toDate=2024-12-01", "FORMAT_FROM_DATE"],
      ["fromDate=2024-01-01&toDate=bad", "FORMAT_TO_DATE"],
      ["fromDate=2024-01-01", "MISSING_TO_DATE"],
      ["toDate=2024-01-01", "MISSING_FROM_DATE"],
      ["fromDate=2024-12-01&toDate=2024-01-01", "RANGE_TO_DATE_BEFORE_FROM_DATE"],
      ["fromDate=2022-01-01&toDate=2024-01-04", "RULE_INVALID_DATE_RANGE"],
      ["paymentLot=!!&paymentLotItem=000001", "FORMAT_PAYMENT_LOT"],
      ["paymentLot=081203010024&paymentLotItem=abc", "FORMAT_PAYMENT_LOT_ITEM"],
      ["paymentLotItem=000001", "MISSING_PAYMENT_LOT"],
      ["paymentLot=081203010024", "MISSING_PAYMENT_LOT_ITEM"],
      ["paymentLot=081203010024&paymentLotItem=000001&fromDate=2024-01-01&toDate=2024-02-01", "RULE_INCONSISTENT_QUERY_PARAMS"],
    ])("query %s answers 400 %s", async (query, code) => {
      const response = await get(`${BASE}/payments-and-allocations?${query}`);
      expect(response.status).toBe(400);
      expect(response.body.code).toBe(code);
    });

    test("a date range of exactly 732 days is accepted", async () => {
      const response = await get(`${BASE}/payments-and-allocations?fromDate=2023-01-01&toDate=2025-01-02`);
      expect(response.status).toBe(200);
    });

    test("a payment lot and item together are accepted", async () => {
      const response = await get(`${BASE}/payments-and-allocations?paymentLot=081203010024&paymentLotItem=000001`);
      expect(response.status).toBe(200);
    });
  });

  describe("charge history", () => {
    const paths = {
      "by transaction id": `${BASE}/charges/transactionId/X92AM39DLE3D`,
      "by charge reference": `${BASE}/charges/chargeReference/Ck106547829351`,
      "older transaction id form": `${BASE}/charges/X92AM39DLE3D`,
    };

    test.each(Object.entries(paths))("%s default answers an amended payment on account", async (_name, path) => {
      const response = await get(path);
      expect(response.status).toBe(200);
      const [history] = response.body.chargeHistoryDetails;
      expect(history.transactionId).toBe("X123456790A");
      expect(history.taxYear).toMatch(/^\d{4}-\d{2}$/);
      expect(history.totalAmount).toBe(1620);
      expect(history.changeDate <= today()).toBe(true);
      expect(history.changeReason).toBe("Amended return, Customer Request");
    });

    test.each(Object.entries(paths))("%s NOT_FOUND answers 404", async (_name, path) => {
      const response = await get(path, "NOT_FOUND");
      expect(response.status).toBe(404);
      expect(response.body.code).toBe("MATCHING_RESOURCE_NOT_FOUND");
    });

    test.each(Object.entries(paths))("%s answers 403 for CLIENT_OR_AGENT_NOT_AUTHORISED", async (_name, path) => {
      const response = await get(path, "CLIENT_OR_AGENT_NOT_AUTHORISED");
      expect(response.status).toBe(403);
    });

    test("the keyed paths are not read as a transaction id", async () => {
      const keyed = await get(`${BASE}/charges/chargeReference/BADREF`);
      expect(keyed.status).toBe(400);
      expect(keyed.body.code).toBe("FORMAT_CHARGE_REFERENCE");
      const byId = await get(`${BASE}/charges/transactionId/not-valid!`);
      expect(byId.status).toBe(400);
      expect(byId.body.code).toBe("FORMAT_TRANSACTION_ID");
    });

    test("a transaction id over 12 characters answers 400 on the older path", async () => {
      const response = await get(`${BASE}/charges/X92AM39DLE3DX`);
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("FORMAT_TRANSACTION_ID");
    });

    test("a bad NINO answers 400 FORMAT_NINO on each path", async () => {
      for (const path of [
        "/accounts/self-assessment/BAD/charges/transactionId/X92AM39DLE3D",
        "/accounts/self-assessment/BAD/charges/chargeReference/Ck106547829351",
        "/accounts/self-assessment/BAD/charges/X92AM39DLE3D",
      ]) {
        const response = await get(path);
        expect(response.status).toBe(400);
        expect(response.body.code).toBe("FORMAT_NINO");
      }
    });
  });

  describe("coding-out amounts", () => {
    const path = `${BASE}/2021-22/collection/tax-code`;

    test("user answers HMRC's example amounts", async () => {
      const response = await get(`${path}?source=user`);
      expect(response.status).toBe(200);
      expect(response.body.taxCodeComponents.payeUnderpayment[0].amount).toBe(14.45);
      expect(response.body.taxCodeComponents.inYearAdjustment.source).toBe("user");
      expect(response.body.unmatchedCustomerSubmissions.debt[0].amount).toBe(54.79);
    });

    test("no source answers the latest source with HMRC's amounts", async () => {
      const response = await get(path);
      expect(response.status).toBe(200);
      expect(response.body.taxCodeComponents.payeUnderpayment[0].amount).toBe(14.45);
      expect(response.body.taxCodeComponents.payeUnderpayment[0].source).toBe("latest");
      expect(response.body.taxCodeComponents.inYearAdjustment.source).toBe("latest");
    });

    test("hmrcHeld answers HMRC's amounts with the hmrcHeld source", async () => {
      const response = await get(`${path}?source=hmrcHeld`);
      expect(response.status).toBe(200);
      expect(response.body.taxCodeComponents.debt[0].amount).toBe(12.01);
      expect(response.body.taxCodeComponents.debt[0].source).toBe("hmrcHeld");
    });

    test("STATEFUL answers the requested source, and 404 for hmrcHeld", async () => {
      const user = await get(`${path}?source=user`, "STATEFUL");
      expect(user.status).toBe(200);
      const held = await get(`${path}?source=hmrcHeld`, "STATEFUL");
      expect(held.status).toBe(404);
      expect(held.body.code).toBe("MATCHING_RESOURCE_NOT_FOUND");
    });

    test("an unknown source answers 400 FORMAT_SOURCE", async () => {
      const response = await get(`${path}?source=other`);
      expect(response.status).toBe(400);
      expect(response.body).toEqual({ code: "FORMAT_SOURCE", message: "The format of the supplied source is not valid." });
    });

    test("NOT_FOUND answers 404", async () => {
      const response = await get(path, "NOT_FOUND");
      expect(response.status).toBe(404);
    });

    test("CLIENT_OR_AGENT_NOT_AUTHORISED answers 403", async () => {
      const response = await get(path, "CLIENT_OR_AGENT_NOT_AUTHORISED");
      expect(response.status).toBe(403);
    });

    test.each([
      ["/accounts/self-assessment/BAD/2021-22/collection/tax-code", "FORMAT_NINO"],
      [`${BASE}/2021/collection/tax-code`, "FORMAT_TAX_YEAR"],
      [`${BASE}/2021-23/collection/tax-code`, "RULE_TAX_YEAR_RANGE_INVALID"],
      [`${BASE}/2018-19/collection/tax-code`, "RULE_TAX_YEAR_NOT_SUPPORTED"],
    ])("%s answers 400 %s", async (badPath, code) => {
      const response = await get(badPath);
      expect(response.status).toBe(400);
      expect(response.body.code).toBe(code);
    });
  });

  describe("coding-out status", () => {
    const path = `${BASE}/2021-22/collection/tax-code/coding-out/status`;

    test("default answers a status processed in the current tax year's run", async () => {
      const response = await get(path);
      expect(response.status).toBe(200);
      expect(Object.keys(response.body)).toEqual(["processingDate", "nino", "taxYear", "optOutIndicator"]);
      expect(response.body.processingDate.slice(0, 10) < today()).toBe(true);
      expect(response.body.taxYear).toMatch(/^\d{4}-\d{2}$/);
      expect(response.body.optOutIndicator).toBe(true);
    });

    test("STATEFUL answers the default", async () => {
      const response = await get(path, "STATEFUL");
      expect(response.status).toBe(200);
    });

    test("BUSINESS_PARTNER_NOT_EXIST answers 400", async () => {
      const response = await get(path, "BUSINESS_PARTNER_NOT_EXIST");
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("RULE_BUSINESS_PARTNER_NOT_EXIST");
    });

    test("ITSA_CONTRACT_OBJECT_NOT_EXIST answers 400", async () => {
      const response = await get(path, "ITSA_CONTRACT_OBJECT_NOT_EXIST");
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("RULE_ITSA_CONTRACT_OBJECT_NOT_EXIST");
    });

    test("NOT_FOUND is not a scenario of this endpoint", async () => {
      const response = await get(path, "NOT_FOUND");
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("RULE_INCORRECT_GOV_TEST_SCENARIO");
    });

    test("CLIENT_OR_AGENT_NOT_AUTHORISED answers 403", async () => {
      const response = await get(path, "CLIENT_OR_AGENT_NOT_AUTHORISED");
      expect(response.status).toBe(403);
    });

    test.each([
      ["/accounts/self-assessment/BAD/2021-22/collection/tax-code/coding-out/status", "FORMAT_NINO"],
      [`${BASE}/21-22/collection/tax-code/coding-out/status`, "FORMAT_TAX_YEAR"],
      [`${BASE}/2021-24/collection/tax-code/coding-out/status`, "RULE_TAX_YEAR_RANGE_INVALID"],
      [`${BASE}/2018-19/collection/tax-code/coding-out/status`, "RULE_TAX_YEAR_NOT_SUPPORTED"],
    ])("%s answers 400 %s", async (badPath, code) => {
      const response = await get(badPath);
      expect(response.status).toBe(400);
      expect(response.body.code).toBe(code);
    });
  });

  describe("penalties", () => {
    const path = `${BASE}/penalties`;

    test("default answers late submission and late payment penalties", async () => {
      const response = await get(path);
      expect(response.status).toBe(200);
      expect(response.body.lateSubmissionPenalty.details).toHaveLength(2);
      expect(response.body.latePaymentPenalty.details).toHaveLength(1);
      expect(response.body.totalisations.penalisedPrincipalTotal).toBe(1450);
      expect(response.body.lateSubmissionPenalty.summary.regimeThreshold).toBe(4);
    });

    test("NO_PENALTIES answers HMRC's empty example", async () => {
      const response = await get(path, "NO_PENALTIES");
      expect(response.status).toBe(200);
      expect(response.body).toEqual({});
    });

    test("LATE_SUBMISSION answers one late submission penalty only", async () => {
      const response = await get(path, "LATE_SUBMISSION");
      expect(response.body.lateSubmissionPenalty.details).toHaveLength(1);
      expect(response.body.latePaymentPenalty).toBeUndefined();
    });

    test("LATE_PAYMENT answers one late payment penalty only", async () => {
      const response = await get(path, "LATE_PAYMENT");
      expect(response.body.latePaymentPenalty.details).toHaveLength(1);
      expect(response.body.lateSubmissionPenalty).toBeUndefined();
    });

    test("MULTIPLE_PENALTIES answers one of each", async () => {
      const response = await get(path, "MULTIPLE_PENALTIES");
      expect(response.body.lateSubmissionPenalty.details).toHaveLength(1);
      expect(response.body.latePaymentPenalty.details).toHaveLength(1);
    });

    test("MULTIPLE_LATE_PAYMENT_PENALTIES answers two late payment penalties", async () => {
      const response = await get(path, "MULTIPLE_LATE_PAYMENT_PENALTIES");
      expect(response.body.latePaymentPenalty.details).toHaveLength(2);
    });

    test("MULTIPLE_INACTIVE_LATE_SUBMISSION_PENALTIES answers two inactive points", async () => {
      const response = await get(path, "MULTIPLE_INACTIVE_LATE_SUBMISSION_PENALTIES");
      const { details, summary } = response.body.lateSubmissionPenalty;
      expect(details.map((d) => d.penaltyStatus)).toEqual(["inactive", "inactive"]);
      expect(summary.activePenaltyPoints).toBe(0);
      expect(summary.inactivePenaltyPoints).toBe(2);
    });

    test("THRESHOLD_LATE_SUBMISSION_PENALTIES reaches the threshold with a first charge", async () => {
      const response = await get(path, "THRESHOLD_LATE_SUBMISSION_PENALTIES");
      const { summary } = response.body.lateSubmissionPenalty;
      expect(summary.activePenaltyPoints).toBe(summary.regimeThreshold);
      expect(summary.penaltyChargeAmount).toBeGreaterThan(0);
      expect(response.body.lateSubmissionPenalty.details.at(-1).penaltyCategory).toBe("threshold");
    });

    test("CHARGE_LATE_SUBMISSION_PENALTIES goes over the threshold with a second charge", async () => {
      const response = await get(path, "CHARGE_LATE_SUBMISSION_PENALTIES");
      const { details, summary } = response.body.lateSubmissionPenalty;
      expect(summary.activePenaltyPoints).toBeGreaterThan(summary.regimeThreshold);
      expect(details.at(-1).penaltyCategory).toBe("charge");
    });

    test("an unknown scenario answers 400 RULE_INCORRECT_GOV_TEST_SCENARIO", async () => {
      const response = await get(path, "NOPE");
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("RULE_INCORRECT_GOV_TEST_SCENARIO");
    });

    test("CLIENT_OR_AGENT_NOT_AUTHORISED answers 403", async () => {
      const response = await get(path, "CLIENT_OR_AGENT_NOT_AUTHORISED");
      expect(response.status).toBe(403);
    });

    test("a bad NINO answers 400 FORMAT_NINO", async () => {
      const response = await get("/accounts/self-assessment/BAD/penalties");
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("FORMAT_NINO");
    });
  });
});
