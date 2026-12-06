// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/data/dynamoDbVatPaymentJourneyRepository.test.js
// A payment journey is stored with its tax regime and reference, and read back only for the regime
// asked for; a record stored without a regime is a VAT journey.

import { describe, test, expect, vi, beforeEach } from "vitest";
import { dotenvConfigIfNotBlank } from "@app/lib/env.js";

dotenvConfigIfNotBlank({ path: ".env.test" });

const mockExecute = vi.fn();
vi.mock("@app/lib/dynamoDbClient.js", () => ({
  executeDynamoDbCommand: (...args) => mockExecute(...args),
  getResourceName: (name) => `resolved-${name}`,
}));
vi.mock("@app/services/subHasher.js", () => ({
  hashSub: (sub) => `hash-${sub}`,
  getSaltVersion: () => "v1",
  subHashCandidates: (sub) => [{ hashedSub: `hash-${sub}` }],
}));

const { putVatPaymentJourney, getVatPaymentJourney } = await import("@app/data/dynamoDbVatPaymentJourneyRepository.js");

const commandModule = {
  PutCommand: class PutCommand {
    constructor(input) {
      this.input = input;
    }
  },
  GetCommand: class GetCommand {
    constructor(input) {
      this.input = input;
    }
  },
};

const JOURNEY_ID = "4b2c4d6e-1f3a-4c5b-9d7e-8f9a0b1c2d3e";

describe("dynamoDbVatPaymentJourneyRepository", () => {
  beforeEach(() => {
    mockExecute.mockReset();
  });

  test("stores the journey's tax regime and reference", async () => {
    mockExecute.mockImplementationOnce(async (build) => build(commandModule));

    const item = await putVatPaymentJourney(
      "customer-1",
      {
        clientJourneyId: JOURNEY_ID,
        taxRegime: "SelfAssessment",
        reference: "1234567890",
        amountInPence: 250000,
        hmrcAccount: "synthetic",
      },
      new Date("2026-12-01T10:00:00Z"),
    );

    const [[build]] = mockExecute.mock.calls;
    const { input } = build(commandModule);
    expect(input.TableName).toBe("resolved-VAT_PAYMENT_JOURNEYS_DYNAMODB_TABLE_NAME");
    expect(input.Item).toMatchObject({ hashedSub: "hash-customer-1", taxRegime: "SelfAssessment", reference: "1234567890" });
    expect(item.lastStatus).toBe("InProgress");
  });

  test.each([
    [{ taxRegime: "SelfAssessment" }, "SelfAssessment", true],
    [{ taxRegime: "SelfAssessment" }, "Vat", false],
    [{ taxRegime: "Vat" }, "Vat", true],
    [{}, "Vat", true],
    [{}, "SelfAssessment", false],
  ])("a record %j read for %s is found: %s", async (fields, taxRegime, found) => {
    const stored = { hashedSub: "hash-customer-1", clientJourneyId: JOURNEY_ID, ...fields };
    mockExecute.mockResolvedValueOnce({ Item: stored });

    const journey = await getVatPaymentJourney("customer-1", JOURNEY_ID, taxRegime);

    expect(journey).toEqual(found ? stored : null);
  });
});
