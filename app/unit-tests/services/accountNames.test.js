// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/accountNames.test.js

import { afterEach, describe, expect, test } from "vitest";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { accountName, accountNameAndId, accountNameFromSentence, sentenceWithNameAndId } from "@app/services/accountNames.js";

const REPAIRS = "uk-property-repairs-and-maintenance";
const newBook = () => buildNewBook({ product: "bst", businessName: "Marlow Lettings", yearEnd: "2026-04-05", property: ["uk", "foreign"] });
const inWelsh = () => (globalThis.siteLanguage = { chrome: () => "cy" });

describe("what a text calls an account", () => {
  afterEach(() => delete globalThis.siteLanguage);

  test("the book's name, else diya-gl's name for the chart, else the id", () => {
    const book = newBook();
    book.accounts.sales["sales-product-a"].accountMainDescription = "Cake sales";
    delete book.accounts.purchases[REPAIRS].accountMainDescription;
    book.accounts.purchases["my-account"] = {};
    expect(accountName(book, "sales-product-a")).toBe("Cake sales");
    expect(accountName(book, REPAIRS)).toBe("Repairs and maintenance, UK property");
    expect(accountName(book, "my-account")).toBe("my-account");
  });

  test("a Welsh page has the Welsh name, and an account that the person renamed keeps their name", () => {
    const book = newBook();
    book.accounts.purchases["motor-expenses"].accountMainDescription = "The van";
    inWelsh();
    expect(accountName(book, "sales-product-a")).toBe("Gwerthiannau");
    expect(accountName(book, "motor-expenses")).toBe("The van");
  });

  test("two accounts with one name have their ids beside it, in Welsh too", () => {
    const book = newBook();
    book.accounts.purchases["direct-costs"].accountMainDescription = "Sales";
    expect(accountName(book, "sales-product-a")).toBe("Sales (sales-product-a)");
    inWelsh();
    expect(accountName(book, "sales-product-a")).toBe("Gwerthiannau (sales-product-a)");
  });

  test("the name in a sentence of diya-gl is in the page's language", () => {
    const book = newBook();
    expect(accountNameFromSentence(book, "Sales")).toBe("Sales");
    inWelsh();
    expect(accountNameFromSentence(book, "Sales")).toBe("Gwerthiannau");
    expect(accountNameFromSentence(book, "Another name")).toBe("Another name");
  });

  test("an assistant has the id beside the name, once", () => {
    const book = newBook();
    expect(accountNameAndId(book, "sales-product-a")).toBe("Sales (sales-product-a)");
    expect(accountNameAndId(book, "my-account")).toBe("my-account");
    book.accounts.purchases["direct-costs"].accountMainDescription = "Sales";
    expect(accountNameAndId(book, "sales-product-a")).toBe("Sales (sales-product-a)");
    expect(sentenceWithNameAndId(newBook(), "£5.00 on account Sales is in no figure, because the account names no HMRC field: S-1")).toBe(
      "£5.00 on account Sales (sales-product-a) is in no figure, because the account names no HMRC field: S-1",
    );
  });
});
