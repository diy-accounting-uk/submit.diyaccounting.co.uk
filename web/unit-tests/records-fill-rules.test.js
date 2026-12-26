// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
// @vitest-environment happy-dom

// web/unit-tests/records-fill-rules.test.js

import { describe, expect, test } from "vitest";
import "../public/lib/long-date.js";
import "../public/lib/records-fill-rules.js";

const { whoseBook, whoseBookText, changedParts, emptyBookText, heldByHmrcAlone, inFormWords } = window.recordsFillRules;

describe("the rules of a fill from records", () => {
  test("names the business and the properties of a book", () => {
    const book = { "entityInformation": { organizationIdentifier: "Hollis Lettings" }, "diya-gl:properties": [{ name: "2 Mill Lane" }] };
    expect(whoseBookText(whoseBook(book))).toBe("The book is for Hollis Lettings, with 2 Mill Lane.");
    expect(whoseBookText(whoseBook({ entityInformation: { organizationIdentifier: "Alder" } }))).toBe("The book is for Alder.");
    expect(whoseBookText(whoseBook({}))).toBe("");
  });

  test("a part of the form that differs is a change, and one that the fill did not know is not", () => {
    const filledFor = { businessId: "A", taxYear: "2025-26", periodStart: undefined, nino: "" };
    expect(changedParts(filledFor, { businessId: "A", taxYear: "2025-26", periodStart: "2025-04-06", nino: "QQ" })).toEqual([]);
    expect(changedParts(filledFor, { businessId: "B", taxYear: "" })).toEqual(["businessId", "taxYear"]);
  });

  test("an empty book says whether it lacks the accounts or the lines", () => {
    const fill = { fileName: "a.zip", start: "6 April 2025", end: "5 July 2025" };
    expect(emptyBookText({ ...fill, hasAccounts: false })).toContain("a.zip has no account for these figures");
    expect(emptyBookText({ ...fill, hasAccounts: true })).toContain("no line for these figures from 6 April 2025 to 5 July 2025");
  });

  test("a figure that HMRC holds and the fill lacks is named, and a nil at HMRC is not", () => {
    const hmrc = { rent: 1000, repairs: 60, other: 0, travel: 9 };
    expect(heldByHmrcAlone(hmrc, { rent: 5, repairs: 0, travel: null })).toEqual([
      { field: "repairs", amount: 60 },
      { field: "travel", amount: 9 },
    ]);
  });

  const LABELS = {
    "income.periodAmount": "Rental income",
    "income.rentIncome.rentAmount": "Rental income",
    "expenses.consolidatedExpenses": "Total expenses",
    "expenses.repairsAndMaintenance": "Repairs and maintenance",
  };
  const words = {
    lines: [
      { entryNumber: "S-1", documentReference: "R-9", postingDate: "2026-05-01" },
      { entryNumber: "S-12", postingDate: "2026-05-13" },
      { entryNumber: "80", documentReference: "80", postingDate: "2026-05-14" },
    ],
    labelOf: (field) => LABELS[field],
    places: { "FRA": "France", "8e8b8450-dc1b-4360": "Rue Verdi, Nice" },
  };

  test("a field's path becomes its label, and an entry gets its reference and its day", () => {
    expect(inFormWords("income.periodAmount comes to -£80.00 (S-1, S-12, 80). HMRC takes no amount under nil there", words)).toBe(
      "Rental income comes to -£80.00 (S-1 for R-9 of 1 May 2026, S-12 of 13 May 2026, 80 of 14 May 2026). HMRC takes no amount under nil there",
    );
    expect(inFormWords("property entries are in the wrong journal: S-12. Rents go in the sales journal", words)).toBe(
      "These entries are in the wrong journal: S-12 of 13 May 2026. Rents go in the sales journal and costs in the purchases journal. " +
        "Record money given back as a credit note in the journal of the rent or the cost it takes from",
    );
  });

  test("the country or the property of a figure follows its label", () => {
    expect(inFormWords("FRA income.rentIncome.rentAmount comes to -£5.00 (S-12)", words)).toBe(
      "Rental income, France comes to -£5.00 (S-12 of 13 May 2026)",
    );
    expect(inFormWords("8e8b8450-dc1b-4360 income.rentIncome.rentAmount comes to nil", words)).toBe(
      "Rental income, Rue Verdi, Nice comes to nil",
    );
  });

  test("a word before a path stays, a path with no label stays, and a sentence with neither is unchanged", () => {
    expect(inFormWords("one total (expenses.consolidatedExpenses) and single (expenses.repairsAndMaintenance)", words)).toBe(
      "one total (Total expenses) and single (Repairs and maintenance)",
    );
    const repairs = "£60.00 on account Property repairs and maintenance is in no figure, because the account names no HMRC field: S-9";
    expect(inFormWords(repairs, { ...words, accountNamed: (name) => `<${name}>` })).toBe(
      "£60.00 on account <Property repairs and maintenance> is in no figure, because the account names no HMRC field: S-9",
    );
    expect(inFormWords("holds income.periodAmount and income.unknown", words)).toBe("holds Rental income and income.unknown");
    expect(inFormWords("£60.00 of expenses on 2 Mill Lane waits", words)).toBe("£60.00 of expenses on 2 Mill Lane waits");
  });
});
