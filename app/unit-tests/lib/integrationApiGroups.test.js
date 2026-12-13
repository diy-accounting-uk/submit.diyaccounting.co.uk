// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/integrationApiGroups.test.js

import { describe, test, expect } from "vitest";
import {
  INTEGRATION_API_GROUPS,
  integrationApiGroupIds,
  integrationApiGroupLabel,
  integrationApiGroupOf,
  integrationApiGroupSql,
} from "@app/lib/integrationApiGroups.js";

// The live api values in the prod lake over 30 days, with the group each belongs to.
const SEEN = [
  ["hmrc", "GET /organisations/vat/{vrn}/obligations", null, "hmrc-vat"],
  ["hmrc", "POST /organisations/vat/{vrn}/returns", null, "hmrc-vat"],
  ["hmrc", "GET /organisations/vat/{vrn}/returns/{id}", null, "hmrc-vat"],
  ["hmrc", "GET /organisations/vat/{vrn}/liabilities", null, "hmrc-vat"],
  ["hmrc", "GET /organisations/vat/{vrn}/payments", null, "hmrc-vat"],
  ["hmrc", "GET /organisations/vat/{vrn}/penalties", null, "hmrc-vat"],
  ["hmrc", "POST /oauth/token", null, "hmrc-sign-in"],
  ["hmrc", "GET /test/fraud-prevention-headers/validate", null, "hmrc-fraud-prevention"],
  ["hmrc", "GET /test/fraud-prevention-headers/vat-mtd/validation-feedback", null, "hmrc-fraud-prevention"],
  ["hmrc", "TE HMRC-CT-CT600", null, "hmrc-corporation-tax"],
  ["companies-house", "GET /search/companies", null, "companies-house-lookups"],
  ["companies-house", "GET /company/{id}", null, "companies-house-lookups"],
  ["companies-house", "GET /company/{id}/officers", null, "companies-house-lookups"],
  ["companies-house", "GET /company/{id}/persons-with-significant-control", null, "companies-house-lookups"],
  ["companies-house", "GET /company/{id}/filing-history", null, "companies-house-lookups"],
  ["companies-house", "GET /document/{id}/content", null, "companies-house-documents"],
  ["companies-house", "XMLGW Accounts", null, "companies-house-filing"],
  ["companies-house", "XMLGW GetSubmissionStatus", null, "companies-house-filing"],
  ["companies-house", "XMLGW StatusAck", null, "companies-house-filing"],
  ["companies-house", "XMLGW CompanyDataRequest", null, "companies-house-filing"],
  ["companies-house", "XMLGW PaymentPeriodsRequest", null, "companies-house-filing"],
  ["stripe", "POST /v1/checkout/sessions", "prod-a1b2c3d-app-checkout", "stripe-checkout"],
  ["stripe", "POST /v1/billing_portal/sessions", "prod-a1b2c3d-app-portal", "stripe-checkout"],
  ["stripe", "GET /v1/subscriptions/{id}", "prod-a1b2c3d-app-stripe-webhook", "stripe-subscriptions"],
  ["stripe", "GET /v1/invoices/{id}", "prod-a1b2c3d-app-stripe-webhook", "stripe-subscriptions"],
  ["stripe", "GET /v1/customers/{id}", "prod-a1b2c3d-app-stripe-webhook", "stripe-subscriptions"],
  ["stripe", "GET /v1/subscriptions", "prod-env-stripe-reconcile", "stripe-reconcile"],
  ["stripe", "GET /v1/balance_transactions", "prod-env-stripe-reconcile", "stripe-reconcile"],
  ["stripe", "POST /v1/accounts", "prod-a1b2c3d-app-affiliate-connect", "stripe-affiliates"],
  ["stripe", "POST /v1/account_links", "prod-a1b2c3d-app-affiliate-connect", "stripe-affiliates"],
  ["stripe", "POST /v1/transfers", "prod-env-commission-cash-payout", "stripe-affiliates"],
];

describe("lib/integrationApiGroups", () => {
  test.each(SEEN)("%s %s maps to its group", (org, api, functionName, group) => {
    expect(integrationApiGroupOf({ org, api, functionName })).toBe(group);
  });

  test("an api no group lists reads other", () => {
    expect(integrationApiGroupOf({ org: "hmrc", api: "GET /individuals/business/details/{nino}/list" })).toBe("other");
    expect(integrationApiGroupOf({ org: "stripe", api: "GET /v1/products" })).toBe("other");
    expect(integrationApiGroupLabel("other")).toBe("Other");
  });

  test("a group belongs to one organisation, so the same api of another reads other", () => {
    expect(integrationApiGroupOf({ org: "companies-house", api: "POST /oauth/token" })).toBe("other");
  });

  test("every group has a unique id, a label, and an api or a function to match", () => {
    expect(new Set(INTEGRATION_API_GROUPS.map((group) => group.id)).size).toBe(INTEGRATION_API_GROUPS.length);
    for (const group of INTEGRATION_API_GROUPS) {
      expect(group.label).toBeTruthy();
      expect([...(group.apis || []), ...(group.functions || [])].length).toBeGreaterThan(0);
    }
    expect(integrationApiGroupIds("hmrc")).toEqual(["hmrc-vat", "hmrc-sign-in", "hmrc-fraud-prevention", "hmrc-corporation-tax"]);
  });

  test("the SQL expression tests the function first, then the apis, in the table's order, and ends in other", () => {
    const sql = integrationApiGroupSql("stripe");
    expect(sql.startsWith("CASE WHEN function_name LIKE '%-env-stripe-reconcile' THEN 'stripe-reconcile'")).toBe(true);
    expect(sql).toContain(
      "WHEN api LIKE '% /v1/accounts%' OR api LIKE '% /v1/account_links%' OR api LIKE '% /v1/transfers%' THEN 'stripe-affiliates'",
    );
    expect(sql.endsWith("ELSE 'other' END")).toBe(true);
    expect(integrationApiGroupSql("hmrc")).not.toContain("function_name");
  });
});
