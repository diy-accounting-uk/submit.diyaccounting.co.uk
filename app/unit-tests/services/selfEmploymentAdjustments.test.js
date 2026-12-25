// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/selfEmploymentAdjustments.test.js

import { describe, expect, test } from "vitest";
import { deriveItsaQuarterlyUpdate } from "@diy-accounting-uk/diya-gl";
import { addJournalEntry } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-edits.js";
import {
  BST_PURCHASE_CODE_MAP,
  SE_PURCHASE_CODE_MAP,
  TAXI_PURCHASE_CODE_MAP,
} from "@diy-accounting-uk/diya-gl/dist/app/lib/scenario-extractor.js";
import { selfEmploymentAdjustmentsFromBook, summaryFieldOf } from "@app/services/selfEmploymentAdjustments.js";

const PRODUCTS = { se: "SelfEmployed", bst: "BasicSoleTrader", taxi: "TaxiDriver" };

const bookOf = (product, accounts, extra = {}) => ({
  documentInfo: {
    entriesType: "journal",
    language: "en",
    creationDate: "2026-04-05",
    periodCoveredStart: "2025-04-06",
    periodCoveredEnd: "2026-04-05",
    defaultCurrency: "GBP",
  },
  entityInformation: {
    "organizationIdentifier": "Priya Shah Photography",
    "diya-gl:product": PRODUCTS[product],
    "diya-gl:vatRegistered": false,
  },
  accounts: {
    sales: Object.fromEntries(accounts.filter((id) => id.startsWith("4")).map((id) => [id, { accountMainDescription: id }])),
    purchases: Object.fromEntries(accounts.filter((id) => !id.startsWith("4")).map((id) => [id, { accountMainDescription: id }])),
  },
  ...extra,
});

const invoice = (journal, account) => ({
  entryNumber: "TXN-1",
  sourceJournalID: journal,
  postingDate: "2025-05-10",
  accountMainID: account,
  amount: 100,
  documentType: "invoice",
  documentReference: "REF-1",
  detailComment: "A party",
  lineItemComment: "A line",
  taxCode: "OS",
  taxRate: 0,
  paymentMethod: "bank-transfer",
});

const journal = (reference, date, legs) =>
  legs.map(([account, debitCreditCode, amount], index) => ({
    entryNumber: `${reference}-${index}`,
    sourceJournalID: "journal",
    postingDate: date,
    accountMainID: account,
    debitCreditCode,
    amount,
    documentType: "journal",
    documentReference: reference,
  }));

describe("HMRC's field for an account", () => {
  const accountsOf = { se: SE_PURCHASE_CODE_MAP, bst: BST_PURCHASE_CODE_MAP, taxi: TAXI_PURCHASE_CODE_MAP };
  const isFixedAsset = (product, account) => ["fa", "f"].includes(accountsOf[product][account]);
  const cases = Object.entries(accountsOf).flatMap(([product, codes]) => [
    ...Object.keys(codes)
      .filter((account) => !isFixedAsset(product, account))
      .map((account) => [product, "purchases", account]),
    [product, "sales", "4000"],
  ]);

  const expectFiledUnderItsField = async (book, source, account) => {
    const { periods } = await deriveItsaQuarterlyUpdate(book, [invoice(source, account)], {});
    const { group, field } = summaryFieldOf(book, account);
    const filed = { income: periods[0].periodIncome, expenses: periods[0].periodExpenses };
    expect(filed[group][field]).toBe(100);
  };

  test.each(cases)("of a %s book is the one its quarterly update files a %s line under, account %s", (product, source, account) =>
    expectFiledUnderItsField(bookOf(product, [account]), source, account),
  );

  const TAXI_CHART = Object.keys(TAXI_PURCHASE_CODE_MAP);
  test.each(TAXI_CHART.filter((account) => !isFixedAsset("taxi", account)))(
    "of a Basic Sole Trader book on the Taxi Driver chart is the one its quarterly update files account %s under",
    (account) => expectFiledUnderItsField(bookOf("bst", ["4000", ...TAXI_CHART]), "purchases", account),
  );

  test("is none for a fixed asset purchase, a bank account and an account no summary has", () => {
    for (const account of ["5900", "1200", "3200", "4004"]) expect(summaryFieldOf(bookOf("se", []), account), account).toBeUndefined();
    expect(summaryFieldOf(bookOf("taxi", []), "7000")).toBeUndefined();
  });
});

