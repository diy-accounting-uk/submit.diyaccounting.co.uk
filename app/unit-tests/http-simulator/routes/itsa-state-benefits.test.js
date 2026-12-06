// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/routes/itsa-state-benefits.test.js

import { describe, test, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { apiEndpoint as itsaStateBenefitsEndpoint } from "@app/http-simulator/routes/itsa-state-benefits.js";
import { reset as resetState } from "@app/http-simulator/state/store.js";

const NINO = "AA123456A";
const list = (taxYear = "2025-26") => `/individuals/state-benefits/${NINO}/${taxYear}`;

describe("http-simulator/routes/itsa-state-benefits", () => {
  let app;

  beforeEach(() => {
    resetState();
    app = express();
    app.use(express.json());
    itsaStateBenefitsEndpoint(app);
  });

  test("the list is never empty: one HMRC State Pension is held, as a flat entry that names its type", async () => {
    const response = await request(app).get(list());
    expect(response.status).toBe(200);
    expect(response.body.stateBenefits).toEqual([expect.objectContaining({ benefitType: "statePension" })]);
    expect(response.body.stateBenefits[0].benefitId).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.body.customerAddedStateBenefits).toBeUndefined();
  });

  test("the HMRC benefit keeps its id between reads", async () => {
    const first = await request(app).get(list());
    const second = await request(app).get(list());
    expect(second.body.stateBenefits[0].benefitId).toBe(first.body.stateBenefits[0].benefitId);
  });

  test("a created benefit is listed under customerAddedStateBenefits and deleted again", async () => {
    const created = await request(app)
      .post(list())
      .send({ benefitType: "jobSeekersAllowance", startDate: "2025-05-01", endDate: "2025-09-01" });
    expect(created.status).toBe(200);
    const { benefitId } = created.body;
    expect(benefitId).toMatch(/^[0-9a-f-]{36}$/);

    const read = await request(app).get(list());
    expect(read.body.customerAddedStateBenefits).toEqual([
      expect.objectContaining({
        benefitType: "jobSeekersAllowance",
        benefitId,
        startDate: "2025-05-01",
        endDate: "2025-09-01",
        createdBy: "customer",
      }),
    ]);

    expect((await request(app).delete(`${list()}/${benefitId}`)).status).toBe(204);
    const after = await request(app).get(list());
    expect(after.body.customerAddedStateBenefits).toBeUndefined();
    expect((await request(app).delete(`${list()}/${benefitId}`)).status).toBe(404);
  });

  test("an HMRC benefit cannot be deleted", async () => {
    const { body } = await request(app).get(list());
    const response = await request(app).delete(`${list()}/${body.stateBenefits[0].benefitId}`);
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("RULE_DELETE_FORBIDDEN");
  });

  test("amounts are saved and read back on the benefit", async () => {
    const created = await request(app).post(list()).send({ benefitType: "incapacityBenefit", startDate: "2025-05-01" });
    const { benefitId } = created.body;
    const put = await request(app).put(`${list()}/${benefitId}/amounts`).send({ amount: 300.25, taxPaid: 10 });
    expect(put.status).toBe(204);
    const read = await request(app).get(list());
    expect(read.body.customerAddedStateBenefits[0]).toMatchObject({ benefitType: "incapacityBenefit", amount: 300.25, taxPaid: 10 });
  });

  test("amounts for an unknown benefit are 404", async () => {
    const response = await request(app).put(`${list()}/11111111-1111-4111-8111-111111111111/amounts`).send({ amount: 1 });
    expect(response.status).toBe(404);
    expect(response.body.code).toBe("MATCHING_RESOURCE_NOT_FOUND");
  });

  test.each([
    ["a bad NINO", "/individuals/state-benefits/BAD/2025-26", "FORMAT_NINO"],
    ["a bad tax year", list("2025"), "FORMAT_TAX_YEAR"],
    ["a tax year before 2019-20", list("2018-19"), "RULE_TAX_YEAR_NOT_SUPPORTED"],
    ["a bad benefit id", `${list()}/not-a-uuid/amounts`, "FORMAT_BENEFIT_ID"],
  ])("%s is refused", async (_name, url, code) => {
    const response = await (url.endsWith("/amounts") ? request(app).put(url).send({ amount: 1 }) : request(app).get(url));
    expect(response.status).toBe(400);
    expect(response.body.code).toBe(code);
  });

  test("a bad create body is refused", async () => {
    const cases = [
      [{}, "RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED"],
      [{ benefitType: "statePension", startDate: "2025-05-01", extra: 1 }, "RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED"],
      [{ benefitType: "other", startDate: "2025-05-01" }, "FORMAT_BENEFIT_TYPE"],
      [{ benefitType: "statePension", startDate: "2025-13-01" }, "FORMAT_START_DATE"],
      [{ benefitType: "statePension", startDate: "2025-05-01", endDate: "bad" }, "FORMAT_END_DATE"],
      [{ benefitType: "statePension", startDate: "2025-05-01", endDate: "2025-04-01" }, "RULE_END_DATE_BEFORE_START_DATE"],
    ];
    for (const [body, code] of cases) {
      const response = await request(app).post(list()).send(body);
      expect(response.status).toBe(400);
      expect(response.body.code).toBe(code);
    }
  });

  test("a bad amounts body is refused", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect((await request(app).put(`${list()}/${id}/amounts`).send({})).body.code).toBe("RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED");
    expect((await request(app).put(`${list()}/${id}/amounts`).send({ amount: -1 })).body.code).toBe("FORMAT_VALUE");
  });

  test("a benefit can be added only for a tax year that has ended, unless the sandbox is asked not to", async () => {
    const now = new Date();
    const start = now.getTime() >= Date.UTC(now.getUTCFullYear(), 3, 6) ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
    const open = list(`${start}-${String((start + 1) % 100).padStart(2, "0")}`);
    const body = { benefitType: "jobSeekersAllowance", startDate: `${start}-05-01` };
    expect((await request(app).post(open).send(body)).body.code).toBe("RULE_TAX_YEAR_NOT_ENDED");
    expect((await request(app).post(open).set("suspend-temporal-validations", "true").send(body)).status).toBe(200);
  });

  test.each([
    [{ benefitType: "statePension", startDate: "2025-05-01" }, "RULE_BENEFIT_TYPE_EXISTS"],
    [{ benefitType: "jobSeekersAllowance", startDate: "2026-04-06" }, "RULE_START_DATE_AFTER_TAX_YEAR_END"],
    [{ benefitType: "jobSeekersAllowance", startDate: "2024-05-01", endDate: "2025-04-05" }, "RULE_END_DATE_BEFORE_TAX_YEAR_START"],
  ])("a create of %j is refused with %s", async (body, code) => {
    const response = await request(app).post(list()).send(body);
    expect(response.status).toBe(400);
    expect(response.body.code).toBe(code);
  });

  test("a benefit's tax paid may be negative, a repayment", async () => {
    const created = await request(app).post(list()).send({ benefitType: "incapacityBenefit", startDate: "2025-05-01" });
    const put = await request(app).put(`${list()}/${created.body.benefitId}/amounts`).send({ amount: 300, taxPaid: -12.5 });
    expect(put.status).toBe(204);
  });
});
