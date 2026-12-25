// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/itsa-receipt-copy.test.js

import { describe, expect, it } from "vitest";
import { foreignPropertyReceiptHtml } from "../public/lib/itsa-receipt-copy.js";

const FILED_AT = "2025-07-20T10:00:00.000Z";
const textOf = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const common = { businessId: "XFIS12345678910", taxYear: "2025-26", correlationId: "c75b2a3e-5d1f-4b8e-9e0c-2f3a9d7b1e42" };

describe("the copy of a foreign property receipt", () => {
  it("names the period, the figures of each entry and HMRC's acceptance of a quarterly update", () => {
    const receipt = {
      ...common,
      receiptKind: "itsa-period-foreign-property",
      model: "cumulative",
      fromDate: "2025-04-06",
      toDate: "2025-07-05",
      foreignProperty: [{ countryCode: "FRA", income: { rentIncome: { rentAmount: 6450 } }, expenses: { repairsAndMaintenance: 412.5 } }],
    };
    const text = textOf(foreignPropertyReceiptHtml(receipt, FILED_AT, []));
    expect(text).toContain("6 April 2025 to 5 July 2025");
    expect(text).toContain("Accepted by HMRC");
    expect(text).toContain("6,450.00");
    expect(text).toContain("412.50");
    expect(text).toContain(common.correlationId);
    expect(text).not.toContain("Held by HMRC");
  });

  it("names the claims of an annual submission, the holiday lettings first", () => {
    const receipt = {
      ...common,
      receiptKind: "itsa-annual-foreign-property",
      foreignFhlEea: { adjustments: { balancingCharge: 53.5 } },
      foreignProperty: [{ propertyId: "8e8b8450", allowances: { otherCapitalAllowance: 520 } }],
    };
    const text = textOf(foreignPropertyReceiptHtml(receipt, FILED_AT, []));
    expect(text).toContain("53.50");
    expect(text).toContain("520.00");
    expect(text.indexOf("Furnished holiday lettings in the EEA")).toBeLessThan(text.indexOf("Property 8e8b8450"));
  });

  it("answers null for a quarterly receipt that holds no figures, and for another kind", () => {
    expect(foreignPropertyReceiptHtml({ receiptKind: "itsa-period-foreign-property", model: "cumulative" }, FILED_AT, [])).toBeNull();
    expect(foreignPropertyReceiptHtml({ receiptKind: "itsa-period-uk-property", foreignProperty: [] }, FILED_AT, [])).toBeNull();
    expect(foreignPropertyReceiptHtml(null, FILED_AT, [])).toBeNull();
  });
});
