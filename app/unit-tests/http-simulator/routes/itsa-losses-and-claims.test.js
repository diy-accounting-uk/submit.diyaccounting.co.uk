// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/routes/itsa-losses-and-claims.test.js

import { describe, test, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { apiEndpoint as itsaLossesAndClaimsEndpoint } from "@app/http-simulator/routes/itsa-losses-and-claims.js";
import { reset as resetState, periodSummaryKey, storePeriodSummary } from "@app/http-simulator/state/store.js";

const NINO = "AA123456A";
const BUSINESS_ID = "XBIS00000000001";

function buildApp() {
  const app = express();
  app.use(express.json());
  itsaLossesAndClaimsEndpoint(app);
  return app;
}

function path(taxYear) {
  return `/individuals/losses/${NINO}/businesses/${BUSINESS_ID}/loss-claims/${taxYear}`;
}

describe("http-simulator/routes/itsa-losses-and-claims", () => {
  let app;

  beforeEach(() => {
    resetState();
    app = buildApp();
  });

  describe("GET", () => {
    test("answers 200 with losses and claims for a tax year Individual Losses v7.0 supports", async () => {
      const response = await request(app).get(path("2026-27"));

      expect(response.status).toBe(200);
      expect(response.body.claims).toBeDefined();
    });

    test("rejects a tax year below Individual Losses v7.0's minimum supported tax year, as HMRC does", async () => {
      const response = await request(app).get(path("2024-25"));

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        code: "RULE_TAX_YEAR_NOT_SUPPORTED",
        message: "The tax year specified does not lie within the supported range",
      });
    });
  });

  describe("PUT", () => {
    test("rejects a tax year below the minimum supported tax year before the body is considered", async () => {
      const response = await request(app)
        .put(path("2023-24"))
        .send({ claims: { carryForward: { currentYearLosses: 200 } } });

      expect(response.status).toBe(400);
      expect(response.body.code).toBe("RULE_TAX_YEAR_NOT_SUPPORTED");
    });

    test("accepts a supported tax year with a non-empty body", async () => {
      const response = await request(app)
        .put(path("2026-27"))
        .send({ claims: { carryForward: { currentYearLosses: 200 } } });

      expect(response.status).toBe(204);
    });
  });

  describe("DELETE", () => {
    test("rejects a tax year below the minimum supported tax year", async () => {
      const response = await request(app).delete(path("2025-26"));

      expect(response.status).toBe(400);
      expect(response.body.code).toBe("RULE_TAX_YEAR_NOT_SUPPORTED");
    });

    test("accepts a supported tax year", async () => {
      const response = await request(app).delete(path("2026-27"));

      expect(response.status).toBe(204);
    });
  });

  describe("Gov-Test-Scenario: STATEFUL", () => {
    const claims = { losses: { broughtForwardLosses: 500 }, claims: { carryBack: { previousYearGeneralIncome: 100 } } };

    test("a read returns what the last create or amend saved", async () => {
      await request(app).put(path("2026-27")).set("Gov-Test-Scenario", "STATEFUL").send(claims);

      const response = await request(app).get(path("2026-27")).set("Gov-Test-Scenario", "STATEFUL");

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject(claims);
      expect(response.body.submittedOn).toBeDefined();
    });

    test("a read before any save answers 404", async () => {
      const response = await request(app).get(path("2026-27")).set("Gov-Test-Scenario", "STATEFUL");

      expect(response.status).toBe(404);
      expect(response.body.code).toBe("MATCHING_RESOURCE_NOT_FOUND");
    });

    test("a delete forgets the save, and a second delete answers 404", async () => {
      await request(app).put(path("2026-27")).set("Gov-Test-Scenario", "STATEFUL").send(claims);

      const deleted = await request(app).delete(path("2026-27")).set("Gov-Test-Scenario", "STATEFUL");
      const again = await request(app).delete(path("2026-27")).set("Gov-Test-Scenario", "STATEFUL");
      const read = await request(app).get(path("2026-27")).set("Gov-Test-Scenario", "STATEFUL");

      expect(deleted.status).toBe(204);
      expect(again.status).toBe(404);
      expect(read.status).toBe(404);
    });
  });

  test("a read with no scenario, by a NINO that has filed the year's figures, answers 404 until a claim is saved", async () => {
    storePeriodSummary(periodSummaryKey(NINO, BUSINESS_ID, "2026-27"), { periodIncome: { turnover: 1000 } });

    expect((await request(app).get(path("2026-27"))).status).toBe(404);
    const otherNino = await request(app).get(`/individuals/losses/AB123456C/businesses/${BUSINESS_ID}/loss-claims/2026-27`);
    expect(otherNino.status).toBe(200);
  });
});
