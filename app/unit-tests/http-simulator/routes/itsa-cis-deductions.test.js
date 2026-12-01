// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/routes/itsa-cis-deductions.test.js

import { describe, test, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { apiEndpoint } from "@app/http-simulator/routes/itsa-cis-deductions.js";
import { reset } from "@app/http-simulator/state/store.js";

const NINO = "AA123456A";

function currentTaxYear() {
  const now = new Date();
  const start = now.getTime() >= Date.UTC(now.getUTCFullYear(), 3, 6) ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return { start, label: `${start}-${String((start + 1) % 100).padStart(2, "0")}` };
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
  const year = currentTaxYear();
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

  test("adds the contractor's reported lines under the DYNAMIC scenario", async () => {
    const read = await request(app)
      .get(`/individuals/deductions/cis/${NINO}/current-position/${year.label}/all`)
      .set("Gov-Test-Scenario", "DYNAMIC");
    expect(read.status).toBe(200);
    expect(read.body.cisDeductions[0].periodData[0].source).toBe("contractor");
  });

  test.each([
    [(start) => ({ fromDate: `${start}-04-05` }), "RULE_FROM_DATE"],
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

  test("refuses a tax year older than the four before the current one", async () => {
    const old = `${year.start - 5}-${String((year.start - 4) % 100).padStart(2, "0")}`;
    const response = await request(app).get(`/individuals/deductions/cis/${NINO}/current-position/${old}/all`);
    expect(response.body.code).toBe("RULE_TAX_YEAR_NOT_SUPPORTED");
  });
});
