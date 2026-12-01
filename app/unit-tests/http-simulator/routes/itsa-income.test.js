// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/routes/itsa-income.test.js

import { describe, test, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { apiEndpoint as dividends } from "@app/http-simulator/routes/itsa-dividends.js";
import { apiEndpoint as savings } from "@app/http-simulator/routes/itsa-savings.js";
import { apiEndpoint as employments } from "@app/http-simulator/routes/itsa-employments.js";
import { apiEndpoint as pensionsIncome } from "@app/http-simulator/routes/itsa-pensions-income.js";
import { reset } from "@app/http-simulator/state/store.js";

const NINO = "AA123456A";

function currentTaxYear() {
  const now = new Date();
  const start = now.getTime() >= Date.UTC(now.getUTCFullYear(), 3, 6) ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

describe("the simulator's income add-ons", () => {
  let app;
  const taxYear = currentTaxYear();
  beforeEach(() => {
    reset();
    app = express();
    app.use(express.json());
    [dividends, savings, employments, pensionsIncome].forEach((endpoint) => endpoint(app));
  });

  test("keeps the UK dividends for a year, reads them back and deletes them", async () => {
    const path = `/individuals/dividends-income/uk/${NINO}/${taxYear}`;
    expect((await request(app).get(path)).status).toBe(404);
    expect((await request(app).put(path).send({ ukDividends: 1200.5 })).status).toBe(200);
    expect((await request(app).get(path)).body).toEqual({ ukDividends: 1200.5 });
    expect((await request(app).delete(path)).status).toBe(204);
    expect((await request(app).get(path)).status).toBe(404);
  });

  test("refuses a dividends body that is empty, and a tax year HMRC does not take", async () => {
    expect((await request(app).put(`/individuals/dividends-income/uk/${NINO}/${taxYear}`).send({})).body.code).toBe(
      "RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED",
    );
    expect((await request(app).get(`/individuals/dividends-income/uk/${NINO}/2015-16`)).body.code).toBe("RULE_TAX_YEAR_NOT_SUPPORTED");
  });

  test("adds a savings account, lists it, and keeps its interest for a year", async () => {
    const added = await request(app).post(`/individuals/savings-income/uk-accounts/${NINO}`).send({ accountName: "Halifax ISA" });
    expect(added.status).toBe(200);
    const { savingsAccountId } = added.body;
    expect(savingsAccountId).toMatch(/^[A-Za-z0-9]{15}$/);
    expect((await request(app).get(`/individuals/savings-income/uk-accounts/${NINO}`)).body).toEqual({
      savingsAccounts: [{ savingsAccountId, accountName: "Halifax ISA" }],
    });
    const yearPath = `/individuals/savings-income/uk-accounts/${NINO}/${taxYear}/${savingsAccountId}`;
    expect((await request(app).put(yearPath).send({ untaxedUkInterest: 88.4 })).status).toBe(200);
    expect((await request(app).get(yearPath)).body).toEqual({ untaxedUkInterest: 88.4 });
  });

  test("refuses a second savings account of the same name", async () => {
    await request(app).post(`/individuals/savings-income/uk-accounts/${NINO}`).send({ accountName: "Halifax ISA" });
    const again = await request(app).post(`/individuals/savings-income/uk-accounts/${NINO}`).send({ accountName: "Halifax ISA" });
    expect(again.body.code).toBe("RULE_DUPLICATE_ACCOUNT_NAME");
  });

  test("holds one employment from HMRC's records with its pay, which can be ignored and counted again", async () => {
    const base = `/individuals/employments-income/${NINO}/${taxYear}`;
    const list = await request(app).get(base);
    expect(list.body.employments).toHaveLength(1);
    const [{ employmentId }] = list.body.employments;
    expect((await request(app).get(`${base}/${employmentId}/financial-details`)).body.employment.pay.taxablePayToDate).toBe(18250);
    expect((await request(app).post(`${base}/${employmentId}/ignore`)).status).toBe(200);
    expect((await request(app).get(base)).body.employments[0].dateIgnored).toBeDefined();
    expect((await request(app).post(`${base}/${employmentId}/unignore`)).status).toBe(200);
    expect((await request(app).get(base)).body.employments[0].dateIgnored).toBeUndefined();
    expect((await request(app).delete(`${base}/${employmentId}`)).body.code).toBe("RULE_CUSTOM_EMPLOYMENT");
  });

  test("adds a custom employment, gives it pay, and deletes it", async () => {
    const base = `/individuals/employments-income/${NINO}/${taxYear}`;
    const added = await request(app)
      .post(base)
      .send({ employerName: "Calder Joinery", startDate: "2025-06-01", occupationalPension: false });
    const { employmentId } = added.body;
    expect((await request(app).get(base)).body.customEmployments).toEqual([{ employmentId, employerName: "Calder Joinery" }]);
    expect((await request(app).get(`${base}/${employmentId}/financial-details`)).status).toBe(404);
    const pay = { taxablePayToDate: 4000, totalTaxToDate: -20 };
    expect((await request(app).put(`${base}/${employmentId}/financial-details`).send({ employment: { pay } })).status).toBe(200);
    expect((await request(app).get(`${base}/${employmentId}/financial-details`)).body.employment.pay).toEqual(pay);
    expect((await request(app).post(`${base}/${employmentId}/ignore`)).body.code).toBe("RULE_CUSTOM_EMPLOYMENT");
    expect((await request(app).delete(`${base}/${employmentId}`)).status).toBe(204);
  });

  test("keeps the foreign pensions and overseas contributions for a year and deletes them", async () => {
    const path = `/individuals/pensions-income/${NINO}/${taxYear}`;
    const body = {
      foreignPensions: [{ countryCode: "ESP", amountBeforeTax: 5000, taxableAmount: 5000 }],
      overseasPensionContributions: [{ customerReference: "PENSION-1", exemptEmployersPensionContribs: 1200 }],
    };
    expect((await request(app).put(path).send(body)).status).toBe(204);
    expect((await request(app).get(path)).body).toMatchObject(body);
    expect(
      (
        await request(app)
          .put(path)
          .send({ foreignPensions: [{ countryCode: "Spain", taxableAmount: 1 }] })
      ).body.code,
    ).toBe("FORMAT_COUNTRY_CODE");
    expect((await request(app).delete(path)).status).toBe(204);
    expect((await request(app).get(path)).status).toBe(404);
  });

  test("keeps a contribution's SF74 reference and refuses one out of HMRC's pattern with FORMAT_SF74_REF", async () => {
    const path = `/individuals/pensions-income/${NINO}/${taxYear}`;
    const contribution = { exemptEmployersPensionContribs: 1200, sf74reference: "SF74-123456" };
    expect(
      (
        await request(app)
          .put(path)
          .send({ overseasPensionContributions: [contribution] })
      ).status,
    ).toBe(204);
    expect((await request(app).get(path)).body.overseasPensionContributions).toEqual([contribution]);
    const refused = await request(app)
      .put(path)
      .send({ overseasPensionContributions: [{ exemptEmployersPensionContribs: 1, sf74reference: "SF74/123456" }] });
    expect(refused.status).toBe(400);
    expect(refused.body.code).toBe("FORMAT_SF74_REF");
  });

  test("answers 404 to a read under the NOT_FOUND scenario", async () => {
    await request(app).put(`/individuals/dividends-income/uk/${NINO}/${taxYear}`).send({ ukDividends: 1 });
    const read = await request(app).get(`/individuals/dividends-income/uk/${NINO}/${taxYear}`).set("Gov-Test-Scenario", "NOT_FOUND");
    expect(read.status).toBe(404);
  });
});
