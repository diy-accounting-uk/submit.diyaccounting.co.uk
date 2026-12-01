// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/routes/itsa-charges.test.js

import { describe, test, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { apiEndpoint as itsaChargesEndpoint } from "@app/http-simulator/routes/itsa-charges.js";
import { reset as resetState } from "@app/http-simulator/state/store.js";

const NINO = "AA123456A";
const path = (taxYear) => `/individuals/charges/high-income-child-benefit/${NINO}/${taxYear}`;
const body = { amountOfChildBenefitReceived: 2500.5, numberOfChildren: 2, dateCeased: "2026-01-31" };

describe("http-simulator/routes/itsa-charges", () => {
  let app;

  beforeEach(() => {
    resetState();
    app = express();
    app.use(express.json());
    itsaChargesEndpoint(app);
  });

  test("a GET of nothing is 404 MATCHING_RESOURCE_NOT_FOUND", async () => {
    const response = await request(app).get(path("2025-26"));
    expect(response.status).toBe(404);
    expect(response.body.code).toBe("MATCHING_RESOURCE_NOT_FOUND");
  });

  test("a PUT is read back with submittedOn and a DELETE removes it", async () => {
    expect((await request(app).put(path("2025-26")).send(body)).status).toBe(204);
    const read = await request(app).get(path("2025-26"));
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject(body);
    expect(read.body.submittedOn).toBeTruthy();
    expect((await request(app).delete(path("2025-26"))).status).toBe(204);
    expect((await request(app).get(path("2025-26"))).status).toBe(404);
    expect((await request(app).delete(path("2025-26"))).status).toBe(404);
  });

  test.each([
    ["a bad NINO", `/individuals/charges/high-income-child-benefit/BAD/2025-26`, "FORMAT_NINO"],
    ["a bad tax year", path("25-26"), "FORMAT_TAX_YEAR"],
    ["a tax year before 2025-26", path("2024-25"), "RULE_TAX_YEAR_NOT_SUPPORTED"],
  ])("%s is refused", async (_name, url, code) => {
    const response = await request(app).get(url);
    expect(response.status).toBe(400);
    expect(response.body.code).toBe(code);
  });

  test("an empty or schema-breaking body is RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED", async () => {
    for (const bad of [{}, { amountOfChildBenefitReceived: 10 }, { ...body, extra: 1 }, { ...body, numberOfChildren: "2" }]) {
      const response = await request(app).put(path("2025-26")).send(bad);
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED");
    }
  });

  test("an out-of-range amount or number of children is FORMAT_VALUE", async () => {
    for (const bad of [
      { ...body, amountOfChildBenefitReceived: -1 },
      { ...body, numberOfChildren: 0 },
      { ...body, numberOfChildren: 1.5 },
    ]) {
      const response = await request(app).put(path("2025-26")).send(bad);
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("FORMAT_VALUE");
    }
  });

  test("an invalid dateCeased is FORMAT_DATE_CEASED", async () => {
    const response = await request(app)
      .put(path("2025-26"))
      .send({ ...body, dateCeased: "2026-02-30" });
    expect(response.body.code).toBe("FORMAT_DATE_CEASED");
  });

  test("a date Child Benefit ceased outside the tax year is RULE_DATE_CEASED", async () => {
    const response = await request(app)
      .put(path("2025-26"))
      .send({ ...body, dateCeased: "2026-04-06" });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe("RULE_DATE_CEASED");
  });
});
