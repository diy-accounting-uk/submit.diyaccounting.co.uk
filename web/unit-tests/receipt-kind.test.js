// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import { receiptDetail, receiptKindTitle } from "../public/lib/receipt-kind.js";

describe("receiptKindTitle", () => {
  const titles = [
    ["vat-return", "VAT return"],
    ["company-tax-return", "Company Tax Return"],
    ["micro-entity-accounts", "Micro-entity accounts"],
    ["small-company-accounts", "Small company accounts"],
    ["accounts", "Accounts"],
    ["confirmation-statement", "Confirmation statement"],
    ["psc-verification-statement", "PSC verification statement"],
    ["psc-cessation", "PSC cessation"],
    ["psc-change-details", "PSC change of details"],
    ["accounting-reference-date", "Change of accounting reference date"],
    ["officer-resignation", "Director or secretary removed"],
    ["sail-address", "SAIL address"],
    ["record-location", "Location of company records"],
    ["change-of-name", "Change of company name"],
    ["psc-statement-notification", "PSC statement"],
    ["psc-statement-withdrawal", "PSC statement withdrawal"],
    ["psc-notification", "New PSC notified"],
    ["officer-appointment", "Director or secretary appointed"],
    ["officer-change", "Director's or secretary's details changed"],
    ["allotment-of-shares", "Return of allotment of shares"],
    ["companies-house-filing", "Companies House filing"],
    ["itsa-period-self-employment", "Income Tax quarterly update: self-employment"],
    ["itsa-period-uk-property", "Income Tax quarterly update: UK property"],
    ["itsa-period-foreign-property", "Income Tax quarterly update: foreign property"],
    ["itsa-annual-self-employment", "Income Tax annual update: self-employment"],
    ["itsa-annual-uk-property", "Income Tax annual update: UK property"],
    ["itsa-annual-foreign-property", "Income Tax annual update: foreign property"],
    ["itsa-final-declaration", "Income Tax final declaration"],
    ["itsa-losses-and-claims", "Income Tax losses and claims"],
    ["itsa-tax-liability-adjustments", "Income Tax liability adjustments"],
    ["itsa-update", "Income Tax update"],
  ];

  for (const [receiptKind, title] of titles) {
    test(`names a ${receiptKind} receipt "${title}"`, () => {
      expect(receiptKindTitle({ receiptKind })).toBe(title);
    });
  }

  test("names a receipt whose kind the list does not give a receipt", () => {
    expect(receiptKindTitle({ receiptKind: null })).toBe("Receipt");
  });

  test("keeps the amended titles for revised accounts and an amended Company Tax Return", () => {
    expect(receiptKindTitle({ kind: "companies-house-accounts", receiptKind: "micro-entity-accounts", amended: true })).toBe(
      "Revised accounts",
    );
    expect(receiptKindTitle({ kind: "company-tax-return", receiptKind: "company-tax-return", amended: true })).toBe(
      "Amended Company Tax Return",
    );
  });

  test("keeps the joint filing titles for accounts filed with the Company Tax Return", () => {
    const where = { inJointFiling: true };
    expect(receiptKindTitle({ kind: "companies-house-accounts", receiptKind: "small-company-accounts" }, where)).toBe("Accounts");
    expect(receiptKindTitle({ kind: "company-tax-return", receiptKind: "company-tax-return" }, where)).toBe("Company Tax Return");
  });

  test("names which return of a long period a receipt is", () => {
    expect(receiptKindTitle({ kind: "company-tax-return", receiptKind: "company-tax-return" }, { longPeriodLabel: "2 of 2" })).toBe(
      "Company Tax Return 2 of 2",
    );
  });
});

describe("receiptDetail", () => {
  const dateText = (iso) => `[${iso}]`;

  test("gives the company name and number and the period", () => {
    expect(
      receiptDetail(
        { companyName: "HARBOUR LANE JOINERY LIMITED", companyNumber: "00000001", periodStart: "2025-04-01", periodEnd: "2026-03-31" },
        dateText,
      ),
    ).toBe("HARBOUR LANE JOINERY LIMITED (00000001), [2025-04-01] to [2026-03-31]");
  });

  test("gives the number alone, or the period end alone, when that is all the list holds", () => {
    expect(receiptDetail({ companyNumber: "00000001", periodEnd: "2026-03-31" }, dateText)).toBe("00000001, period ending [2026-03-31]");
  });

  test("gives nothing for a receipt the list holds no company or period for", () => {
    expect(receiptDetail({ receiptKind: "vat-return" }, dateText)).toBe("");
  });
});
