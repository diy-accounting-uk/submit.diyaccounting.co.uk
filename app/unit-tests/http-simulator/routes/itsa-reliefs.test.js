// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/routes/itsa-reliefs.test.js

import { describe, test, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { apiEndpoint as itsaReliefsEndpoint } from "@app/http-simulator/routes/itsa-reliefs.js";
import { reset as resetState } from "@app/http-simulator/state/store.js";

const NINO = "AA123456A";
const pensions = (taxYear) => `/individuals/reliefs/pensions/${NINO}/${taxYear}`;
const giving = (taxYear) => `/individuals/reliefs/charitable-giving/${NINO}/${taxYear}`;

describe("http-simulator/routes/itsa-reliefs", () => {
  let app;

  beforeEach(() => {
    resetState();
    app = express();
    app.use(express.json());
    itsaReliefsEndpoint(app);
  });

  describe("pension reliefs", () => {
    const body = { pensionReliefs: { regularPensionContributions: 1000.5, oneOffPensionContributionsPaid: 200 } };

    test("a GET before any write is 404 MATCHING_RESOURCE_NOT_FOUND", async () => {
      const response = await request(app).get(pensions("2025-26"));
      expect(response.status).toBe(404);
      expect(response.body.code).toBe("MATCHING_RESOURCE_NOT_FOUND");
    });

    test("a PUT is read back with submittedOn, and a DELETE removes it", async () => {
      expect((await request(app).put(pensions("2025-26")).send(body)).status).toBe(204);
      const read = await request(app).get(pensions("2025-26"));
      expect(read.status).toBe(200);
      expect(read.body.pensionReliefs).toEqual(body.pensionReliefs);
      expect(read.body.submittedOn).toBeTruthy();
      expect((await request(app).delete(pensions("2025-26"))).status).toBe(204);
      expect((await request(app).get(pensions("2025-26"))).status).toBe(404);
    });

    test("a DELETE of nothing is 404", async () => {
      expect((await request(app).delete(pensions("2025-26"))).status).toBe(404);
    });

    test("a second PUT replaces the first", async () => {
      await request(app).put(pensions("2025-26")).send(body);
      await request(app)
        .put(pensions("2025-26"))
        .send({ pensionReliefs: { retirementAnnuityPayments: 5 } });
      const read = await request(app).get(pensions("2025-26"));
      expect(read.body.pensionReliefs).toEqual({ retirementAnnuityPayments: 5 });
    });

    test.each([
      ["a bad NINO", `/individuals/reliefs/pensions/BADNINO/2025-26`, "FORMAT_NINO"],
      ["a bad tax year", pensions("2025"), "FORMAT_TAX_YEAR"],
      ["a tax year before 2021-22", pensions("2020-21"), "RULE_TAX_YEAR_NOT_SUPPORTED"],
      ["a tax year range of two years", pensions("2025-27"), "RULE_TAX_YEAR_RANGE_INVALID"],
    ])("%s is refused", async (_name, path, code) => {
      const response = await request(app).get(path);
      expect(response.status).toBe(400);
      expect(response.body.code).toBe(code);
    });

    test("an empty body, an empty section and an unknown field are RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED", async () => {
      for (const bad of [
        {},
        { pensionReliefs: {} },
        { pensionReliefs: { other: 1 } },
        { pensionReliefs: { regularPensionContributions: "1" } },
      ]) {
        const response = await request(app).put(pensions("2025-26")).send(bad);
        expect(response.status).toBe(400);
        expect(response.body.code).toBe("RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED");
      }
    });

    test("an out-of-range or fractional-pence amount is FORMAT_VALUE", async () => {
      for (const amount of [-1, 100000000000, 1.234]) {
        const response = await request(app)
          .put(pensions("2025-26"))
          .send({ pensionReliefs: { regularPensionContributions: amount } });
        expect(response.status).toBe(400);
        expect(response.body.code).toBe("FORMAT_VALUE");
      }
    });
  });

  describe("charitable giving", () => {
    const body = {
      giftAidPayments: { totalAmount: 100, oneOffAmount: 20, amountTreatedAsPreviousTaxYear: 5, amountTreatedAsSpecifiedTaxYear: 10 },
      gifts: { landAndBuildings: 300, sharesOrSecurities: 50 },
    };

    test("a PUT is read back and a DELETE removes it", async () => {
      expect((await request(app).get(giving("2025-26"))).status).toBe(404);
      expect((await request(app).put(giving("2025-26")).send(body)).status).toBe(204);
      const read = await request(app).get(giving("2025-26"));
      expect(read.body).toMatchObject(body);
      expect(read.body.submittedOn).toBeTruthy();
      expect((await request(app).delete(giving("2025-26"))).status).toBe(204);
      expect((await request(app).get(giving("2025-26"))).status).toBe(404);
    });

    test("non-UK charities are accepted up to 2024-25 and refused from 2025-26", async () => {
      const withCharities = { giftAidPayments: { totalAmount: 100, nonUkCharities: { charityNames: ["Aid"], totalAmount: 40 } } };
      expect((await request(app).put(giving("2024-25")).send(withCharities)).status).toBe(204);
      const refused = await request(app).put(giving("2025-26")).send(withCharities);
      expect(refused.status).toBe(400);
      expect(refused.body.code).toBe("RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED");
    });

    test("an empty body and an unknown section are refused, an out-of-range amount is FORMAT_VALUE", async () => {
      expect((await request(app).put(giving("2025-26")).send({})).body.code).toBe("RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED");
      expect((await request(app).put(giving("2025-26")).send({ other: {} })).body.code).toBe("RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED");
      const bad = await request(app)
        .put(giving("2025-26"))
        .send({ gifts: { landAndBuildings: -5 } });
      expect(bad.body.code).toBe("FORMAT_VALUE");
    });

    test("path checks match the pensions route", async () => {
      expect((await request(app).get(giving("2020-21"))).body.code).toBe("RULE_TAX_YEAR_NOT_SUPPORTED");
      expect((await request(app).get(`/individuals/reliefs/charitable-giving/X/2025-26`)).body.code).toBe("FORMAT_NINO");
    });
  });

  test.each([
    [{ giftAidPayments: { nonUkCharities: { totalAmount: 40 } } }, "RULE_GIFT_AID_NON_UK_AMOUNT_WITHOUT_NAMES"],
    [{ gifts: { nonUkCharities: { totalAmount: 40, charityNames: [] } } }, "RULE_GIFTS_NON_UK_AMOUNT_WITHOUT_NAMES"],
    [{ gifts: { nonUkCharities: { totalAmount: 40, charityNames: ["Médecins Sans Frontières"] } } }, "FORMAT_STRING"],
  ])("a 2024-25 Gift Aid body of %j is refused with %s", async (body, code) => {
    const response = await request(app).put(giving("2024-25")).send(body);
    expect(response.status).toBe(400);
    expect(response.body.code).toBe(code);
  });
});
