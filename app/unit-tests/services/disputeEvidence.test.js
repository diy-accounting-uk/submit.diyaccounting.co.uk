// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/disputeEvidence.test.js

import { describe, test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { companyNumberOf, feeDisputeEvidence, TERMS_FEES_URL } from "@app/services/disputeEvidence.js";

const DISPUTE = JSON.parse(readFileSync(join(process.cwd(), "app/unit-tests/fixtures/stripe/dispute-fee-payment.json"), "utf8"));
const STRIPE_API = JSON.parse(readFileSync(join(process.cwd(), "reference/stripe-api-spec3.json"), "utf8"));

const ACCEPTED_CONFIRMATION_STATEMENT = {
  activityId: "file-confirmation-statement",
  subjectKey: "00000007#2026-06-01",
  amount: 6135,
  currency: "gbp",
  status: "used",
  acceptedAt: "2026-06-03T10:15:00.000Z",
  submissionNumber: "000123",
};

describe("the evidence a filing fee dispute is contested with", () => {
  test("the recorded dispute is a Stripe dispute object, with every field the API defines", () => {
    expect(Object.keys(DISPUTE).sort()).toEqual(Object.keys(STRIPE_API.components.schemas.dispute.properties).sort());
  });

  test("names the filing, the company, the submission number and the acceptance, with the customer's email", () => {
    const evidence = feeDisputeEvidence({
      dispute: DISPUTE,
      charge: ACCEPTED_CONFIRMATION_STATEMENT,
      customerEmail: "owner@example.co.uk",
    });

    expect(evidence.product_description).toContain("a confirmation statement (CS01)");
    expect(evidence.product_description).toContain("company 00000007");
    expect(evidence.product_description).toContain("paid £61.35");
    expect(evidence.customer_email_address).toBe("owner@example.co.uk");
    expect(evidence.service_date).toBe("2026-06-03");
    expect(evidence.uncategorized_text.split("\n")).toEqual(
      expect.arrayContaining([
        "Company number: 00000007",
        "Companies House submission number: 000123",
        "Accepted by Companies House: 2026-06-03T10:15:00.000Z",
      ]),
    );
    expect(evidence.refund_policy_disclosure).toContain("We do not refund a subscription or a filing fee");
    expect(evidence.refund_policy_disclosure).toContain(TERMS_FEES_URL);
  });

  test("uses only Stripe's dispute evidence fields, each within Stripe's length for a text field", () => {
    const evidence = feeDisputeEvidence({
      dispute: DISPUTE,
      charge: ACCEPTED_CONFIRMATION_STATEMENT,
      customerEmail: "owner@example.co.uk",
    });
    const fields = STRIPE_API.components.schemas.dispute_evidence.properties;
    for (const [name, value] of Object.entries(evidence)) {
      expect(fields, name).toHaveProperty(name);
      expect(value.length, name).toBeLessThanOrEqual(20000);
    }
  });

  test("leaves out the email when the charge has none, and names a change of name and its company", () => {
    const evidence = feeDisputeEvidence({
      dispute: DISPUTE,
      charge: { ...ACCEPTED_CONFIRMATION_STATEMENT, activityId: "change-company-name", subjectKey: "00000001:same-day:BRAMWELL LIMITED" },
    });
    expect(evidence).not.toHaveProperty("customer_email_address");
    expect(evidence.product_description).toContain("a change of company name (NM01)");
    expect(companyNumberOf("00000001:same-day:BRAMWELL LIMITED")).toBe("00000001");
  });

  test("a confirmation statement's dispute quotes the terms' £61.35 filing fee clause", () => {
    const evidence = feeDisputeEvidence({ dispute: DISPUTE, charge: ACCEPTED_CONFIRMATION_STATEMENT });

    expect(evidence.refund_policy_disclosure).toContain(
      "Filing a confirmation statement through Submit's Companies House presenter costs £61.35",
    );
  });

  test("a change of name's dispute quotes the terms' change of name fee clause, and no confirmation statement price", () => {
    const evidence = feeDisputeEvidence({
      dispute: DISPUTE,
      charge: { ...ACCEPTED_CONFIRMATION_STATEMENT, activityId: "change-company-name", subjectKey: "00000001:same-day:BRAMWELL LIMITED" },
    });

    expect(evidence.refund_policy_disclosure).not.toContain("£61.35");
    expect(evidence.refund_policy_disclosure).toContain(
      "Changing a company's name through Submit's Companies House presenter costs £24.69 for the standard service or £104.12",
    );
    expect(evidence.refund_policy_disclosure).toContain("We do not refund a subscription or a filing fee");
    expect(evidence.refund_policy_disclosure).toContain(TERMS_FEES_URL);
  });

  test.each([
    ["file-confirmation-statement", "00000007#2026-06-01"],
    ["change-company-name", "00000001:same-day:BRAMWELL LIMITED"],
  ])("the %s fee clause quoted is the terms page's own text", (activityId, subjectKey) => {
    const terms = readFileSync(join(process.cwd(), "web/public/terms.html"), "utf8").replace(/\s+/g, " ");
    const evidence = feeDisputeEvidence({ dispute: DISPUTE, charge: { ...ACCEPTED_CONFIRMATION_STATEMENT, activityId, subjectKey } });
    const clause = evidence.refund_policy_disclosure.split(" We do not refund")[0];

    expect(terms).toContain(clause);
  });

  test("refuses a fee whose filing has no acceptance to contest with", () => {
    expect(() => feeDisputeEvidence({ dispute: DISPUTE, charge: { ...ACCEPTED_CONFIRMATION_STATEMENT, acceptedAt: undefined } })).toThrow(
      /no acceptance/,
    );
  });
});
