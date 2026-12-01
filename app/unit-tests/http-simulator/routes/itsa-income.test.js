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

function currentTaxYearStart() {
  const now = new Date();
  return now.getTime() >= Date.UTC(now.getUTCFullYear(), 3, 6) ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
}

const taxYearOf = (start) => `${start}-${String((start + 1) % 100).padStart(2, "0")}`;

function currentTaxYear() {
  return taxYearOf(currentTaxYearStart());
}

describe("the simulator's income add-ons", () => {
  let app;
  const taxYear = currentTaxYear();
  // Employment writes need a tax year that has ended.
  const endedStart = currentTaxYearStart() - 1;
  const endedYear = taxYearOf(endedStart);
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
    const base = `/individuals/employments-income/${NINO}/${endedYear}`;
    const list = await request(app).get(base);
    expect(list.body.employments).toHaveLength(1);
    const [{ employmentId }] = list.body.employments;
    expect((await request(app).get(`${base}/${employmentId}/financial-details`)).body.employment.pay.taxablePayToDate).toBe(18250);
    expect((await request(app).post(`${base}/${employmentId}/ignore`)).status).toBe(200);
    expect((await request(app).get(base)).body.employments[0].dateIgnored).toBeDefined();
    expect((await request(app).post(`${base}/${employmentId}/unignore`)).status).toBe(200);
    expect((await request(app).get(base)).body.employments[0].dateIgnored).toBeUndefined();
    expect((await request(app).delete(`${base}/${employmentId}`)).body.code).toBe("RULE_DELETE_FORBIDDEN");
    expect((await request(app).get(`${base}/${employmentId}/financial-details`)).body.source).toBe("hmrc-held");
  });

  test("adds a custom employment, gives it pay, and deletes it", async () => {
    const base = `/individuals/employments-income/${NINO}/${endedYear}`;
    const added = await request(app)
      .post(base)
      .send({ employerName: "Calder Joinery", startDate: `${endedStart}-06-01`, occupationalPension: false });
    const { employmentId } = added.body;
    expect((await request(app).get(base)).body.customEmployments).toEqual([{ employmentId, employerName: "Calder Joinery" }]);
    expect((await request(app).get(`${base}/${employmentId}/financial-details`)).status).toBe(404);
    const pay = { taxablePayToDate: 4000, totalTaxToDate: -20 };
    expect(
      (
        await request(app)
          .put(`${base}/${employmentId}/financial-details`)
          .send({ employment: { pay, offPayrollWorker: false } })
      ).status,
    ).toBe(200);
    const read = (await request(app).get(`${base}/${employmentId}/financial-details`)).body;
    expect(read.employment.pay).toEqual(pay);
    expect(read.employment.offPayrollWorker).toBe(false);
    expect(read.source).toBe("user");
    expect((await request(app).post(`${base}/${employmentId}/ignore`)).body.code).toBe("RULE_CUSTOM_EMPLOYMENT");
    expect((await request(app).delete(`${base}/${employmentId}`)).status).toBe(204);
  });

  test("keeps the foreign pensions and overseas contributions for a year and deletes them", async () => {
    const path = `/individuals/pensions-income/${NINO}/${taxYear}`;
    const body = {
      foreignPensions: [{ countryCode: "ESP", amountBeforeTax: 5000, taxableAmount: 5000 }],
      overseasPensionContributions: [{ customerReference: "PENSION-1", exemptEmployersPensionContribs: 1200 }],
    };
    expect((await request(app).put(path).send(body)).status).toBe(200);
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
    ).toBe(200);
    expect((await request(app).get(path)).body.overseasPensionContributions).toEqual([contribution]);
    const refused = await request(app)
      .put(path)
      .send({ overseasPensionContributions: [{ exemptEmployersPensionContribs: 1, sf74reference: "SF74/123456" }] });
    expect(refused.status).toBe(400);
    expect(refused.body.code).toBe("FORMAT_SF74_REF");
  });

  test.each([
    ["dividends", (year) => `/individuals/dividends-income/uk/${NINO}/${year}`, 2016],
    ["employments", (year) => `/individuals/employments-income/${NINO}/${year}`, 2018],
    ["pensions income", (year) => `/individuals/pensions-income/${NINO}/${year}`, 2018],
  ])("the %s routes refuse a year before HMRC's minimum and take any later year", async (_name, path, tooEarly) => {
    expect((await request(app).get(path(taxYearOf(tooEarly)))).body.code).toBe("RULE_TAX_YEAR_NOT_SUPPORTED");
    expect((await request(app).get(path(taxYearOf(tooEarly + 1)))).body.code).not.toBe("RULE_TAX_YEAR_NOT_SUPPORTED");
    expect((await request(app).get(path(taxYearOf(currentTaxYearStart() + 3)))).body.code).not.toBe("RULE_TAX_YEAR_NOT_SUPPORTED");
  });

  test("the savings read starts at 2019-20 and the savings save at 2017-18", async () => {
    const account = await request(app).post(`/individuals/savings-income/uk-accounts/${NINO}`).send({ accountName: "Easy Saver" });
    const at = (year) => `/individuals/savings-income/uk-accounts/${NINO}/${year}/${account.body.savingsAccountId}`;
    expect((await request(app).get(at("2018-19"))).body.code).toBe("RULE_TAX_YEAR_NOT_SUPPORTED");
    expect((await request(app).put(at("2017-18")).send({ taxedUkInterest: 1 })).status).toBe(200);
    expect((await request(app).put(at("2016-17")).send({ taxedUkInterest: 1 })).body.code).toBe("RULE_TAX_YEAR_NOT_SUPPORTED");
  });

  test("employment writes wait for the tax year to end, unless the sandbox is asked not to", async () => {
    const base = `/individuals/employments-income/${NINO}/${taxYear}`;
    const job = { employerName: "Calder Joinery", startDate: `${currentTaxYearStart()}-06-01`, occupationalPension: false };
    expect((await request(app).post(base).send(job)).body.code).toBe("RULE_TAX_YEAR_NOT_ENDED");
    const added = await request(app).post(base).set("suspend-temporal-validations", "true").send(job);
    expect(added.status).toBe(200);
    const pay = { employment: { pay: { taxablePayToDate: 1, totalTaxToDate: 0 }, offPayrollWorker: false } };
    const payPath = `${base}/${added.body.employmentId}/financial-details`;
    expect((await request(app).put(payPath).send(pay)).body.code).toBe("RULE_TAX_YEAR_NOT_ENDED");
    expect((await request(app).put(payPath).set("suspend-temporal-validations", "true").send(pay)).status).toBe(200);
    const [{ employmentId }] = (await request(app).get(base)).body.employments;
    expect((await request(app).post(`${base}/${employmentId}/ignore`)).body.code).toBe("RULE_TAX_YEAR_NOT_ENDED");
  });

  test.each([
    [{ startDate: "LATE" }, "RULE_START_DATE_AFTER_TAX_YEAR_END"],
    [{ cessationDate: "EARLY" }, "RULE_CESSATION_DATE_BEFORE_TAX_YEAR_START"],
    [{ employerRef: "123/ AB1" }, "FORMAT_EMPLOYER_REF"],
    [{ payrollId: "PAY_001" }, "FORMAT_PAYROLL_ID"],
    [{ employerName: " Calder" }, "FORMAT_EMPLOYER_NAME"],
  ])("a custom employment with %j is refused with %s", async (fields, code) => {
    const dated = {
      ...fields,
      ...(fields.startDate === "LATE" ? { startDate: `${endedStart + 1}-04-06` } : {}),
      ...(fields.cessationDate === "EARLY" ? { startDate: `${endedStart - 1}-05-01`, cessationDate: `${endedStart}-04-05` } : {}),
    };
    const response = await request(app)
      .post(`/individuals/employments-income/${NINO}/${endedYear}`)
      .send({ employerName: "Calder Joinery", startDate: `${endedStart}-06-01`, occupationalPension: false, ...dated });
    expect(response.body.code).toBe(code);
  });

  test("a custom employment takes HMRC's employer reference and payroll id characters", async () => {
    const response = await request(app)
      .post(`/individuals/employments-income/${NINO}/${endedYear}`)
      .send({
        employerName: "Calder Joinery",
        employerRef: "123/AB-12/X",
        payrollId: "PAY-001/A#",
        startDate: `${endedStart}-06-01`,
        occupationalPension: false,
      });
    expect(response.status).toBe(200);
  });

  test("financial details need offPayrollWorker from 2023-24 and refuse it before", async () => {
    const base = `/individuals/employments-income/${NINO}`;
    const add = async (year, start) =>
      (
        await request(app)
          .post(`${base}/${year}`)
          .send({ employerName: "Calder", startDate: `${start}-06-01`, occupationalPension: false })
      ).body.employmentId;
    const recent = await add(endedYear, endedStart);
    const pay = { taxablePayToDate: 1, totalTaxToDate: 0 };
    const missing = await request(app).put(`${base}/${endedYear}/${recent}/financial-details`).send({ employment: { pay } });
    expect(missing.body.code).toBe("MISSING_OFF_PAYROLL_WORKER");
    const early = await add("2022-23", 2022);
    const refused = await request(app)
      .put(`${base}/2022-23/${early}/financial-details`)
      .send({ employment: { pay, offPayrollWorker: true } });
    expect(refused.body.code).toBe("NOT_ALLOWED_OFF_PAYROLL_WORKER");
    expect((await request(app).put(`${base}/2022-23/${early}/financial-details`).send({ employment: { pay } })).status).toBe(200);
  });

  test("an employment id outside HMRC's UUID pattern is FORMAT_EMPLOYMENT_ID", async () => {
    const response = await request(app).delete(`/individuals/employments-income/${NINO}/${endedYear}/4557ecb5-fd32-08cc-01f5-e6acd1099f3c`);
    expect(response.body.code).toBe("FORMAT_EMPLOYMENT_ID");
  });

  test("a FORMAT_VALUE error names the field it is about", async () => {
    const response = await request(app).put(`/individuals/dividends-income/uk/${NINO}/${taxYear}`).send({ ukDividends: -1 });
    expect(response.body).toMatchObject({ code: "FORMAT_VALUE", paths: ["/ukDividends"] });
  });

  test.each([
    [{ customerReference: "REF/1" }, "FORMAT_CUSTOMER_REF"],
    [{ migrantMemReliefQopsRefNo: "QOPS/1" }, "FORMAT_QOPS_REF"],
    [{ dblTaxationArticle: "ART/1" }, "FORMAT_DOUBLE_TAXATION_ARTICLE"],
    [{ dblTaxationTreaty: "TREATY/1" }, "FORMAT_DOUBLE_TAXATION_TREATY"],
    [{ dblTaxationCountryCode: "France" }, "FORMAT_COUNTRY_CODE"],
    [{ dblTaxationCountryCode: "XYZ" }, "RULE_COUNTRY_CODE"],
  ])("a contribution with %j is refused with %s", async (fields, code) => {
    const response = await request(app)
      .put(`/individuals/pensions-income/${NINO}/${taxYear}`)
      .send({ overseasPensionContributions: [{ exemptEmployersPensionContribs: 1, ...fields }] });
    expect(response.body.code).toBe(code);
  });

  test("a foreign pension in a country ISO does not list is RULE_COUNTRY_CODE", async () => {
    const response = await request(app)
      .put(`/individuals/pensions-income/${NINO}/${taxYear}`)
      .send({ foreignPensions: [{ countryCode: "XYZ", taxableAmount: 1 }] });
    expect(response.body).toMatchObject({ code: "RULE_COUNTRY_CODE", paths: ["/foreignPensions/0/countryCode"] });
  });

  test("answers 404 to a read under the NOT_FOUND scenario", async () => {
    await request(app).put(`/individuals/dividends-income/uk/${NINO}/${taxYear}`).send({ ukDividends: 1 });
    const read = await request(app).get(`/individuals/dividends-income/uk/${NINO}/${taxYear}`).set("Gov-Test-Scenario", "NOT_FOUND");
    expect(read.status).toBe(404);
  });
});
