// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import { compareReceiptRows, receiptDetail, receiptKindTitle, receiptPeriodText } from "../public/lib/receipt-kind.js";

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
    ["itsa-pension-reliefs", "Income Tax pension contributions"],
    ["itsa-gift-aid", "Income Tax Gift Aid"],
    ["itsa-state-benefits", "Income Tax state benefits"],
    ["itsa-child-benefit-charge", "Income Tax High Income Child Benefit Charge"],
    ["itsa-update", "Income Tax update"],
    ["itsa-cis-deductions", "Income Tax CIS deductions"],
    ["itsa-dividends", "Income Tax dividends"],
    ["itsa-savings", "Income Tax savings interest"],
    ["itsa-employments", "Income Tax employments"],
    ["itsa-pensions-income", "Income Tax foreign pensions"],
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
  test("gives the company name and number", () => {
    expect(receiptDetail({ companyName: "HARBOUR LANE JOINERY LIMITED", companyNumber: "00000001" })).toBe(
      "HARBOUR LANE JOINERY LIMITED (00000001)",
    );
  });

  test("gives the number alone when that is all the list holds, and nothing without either", () => {
    expect(receiptDetail({ companyNumber: "00000001" })).toBe("00000001");
    expect(receiptDetail({ receiptKind: "vat-return" })).toBe("");
  });
});

describe("receiptPeriodText", () => {
  const dateText = (iso) => `[${iso}]`;
  const periods = [
    [
      "a VAT return's quarter",
      { receiptKind: "vat-return", periodStart: "2025-10-01", periodEnd: "2025-12-31" },
      "[2025-10-01] to [2025-12-31]",
    ],
    [
      "a Company Tax Return's accounting period",
      { receiptKind: "company-tax-return", periodStart: "2024-04-01", periodEnd: "2025-03-31" },
      "[2024-04-01] to [2025-03-31]",
    ],
    ["accounts' period end", { receiptKind: "micro-entity-accounts", periodEnd: "2025-03-31" }, "[2025-03-31]"],
    ["a confirmation statement's made-up date", { receiptKind: "confirmation-statement", periodEnd: "2025-09-21" }, "[2025-09-21]"],
    [
      "an Income Tax quarterly update's period",
      { receiptKind: "itsa-period-uk-property", periodStart: "2024-04-06", periodEnd: "2024-07-05" },
      "[2024-04-06] to [2024-07-05]",
    ],
    ["a period of one day", { receiptKind: "vat-return", periodStart: "2025-12-31", periodEnd: "2025-12-31" }, "[2025-12-31]"],
    ["a kind that holds no period", { receiptKind: "change-of-name" }, ""],
  ];
  for (const [name, receipt, text] of periods) {
    test(`writes ${name} as "${text}"`, () => {
      expect(receiptPeriodText(receipt, dateText)).toBe(text);
    });
  }
});

describe("compareReceiptRows", () => {
  test("orders by the period's end, most recent first, then by kind, then by when submitted, most recent first, with no period last", () => {
    const rows = [
      { id: "no-period-new", timestamp: "2026-03-01T00:00:00Z", kindTitle: "Change of company name" },
      { id: "older-period", periodEnd: "2024-03-31", kindTitle: "Accounts", timestamp: "2026-02-01T00:00:00Z" },
      { id: "vat-later", periodEnd: "2025-03-31", kindTitle: "VAT return", timestamp: "2025-05-01T00:00:00Z" },
      { id: "ct", periodEnd: "2025-03-31", kindTitle: "Company Tax Return", timestamp: "2025-12-01T00:00:00Z" },
      { id: "vat-earlier", periodEnd: "2025-03-31", kindTitle: "VAT return", timestamp: "2025-04-15T00:00:00Z" },
      { id: "no-period-old", timestamp: "2025-01-01T00:00:00Z", kindTitle: "Change of company name" },
      { id: "newest-period", periodEnd: "2025-12-31", kindTitle: "VAT return", timestamp: "2026-01-20T00:00:00Z" },
    ];
    expect([...rows].sort(compareReceiptRows).map((row) => row.id)).toEqual([
      "newest-period",
      "ct",
      "vat-later",
      "vat-earlier",
      "older-period",
      "no-period-new",
      "no-period-old",
    ]);
  });
});
