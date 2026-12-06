// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/routes/itsa-cis-deductions.test.js

import { describe, test, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { apiEndpoint } from "@app/http-simulator/routes/itsa-cis-deductions.js";
import { reset } from "@app/http-simulator/state/store.js";

const NINO = "AA123456A";

function taxYear(start) {
  return { start, label: `${start}-${String((start + 1) % 100).padStart(2, "0")}` };
}

function currentTaxYear() {
  const now = new Date();
  return taxYear(now.getTime() >= Date.UTC(now.getUTCFullYear(), 3, 6) ? now.getUTCFullYear() : now.getUTCFullYear() - 1);
}

function createBody({ start }, overrides = {}) {
  return {
    fromDate: `${start}-04-06`,
    toDate: `${start + 1}-04-05`,
    contractorName: "Hartley Groundworks",
    employerRef: "123/AB56797",
    periodData: [{ deductionFromDate: `${start}-04-06`, deductionToDate: `${start}-05-05`, deductionAmount: 355, grossAmountPaid: 1775 }],
    ...overrides,
  };
}

describe("the simulator's CIS deductions", () => {
  let app;
  const current = currentTaxYear();
  // HMRC takes a create only for a tax year that has ended.
  const year = taxYear(current.start - 1);
  beforeEach(() => {
    reset();
    app = express();
    app.use(express.json());
    apiEndpoint(app);
  });

  test("keeps a create, reads it back as the person's own lines with totals, amends it and deletes it", async () => {
    const created = await request(app).post(`/individuals/deductions/cis/${NINO}/amendments`).send(createBody(year));
    expect(created.status).toBe(200);
    const { submissionId } = created.body;

    const read = await request(app).get(`/individuals/deductions/cis/${NINO}/current-position/${year.label}/all`);
    expect(read.status).toBe(200);
    expect(read.body.totalDeductionAmount).toBe(355);
    expect(read.body.cisDeductions[0].periodData[0]).toMatchObject({ submissionId, source: "customer", grossAmountPaid: 1775 });

    const amended = await request(app)
      .put(`/individuals/deductions/cis/${NINO}/amendments/${submissionId}`)
      .send({
        periodData: [
          { deductionFromDate: `${year.start}-04-06`, deductionToDate: `${year.start}-05-05`, deductionAmount: 400 },
          { deductionFromDate: `${year.start}-05-06`, deductionToDate: `${year.start}-06-05`, deductionAmount: 120 },
        ],
      });
    expect(amended.status).toBe(204);
    const reread = await request(app).get(`/individuals/deductions/cis/${NINO}/current-position/${year.label}/customer`);
    expect(reread.body.totalDeductionAmount).toBe(520);

    expect((await request(app).delete(`/individuals/deductions/cis/${NINO}/amendments/${submissionId}/${year.label}`)).status).toBe(204);
    expect((await request(app).get(`/individuals/deductions/cis/${NINO}/current-position/${year.label}/all`)).status).toBe(404);
  });

  test("answers DYNAMIC with HMRC's example in the requested tax year, for the requested source", async () => {
    const read = await request(app)
      .get(`/individuals/deductions/cis/${NINO}/current-position/${year.label}/all`)
      .set("Gov-Test-Scenario", "DYNAMIC");
    expect(read.status).toBe(200);
    expect(read.body.cisDeductions[0]).toMatchObject({ fromDate: `${year.start}-04-06`, toDate: `${year.start + 1}-04-05` });
    expect(read.body.cisDeductions[0].periodData.map((period) => period.source)).toEqual(["customer", "contractor"]);

    const contractorOnly = await request(app)
      .get(`/individuals/deductions/cis/${NINO}/current-position/${year.label}/contractor`)
      .set("Gov-Test-Scenario", "DYNAMIC");
    expect(contractorOnly.body.cisDeductions[0].periodData.map((period) => period.source)).toEqual(["contractor"]);
  });

  test("adds a contractor's reported lines beside the person's own under Submit's contractor-lines scenario", async () => {
    await request(app).post(`/individuals/deductions/cis/${NINO}/amendments`).send(createBody(year));
    const read = await request(app)
      .get(`/individuals/deductions/cis/${NINO}/current-position/${year.label}/all`)
      .set("Gov-Test-Scenario", "SUBMIT_CIS_CONTRACTOR_LINES");
    expect(read.body.cisDeductions.map((entry) => entry.periodData[0].source)).toEqual(["contractor", "customer"]);
  });

  test("refuses a create for a tax year that has not ended, unless the temporal check is suspended", async () => {
    const inYear = await request(app).post(`/individuals/deductions/cis/${NINO}/amendments`).send(createBody(current));
    expect(inYear.status).toBe(400);
    expect(inYear.body.code).toBe("RULE_TAX_YEAR_NOT_ENDED");

    const suspended = await request(app)
      .post(`/individuals/deductions/cis/${NINO}/amendments`)
      .set("suspend-temporal-validations", "true")
      .send(createBody(current));
    expect(suspended.status).toBe(200);
  });

  test("takes a create for any ended tax year from 2019-20, and refuses an earlier one", async () => {
    const older = taxYear(current.start - 6);
    expect((await request(app).post(`/individuals/deductions/cis/${NINO}/amendments`).send(createBody(older))).status).toBe(200);
    expect(
      (
        await request(app)
          .post(`/individuals/deductions/cis/${NINO}/amendments`)
          .send(createBody(taxYear(2019)))
      ).status,
    ).toBe(200);
    const tooOld = await request(app)
      .post(`/individuals/deductions/cis/${NINO}/amendments`)
      .send(createBody(taxYear(2018)));
    expect(tooOld.body.code).toBe("RULE_TAX_YEAR_NOT_SUPPORTED");
  });

  test.each([
    ["DUPLICATE_SUBMISSION", "post", 400, "RULE_DUPLICATE_SUBMISSION"],
    ["OUTSIDE_AMENDMENT_WINDOW", "post", 400, "RULE_OUTSIDE_AMENDMENT_WINDOW"],
    ["UNALIGNED_DEDUCTIONS_PERIOD", "put", 400, "RULE_UNALIGNED_DEDUCTIONS_PERIOD"],
    ["NOT_FOUND", "put", 404, "MATCHING_RESOURCE_NOT_FOUND"],
    ["OUTSIDE_AMENDMENT_WINDOW", "put", 400, "RULE_OUTSIDE_AMENDMENT_WINDOW"],
    ["TAX_YEAR_NOT_SUPPORTED", "delete", 400, "RULE_TAX_YEAR_NOT_SUPPORTED"],
    ["NOT_FOUND", "delete", 404, "MATCHING_RESOURCE_NOT_FOUND"],
    ["OUTSIDE_AMENDMENT_WINDOW", "delete", 400, "RULE_OUTSIDE_AMENDMENT_WINDOW"],
  ])("answers the %s scenario on a %s as the sandbox does", async (scenario, method, status, code) => {
    const { submissionId } = (await request(app).post(`/individuals/deductions/cis/${NINO}/amendments`).send(createBody(year))).body;
    const path = {
      post: `/individuals/deductions/cis/${NINO}/amendments`,
      put: `/individuals/deductions/cis/${NINO}/amendments/${submissionId}`,
      delete: `/individuals/deductions/cis/${NINO}/amendments/${submissionId}/${year.label}`,
    }[method];
    const body = method === "post" ? createBody(year, { employerRef: "456/ZX1" }) : { periodData: createBody(year).periodData };
    const response = await request(app)
      [method](path)
      .set("Gov-Test-Scenario", scenario)
      .send(method === "delete" ? undefined : body);
    expect(response.status).toBe(status);
    expect(response.body.code).toBe(code);
  });

  test.each([
    [(start) => ({ fromDate: `${start}-04-05` }), "RULE_DATE_RANGE_INVALID"],
    [(start) => ({ toDate: `${start + 1}-03-31` }), "RULE_DATE_RANGE_INVALID"],
    [() => ({ employerRef: "12/AB" }), "FORMAT_EMPLOYER_REFERENCE"],
    [() => ({ contractorName: "" }), "FORMAT_CONTRACTOR_NAME"],
  ])("refuses a create whose field is wrong (%#)", async (overrides, code) => {
    const response = await request(app)
      .post(`/individuals/deductions/cis/${NINO}/amendments`)
      .send(createBody(year, overrides(year.start)));
    expect(response.status).toBe(400);
    expect(response.body.code).toBe(code);
  });

  test("refuses a month that does not run from the 6th to the 5th, and a second create for the same contractor", async () => {
    const misaligned = createBody(year, {
      periodData: [{ deductionFromDate: `${year.start}-04-01`, deductionToDate: `${year.start}-04-30`, deductionAmount: 10 }],
    });
    expect((await request(app).post(`/individuals/deductions/cis/${NINO}/amendments`).send(misaligned)).body.code).toBe(
      "RULE_DEDUCTIONS_DATE_RANGE_INVALID",
    );

    await request(app).post(`/individuals/deductions/cis/${NINO}/amendments`).send(createBody(year));
    const second = await request(app).post(`/individuals/deductions/cis/${NINO}/amendments`).send(createBody(year));
    expect(second.body.code).toBe("RULE_DUPLICATE_SUBMISSION");
  });

  test("refuses a read for a tax year older than the four before the current one", async () => {
    const old = taxYear(current.start - 5).label;
    const response = await request(app).get(`/individuals/deductions/cis/${NINO}/current-position/${old}/all`);
    expect(response.body.code).toBe("RULE_TAX_YEAR_NOT_SUPPORTED");
  });
});
