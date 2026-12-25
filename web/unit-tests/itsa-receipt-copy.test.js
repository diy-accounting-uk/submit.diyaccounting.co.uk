// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/itsa-receipt-copy.test.js

import { describe, expect, it } from "vitest";
import { incomeTaxReceiptHtml, keptNoFigures } from "../public/lib/itsa-receipt-copy.js";

const FILED_AT = "2025-07-20T10:00:00.000Z";
const textOf = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const common = { businessId: "XFIS12345678910", taxYear: "2025-26", correlationId: "c75b2a3e-5d1f-4b8e-9e0c-2f3a9d7b1e42" };

describe("the copy of an Income Tax receipt", () => {
  it("names the period, the figures of each entry and HMRC's acceptance of a quarterly update", () => {
    const receipt = {
      ...common,
      receiptKind: "itsa-period-foreign-property",
      model: "cumulative",
      fromDate: "2025-04-06",
      toDate: "2025-07-05",
      foreignProperty: [{ countryCode: "FRA", income: { rentIncome: { rentAmount: 6450 } }, expenses: { repairsAndMaintenance: 412.5 } }],
    };
    const text = textOf(incomeTaxReceiptHtml(receipt, FILED_AT, []));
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
    const text = textOf(incomeTaxReceiptHtml(receipt, FILED_AT, []));
    expect(text).toContain("53.50");
    expect(text).toContain("520.00");
    expect(text.indexOf("Furnished holiday lettings in the EEA")).toBeLessThan(text.indexOf("Property 8e8b8450"));
  });

  it("names the income, the expenses, the disallowable part and the answer about refunds of a self-employment update", () => {
    const receipt = {
      ...common,
      receiptKind: "itsa-period-self-employment",
      periodDates: { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" },
      periodIncome: { turnover: 9200, other: 300 },
      periodExpenses: { costOfGoods: 1200.5 },
      periodDisallowableExpenses: { costOfGoodsDisallowable: 80 },
    };
    const text = textOf(incomeTaxReceiptHtml(receipt, FILED_AT, [], "You checked 2 entries."));
    expect(text).toContain("6 April 2025 to 5 July 2025");
    expect(text).toMatch(/Turnover\s+9,200\.00/);
    expect(text).toMatch(/Disallowable expenses.*Cost of goods\s+80\.00/);
    expect(text).toContain("You checked 2 entries.");
    expect(text).not.toContain("HMRC holds");
  });

  it("names both property businesses of a UK property period, and one with no name of its own", () => {
    const uk = { ...common, receiptKind: "itsa-period-uk-property", fromDate: "2024-04-06", toDate: "2024-07-05", submissionId: "sub-1" };
    const property = { income: { periodAmount: 3600 }, expenses: { consolidatedExpenses: 400 } };
    const both = textOf(
      incomeTaxReceiptHtml({ ...uk, ukNonFhlProperty: property, ukFhlProperty: { income: { periodAmount: 750 } } }, FILED_AT, []),
    );
    expect(both).toContain("UK property: income");
    expect(both).toContain("Furnished holiday letting: income");
    expect(both).toContain("3,600.00");
    expect(both).toContain("750.00");
    expect(both).toContain("You sent no expenses for this period.");
    expect(both).toContain("sub-1");
    expect(textOf(incomeTaxReceiptHtml({ ...uk, ukNonFhlProperty: property }, FILED_AT, []))).not.toContain("UK property: income");
  });

  it("says where the figures are for each quarterly receipt that kept none", () => {
    for (const [business, page] of [
      ["self-employment", "selfEmploymentPeriodView"],
      ["uk-property", "ukPropertyPeriodView"],
      ["foreign-property", "foreignPropertyPeriodView"],
    ]) {
      const { text, link } = keptNoFigures({ receiptKind: `itsa-period-${business}`, model: "cumulative" });
      expect(text).toBe("HMRC accepted this update. This receipt kept no figures.");
      expect(link.href).toBe(`../itsa/${page}.html`);
    }
    expect(keptNoFigures({ receiptKind: "itsa-period-uk-property", ukProperty: {} })).toBeNull();
    expect(keptNoFigures({ receiptKind: "itsa-final-declaration" })).toBeNull();
  });

  it("answers null for a quarterly receipt that holds no figures, and for another kind", () => {
    expect(incomeTaxReceiptHtml({ receiptKind: "itsa-period-foreign-property", model: "cumulative" }, FILED_AT, [])).toBeNull();
    expect(incomeTaxReceiptHtml({ receiptKind: "itsa-annual-uk-property", ukProperty: {} }, FILED_AT, [])).toBeNull();
    expect(incomeTaxReceiptHtml(null, FILED_AT, [])).toBeNull();
  });
});
