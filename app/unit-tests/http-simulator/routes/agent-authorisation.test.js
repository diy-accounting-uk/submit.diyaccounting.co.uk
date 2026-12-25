// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/routes/agent-authorisation.test.js

import { describe, test, expect } from "vitest";
import express from "express";
import request from "supertest";
import { apiEndpoint, PRACTICE_CLIENT_IDS, PRE_AUTHORISED_CLIENT_IDS } from "@app/http-simulator/routes/agent-authorisation.js";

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

// HMRC weights the first seven digits 8 to 2 and adds the last two: the sum is a multiple of 97 under the first rule,
// and is one with 55 more under the second, which newer numbers follow.
function checkDigitRulesMet(vrn) {
  const digits = [...vrn].map(Number);
  const weighted = digits.slice(0, 7).reduce((sum, digit, index) => sum + digit * (8 - index), 0) + Number(vrn.slice(7));
  return { modulus97: weighted % 97 === 0, modulus97Less55: (weighted + 55) % 97 === 0 };
}

describe("the clients of the simulator's practice", () => {
  test("the check digit rules accept a number made to meet each one", () => {
    expect(checkDigitRulesMet("123456782")).toEqual({ modulus97: true, modulus97Less55: false });
    expect(checkDigitRulesMet("123456727")).toEqual({ modulus97: false, modulus97Less55: true });
  });

  test("are three, with a number each", () => {
    expect(new Set(Object.values(PRACTICE_CLIENT_IDS)).size).toBe(3);
  });

  test.each(Object.entries(PRACTICE_CLIENT_IDS))("%s has a number that meets neither check digit rule", (client, vrn) => {
    expect(vrn).toMatch(/^\d{9}$/);
    expect(checkDigitRulesMet(vrn)).toEqual({ modulus97: false, modulus97Less55: false });
  });

  test("the third has given no authority yet, and its invitation is pending until it is withdrawn", async () => {
    const app = buildApp();
    const clientId = PRACTICE_CLIENT_IDS.fernhillGardenDesign;
    expect((await relationshipCheck(app, clientId)).status).toBe(404);

    const invited = await request(app)
      .post("/agents/XARN0000067/invitations")
      .send({ service: ["MTD-VAT"], clientType: "business", clientIdType: "vrn", clientId, knownFact: "2024-07-01" });
    expect(invited.status).toBe(204);
    const invitation = invited.headers.location;
    expect((await request(app).get(invitation)).body).toMatchObject({ service: ["MTD-VAT"], status: "Pending" });

    expect((await request(app).delete(invitation)).status).toBe(204);
    expect((await request(app).get(invitation)).body.status).toBe("Cancelled");
  });
});
