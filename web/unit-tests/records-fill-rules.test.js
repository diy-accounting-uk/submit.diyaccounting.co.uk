// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited
// @vitest-environment happy-dom

// web/unit-tests/records-fill-rules.test.js

import { describe, expect, test } from "vitest";
import "../public/lib/records-fill-rules.js";

const { whoseBook, whoseBookText, changedParts, emptyBookText, heldByHmrcAlone } = window.recordsFillRules;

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
});
