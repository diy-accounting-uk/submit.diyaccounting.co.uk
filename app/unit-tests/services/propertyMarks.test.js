// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/propertyMarks.test.js

import { afterEach, describe, expect, test } from "vitest";
import { deriveForeignPropertyPeriod, deriveUkPropertyPeriod } from "@diy-accounting-uk/diya-gl";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { propertyMarkRefusal } from "@app/services/propertyMarks.js";

const QUARTER = { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" };
const UK_MARK = "diya-gl:ukPropertyField";

const bookWith = (marks) => {
  const book = buildNewBook({ product: "se", businessName: "Marlow Lettings", yearEnd: "2026-04-05", property: ["uk", "foreign"] });
  for (const [table, code, mark, field] of marks) book.accounts[table][code][mark] = field;
  return book;
};
function refusalOf(derive, book, location, params = QUARTER) {
  try {
    derive(book, [], params);
  } catch (error) {
    return propertyMarkRefusal(error, book, location);
  }
  throw new Error("the derivation did not refuse the book");
}

describe("a property mark on a trade account", () => {
  afterEach(() => delete globalThis.siteText);

  test("names each account and where the rents and the costs go", () => {
    const book = bookWith([
      ["sales", "sales-product-a", UK_MARK, "income.periodAmount"],
      ["purchases", "stock-and-materials", UK_MARK, "expenses.other"],
    ]);
    expect(refusalOf(deriveUkPropertyPeriod, book, "uk")).toMatch(
      /^Accounts Sales Product A, Purchases after stock adjustment of this DIYA-GL book .* on the UK property accounts, in a DIYA-GL book that has them\.$/,
    );
  });

  test("names the foreign accounts for a foreign mark", () => {
    const book = bookWith([["sales", "sales-product-a", "diya-gl:foreignPropertyField", "income.rentIncome.rentAmount"]]);
    expect(refusalOf(deriveForeignPropertyPeriod, book, "foreign")).toMatch(
      /^Account Sales Product A of .* on the foreign property accounts, in a DIYA-GL book that has them\.$/,
    );
  });

  test("names an account by the person's own name for it", () => {
    const book = bookWith([["sales", "sales-product-a", UK_MARK, "income.periodAmount"]]);
    book.accounts.sales["sales-product-a"].accountMainDescription = "Cake sales";
    expect(refusalOf(deriveUkPropertyPeriod, book, "uk")).toMatch(/^Account Cake sales of this DIYA-GL book/);
  });

  test("says nothing of a refusal for another reason", () => {
    const book = bookWith([["sales", "sales-product-a", UK_MARK, "income.periodAmount"]]);
    expect(refusalOf(deriveUkPropertyPeriod, book, "uk", { periodStartDate: "2025-07-05", periodEndDate: "2025-04-06" })).toBeNull();
    const company = buildNewBook({ product: "ltd", businessName: "Marlow Lettings Ltd", yearEnd: "2026-03-31" });
    expect(refusalOf(deriveUkPropertyPeriod, company, "uk")).toBeNull();
  });

  test("takes its words from the page's language", () => {
    globalThis.siteText = (id, _english, values) => `${id}:${values?.account ?? ""}`;
    const book = bookWith([["sales", "sales-product-a", UK_MARK, "income.periodAmount"]]);
    expect(refusalOf(deriveUkPropertyPeriod, book, "uk")).toBe("itsa.property-mark-one:Sales Product A itsa.property-mark-post-uk:");
  });
});
