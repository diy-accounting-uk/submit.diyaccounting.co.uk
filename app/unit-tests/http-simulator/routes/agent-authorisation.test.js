// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/routes/agent-authorisation.test.js

import { describe, test, expect } from "vitest";
import express from "express";
import request from "supertest";
import { apiEndpoint, PRE_AUTHORISED_CLIENT_IDS } from "@app/http-simulator/routes/agent-authorisation.js";

function buildApp() {
  const app = express();
  app.use(express.json());
  apiEndpoint(app);
  return app;
}

function relationshipCheck(app, clientId) {
  return request(app)
    .post("/agents/XARN0000067/relationships")
    .send({ service: ["MTD-VAT"], clientIdType: "vrn", clientId, knownFact: "2015-01-01" });
}

describe("the simulator's agent relationships check", () => {
  test("holds two distinct pre-authorised VRNs", () => {
    const vrns = [...PRE_AUTHORISED_CLIENT_IDS].filter((id) => /^\d{9}$/.test(id));
    expect(new Set(vrns).size).toBeGreaterThanOrEqual(2);
  });

  test.each([...PRE_AUTHORISED_CLIENT_IDS])("answers an authorised relationship for %s", async (clientId) => {
    const response = await relationshipCheck(buildApp(), clientId);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ clientId, authorisedRelationship: true });
  });

  test("answers no relationship for a VRN outside the set", async () => {
    const response = await relationshipCheck(buildApp(), "123456789");
    expect(response.status).toBe(404);
    expect(response.body.code).toBe("RELATIONSHIP_NOT_FOUND");
  });
});
