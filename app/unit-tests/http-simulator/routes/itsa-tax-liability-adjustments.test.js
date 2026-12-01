// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/routes/itsa-tax-liability-adjustments.test.js

import { describe, test, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { apiEndpoint as taxLiabilityAdjustmentsEndpoint } from "@app/http-simulator/routes/itsa-tax-liability-adjustments.js";
import { reset as resetState } from "@app/http-simulator/state/store.js";

const PATH = "/individuals/tax-liability/adjustments/AA123456A/2026-27";

function buildApp() {
  const app = express();
  app.use(express.json());
  taxLiabilityAdjustmentsEndpoint(app);
  return app;
}

describe("http-simulator/routes/itsa-tax-liability-adjustments under Gov-Test-Scenario: STATEFUL", () => {
  let app;

  beforeEach(() => {
    resetState();
    app = buildApp();
  });

  test("a read returns the adjustment the last create or amend saved", async () => {
    const body = { carryBackLossesDecrease: { incomeTax: 20 } };
    await request(app).put(PATH).set("Gov-Test-Scenario", "STATEFUL").send(body);

    const response = await request(app).get(PATH).set("Gov-Test-Scenario", "STATEFUL");

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject(body);
  });

  test("a read before any save answers 404", async () => {
    const response = await request(app).get(PATH).set("Gov-Test-Scenario", "STATEFUL");

    expect(response.status).toBe(404);
  });

  test("a read with no scenario keeps the default adjustments", async () => {
    await request(app)
      .put(PATH)
      .set("Gov-Test-Scenario", "STATEFUL")
      .send({ carryBackLossesDecrease: { incomeTax: 20 } });

    const response = await request(app).get(PATH);

    expect(response.status).toBe(200);
    expect(response.body.carryBackLossesDecrease).toEqual({ incomeTax: 100 });
  });
});