describe("the adjustments of a book", () => {
  const ACCOUNTS = ["4000", "4005", "5000", "5800", "5801"];

  test("add up the year's journal lines by field, with the sign HMRC takes", async () => {
    const lines = [
      invoice("sales", "4000"),
      ...journal("JNL-1", "2026-04-05", [
        ["5800", "D", 450.1],
        ["2100", "C", 450.1],
      ]),
      ...journal("JNL-2", "2026-04-05", [
        ["5800", "D", 0.2],
        ["5000", "C", 0.2],
      ]),
      ...journal("JNL-3", "2025-04-06", [
        ["4000", "D", 300],
        ["2100", "C", 300],
      ]),
      ...journal("JNL-4", "2025-12-01", [
        ["4005", "D", 75],
        ["1100", "C", 75],
      ]),
    ];
    await expect(selfEmploymentAdjustmentsFromBook(bookOf("se", ACCOUNTS), lines)).resolves.toEqual({
      taxYear: "2025-26",
      income: { turnover: -300 },
      expenses: { professionalFees: 450.3, costOfGoods: -0.2, irrecoverableDebts: 75 },
      journals: 4,
    });
  });

  // HMRC's own example: advertising sent as £250 that should be £200 is an adjustment of -50.
  test.each([
    ["income", "4000", "turnover", "C", 50],
    ["income", "4000", "turnover", "D", -50],
    ["expenses", "5800", "professionalFees", "D", 50],
    ["expenses", "5800", "professionalFees", "C", -50],
    ["expenses", "4005", "irrecoverableDebts", "D", 50],
    ["expenses", "4005", "irrecoverableDebts", "C", -50],
  ])("%s, account %s: %s with a %s line of £50 changes by %i", async (group, account, field, side, change) => {
    const lines = journal("JNL-1", "2026-04-05", [
      [account, side, 50],
      ["2100", side === "D" ? "C" : "D", 50],
    ]);
    const adjustments = await selfEmploymentAdjustmentsFromBook(bookOf("se", ACCOUNTS), lines);
    expect(adjustments).toMatchObject({ [group]: { [field]: change } });
  });

  test("leave out the opening journal, a pair that cancels, and a book with no journal", async () => {
    const opening = journal("OB-1", "2025-04-06", [
      ["5800", "D", 10],
      ["2100", "C", 10],
    ]);
    const cancelled = journal("JNL-1", "2025-06-01", [
      ["5800", "D", 10],
      ["5800", "C", 10],
    ]);
    const { income, expenses } = await selfEmploymentAdjustmentsFromBook(bookOf("se", ACCOUNTS), [...opening, ...cancelled]);
    expect({ income, expenses }).toEqual({ income: {}, expenses: {} });
    await expect(selfEmploymentAdjustmentsFromBook(bookOf("se", ACCOUNTS), [])).resolves.toMatchObject({ journals: 0 });
  });

  test("are not in the quarterly update, so HMRC's summary lacks them", async () => {
    const book = bookOf("se", ACCOUNTS);
    book.documentInfo["diya-gl:formatVersion"] = "diya-gl/4";
    const adjusted = addJournalEntry(book, [invoice("purchases", "5000")], {
      documentReference: "JNL-9",
      reason: "Accountancy fee for the year",
      entryType: "adjusting",
      lines: journal("JNL-9", "2025-05-31", [
        ["5800", "D", 450],
        ["5801", "C", 450],
      ]),
    });
    const { periods } = await deriveItsaQuarterlyUpdate(book, adjusted, {});
    expect(periods.at(-1).periodExpenses.professionalFees ?? 0).toBe(0);
    await expect(selfEmploymentAdjustmentsFromBook(book, adjusted)).resolves.toMatchObject({
      expenses: { professionalFees: 450, otherExpenses: -450 },
    });
  });

  test("go in the one total of a book that sends one total of expenses", async () => {
    const book = bookOf("se", ACCOUNTS, { tax: { selfEmployment: { consolidatedExpenses: true } } });
    const lines = journal("JNL-1", "2026-04-05", [
      ["5800", "D", 450],
      ["5000", "C", 50],
      ["2100", "C", 400],
    ]);
    await expect(selfEmploymentAdjustmentsFromBook(book, lines)).resolves.toMatchObject({ expenses: { consolidatedExpenses: 400 } });
  });

  test("a company's book gives none", async () => {
    const book = bookOf("se", ACCOUNTS);
    book.entityInformation["diya-gl:product"] = "Company";
    await expect(selfEmploymentAdjustmentsFromBook(book, [])).rejects.toThrow("not a sole trader's book");
  });
});
