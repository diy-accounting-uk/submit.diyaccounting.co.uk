// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/routes/itsa-obligations-listed-business.test.js
// The obligations read names the business the business list last answered for the NINO.

import { describe, test, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { apiEndpoint as obligationsEndpoint } from "@app/http-simulator/routes/itsa-obligations.js";
import { apiEndpoint as businessDetailsEndpoint } from "@app/http-simulator/routes/itsa-business-details.js";
import { reset as resetState } from "@app/http-simulator/state/store.js";

const NINO = "AA123456A";
const OBLIGATIONS = `/obligations/details/${NINO}/income-and-expenditure`;

function buildApp() {
  const app = express();
  app.use(express.json());
  obligationsEndpoint(app);
  businessDetailsEndpoint(app);
  return app;
}

function quarters(obligations) {
  return obligations.map((business) => business.obligationDetails);
}

describe("http-simulator obligations and the business list", () => {
  let app;

  beforeEach(() => {
    resetState();
    app = buildApp();
  });

  test("before the business list has answered, the obligations name the fixed business", async () => {
    const read = await request(app).get(OBLIGATIONS);

    expect(read.status).toBe(200);
    expect(read.body.obligations.map((business) => business.businessId)).toEqual(["XAIS12345678910"]);
  });

  test("after the business list has answered, the obligations name its self-employment business and keep their quarters", async () => {
    const before = await request(app).get(OBLIGATIONS);
    const list = await request(app).get(`/individuals/business/details/${NINO}/list`);
    const selfEmployment = list.body.listOfBusinesses.find((business) => business.typeOfBusiness === "self-employment");

    const after = await request(app).get(OBLIGATIONS);

    expect(after.body.obligations.map((business) => business.businessId)).toEqual([selfEmployment.businessId]);
    expect(quarters(after.body.obligations)).toEqual(quarters(before.body.obligations));
  });

  test("the business list of another NINO leaves these obligations on the fixed business", async () => {
    await request(app).get(`/individuals/business/details/AB123456C/list`);

    const read = await request(app).get(OBLIGATIONS);

    expect(read.body.obligations.map((business) => business.businessId)).toEqual(["XAIS12345678910"]);
  });

  test("a business list with no self-employment business leaves the self-employment obligations on the fixed business", async () => {
    await request(app).get(`/individuals/business/details/${NINO}/list`).set("Gov-Test-Scenario", "PROPERTY");

    const read = await request(app).get(OBLIGATIONS);

    expect(read.body.obligations).toHaveLength(1);
    expect(read.body.obligations[0]).toMatchObject({ typeOfBusiness: "self-employment", businessId: "XAIS12345678910" });
  });

  test("a Gov-Test-Scenario answer is the same after the business list has answered", async () => {
    const before = await request(app).get(OBLIGATIONS).set("Gov-Test-Scenario", "OPEN");
    await request(app).get(`/individuals/business/details/${NINO}/list`);

    const after = await request(app).get(OBLIGATIONS).set("Gov-Test-Scenario", "OPEN");

    expect(after.body).toEqual(before.body);
  });

  test("a status filter keeps the listed business on the quarters it keeps", async () => {
    const list = await request(app).get(`/individuals/business/details/${NINO}/list`);
    const selfEmployment = list.body.listOfBusinesses.find((business) => business.typeOfBusiness === "self-employment");

    const open = await request(app).get(`${OBLIGATIONS}?status=open`);

    expect(open.body.obligations).toHaveLength(1);
    expect(open.body.obligations[0].businessId).toBe(selfEmployment.businessId);
    expect(open.body.obligations[0].obligationDetails.every((detail) => detail.status === "open")).toBe(true);
  });
});
