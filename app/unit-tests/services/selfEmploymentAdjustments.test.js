// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/selfEmploymentAdjustments.test.js

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { deriveItsaQuarterlyUpdate } from "@diy-accounting-uk/diya-gl";
import { accountOfLongCode, isOnChart } from "@diy-accounting-uk/diya-gl/dist/app/lib/account-codes.js";
import { parseDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { addJournalEntry } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-edits.js";
import {
  BST_PURCHASE_CODE_MAP,
  SALES_CODE_MAP,
  SE_PURCHASE_CODE_MAP,
  TAXI_PURCHASE_CODE_MAP,
} from "@diy-accounting-uk/diya-gl/dist/app/lib/scenario-extractor.js";
import { selfEmploymentAdjustmentsFromBook, summaryFieldOf } from "@app/services/selfEmploymentAdjustments.js";

const PRODUCTS = { se: "SelfEmployed", bst: "BasicSoleTrader", taxi: "TaxiDriver" };

const isSales = (account) => SALES_CODE_MAP[account] !== undefined;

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
    sales: Object.fromEntries(accounts.filter(isSales).map((id) => [id, { accountMainDescription: id }])),
    purchases: Object.fromEntries(accounts.filter((id) => !isSales(id)).map((id) => [id, { accountMainDescription: id }])),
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
  const FIRST_SALES = { se: "sales-product-a", bst: "sales-product-a", taxi: "fares" };
  const cases = Object.entries(accountsOf).flatMap(([product, codes]) => [
    ...Object.keys(codes)
      .filter((account) => isOnChart(product, account) && !isFixedAsset(product, account))
      .map((account) => [product, "purchases", account]),
    [product, "sales", accountOfLongCode(product, FIRST_SALES[product])],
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
  test.each([
    ...TAXI_CHART.filter((account) => !isFixedAsset("taxi", account)).map((account) => ["purchases", account]),
    ["sales", "fares"],
    ["sales", "other-business-income"],
  ])(
    "of a Basic Sole Trader book on the Taxi Driver chart is the one its quarterly update files a %s line under, account %s",
    (source, account) => expectFiledUnderItsField(bookOf("bst", ["fares", "other-business-income", ...TAXI_CHART]), source, account),
  );

  test.each([
    ["repairs-and-maintenance", "maintenanceCosts", "carVanTravelExpenses"],
    ["interest-payable", "interestOnBankOtherLoans", "interestOnBankOtherLoans"],
    ["road-tax-and-insurance", undefined, "carVanTravelExpenses"],
    ["bank-charges", undefined, "financeCharges"],
  ])("of a Basic Sole Trader book goes by its chart, account %s", (account, onItsOwnChart, onTheTaxiChart) => {
    if (onItsOwnChart) expect(summaryFieldOf(bookOf("bst", ["sales-product-a", account]), account).field).toBe(onItsOwnChart);
    for (const book of [bookOf("bst", ["fares", ...TAXI_CHART]), bookOf("taxi", ["fares", ...TAXI_CHART])])
      expect(summaryFieldOf(book, account).field).toBe(onTheTaxiChart);
  });

  test("is none for a fixed asset purchase, a bank account and an account no summary has", () => {
    for (const account of ["fixed-asset-purchases", "current-account", "dividends", "investment-grants-received"])
      expect(summaryFieldOf(bookOf("se", []), account), account).toBeUndefined();
    expect(summaryFieldOf(bookOf("taxi", []), "fixed-asset-purchases")).toBeUndefined();
  });
});

const FIXTURES = "mcp/test/fixtures";
const adjustmentsOfFixture = (name) => {
  const { book, lines } = parseDiyaGlData(
    readFileSync(`${FIXTURES}/${name}/book.toml`, "utf8"),
    readFileSync(`${FIXTURES}/${name}/lines.jsonl`, "utf8"),
  );
  return selfEmploymentAdjustmentsFromBook(book, lines);
};

describe("a book with a year-end journal on every account", () => {
  test.each([
    [
      "every-account-se",
      { turnover: 4006 },
      {
        irrecoverableDebts: -1005,
        costOfGoods: -13548,
        paymentsToSubcontractors: 1019,
        wagesAndStaffCosts: 2043,
        premisesRunningCosts: 2047,
        adminCosts: 3090,
        maintenanceCosts: 1027,
        otherExpenses: 3099,
        advertisingCosts: 2060,
        carVanTravelExpenses: 2065,
        professionalFees: 2074,
        interestOnBankOtherLoans: 1039,
      },
    ],
    [
      "every-account-bst",
      { turnover: 6015 },
      {
        costOfGoods: -13536,
        otherExpenses: 8224,
        wagesAndStaffCosts: 1022,
        premisesRunningCosts: 2047,
        maintenanceCosts: 1027,
        advertisingCosts: 1029,
        adminCosts: 1030,
        carVanTravelExpenses: 2063,
        professionalFees: 1035,
        irrecoverableDebts: 1036,
        interestOnBankOtherLoans: 1038,
      },
    ],
    [
      "every-account-bst-taxi-chart",
      { turnover: 6015 },
      {
        carVanTravelExpenses: 4082,
        otherExpenses: 1028,
        wagesAndStaffCosts: 1023,
        premisesRunningCosts: 1024,
        adminCosts: -4220,
        advertisingCosts: 1025,
        interestOnBankOtherLoans: 1026,
        financeCharges: 1027,
      },
    ],
    [
      "every-account-taxi",
      { turnover: 1000 },
      {
        carVanTravelExpenses: 4082,
        wagesAndStaffCosts: 1023,
        premisesRunningCosts: 1024,
        adminCosts: -4220,
        advertisingCosts: 1025,
        interestOnBankOtherLoans: 1026,
        financeCharges: 1027,
        otherExpenses: 1028,
      },
    ],
  ])("%s gives the same adjustments in numbers and in long codes", async (name, income, expenses) => {
    for (const form of [name, `${name}-long-codes`])
      expect(await adjustmentsOfFixture(form), form).toEqual({ taxYear: "2025-26", income, expenses, journals: expect.any(Number) });
  });
});

describe("the adjustments of a book", () => {
  const ACCOUNTS = ["sales-product-a", "bad-debts-written-off", "stock-and-materials", "legal-and-professional", "other-expenses"];

  test("add up the year's journal lines by field, with the sign HMRC takes", async () => {
    const lines = [
      invoice("sales", "sales-product-a"),
      ...journal("JNL-1", "2026-04-05", [
        ["legal-and-professional", "D", 450.1],
        ["trade-creditors", "C", 450.1],
      ]),
      ...journal("JNL-2", "2026-04-05", [
        ["legal-and-professional", "D", 0.2],
        ["stock-and-materials", "C", 0.2],
      ]),
      ...journal("JNL-3", "2025-04-06", [
        ["sales-product-a", "D", 300],
        ["trade-creditors", "C", 300],
      ]),
      ...journal("JNL-4", "2025-12-01", [
        ["bad-debts-written-off", "D", 75],
        ["stock", "C", 75],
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
    ["income", "sales-product-a", "turnover", "C", 50],
    ["income", "sales-product-a", "turnover", "D", -50],
    ["expenses", "legal-and-professional", "professionalFees", "D", 50],
    ["expenses", "legal-and-professional", "professionalFees", "C", -50],
    ["expenses", "bad-debts-written-off", "irrecoverableDebts", "D", 50],
    ["expenses", "bad-debts-written-off", "irrecoverableDebts", "C", -50],
  ])("%s, account %s: %s with a %s line of £50 changes by %i", async (group, account, field, side, change) => {
    const lines = journal("JNL-1", "2026-04-05", [
      [account, side, 50],
      ["trade-creditors", side === "D" ? "C" : "D", 50],
    ]);
    const adjustments = await selfEmploymentAdjustmentsFromBook(bookOf("se", ACCOUNTS), lines);
    expect(adjustments).toMatchObject({ [group]: { [field]: change } });
  });

  test("leave out the opening journal, a pair that cancels, and a book with no journal", async () => {
    const opening = journal("OB-1", "2025-04-06", [
      ["legal-and-professional", "D", 10],
      ["trade-creditors", "C", 10],
    ]);
    const cancelled = journal("JNL-1", "2025-06-01", [
      ["legal-and-professional", "D", 10],
      ["legal-and-professional", "C", 10],
    ]);
    const { income, expenses } = await selfEmploymentAdjustmentsFromBook(bookOf("se", ACCOUNTS), [...opening, ...cancelled]);
    expect({ income, expenses }).toEqual({ income: {}, expenses: {} });
    await expect(selfEmploymentAdjustmentsFromBook(bookOf("se", ACCOUNTS), [])).resolves.toMatchObject({ journals: 0 });
  });

  test("are not in the quarterly update, so HMRC's summary lacks them", async () => {
    const book = bookOf("se", ACCOUNTS);
    book.documentInfo["diya-gl:formatVersion"] = "diya-gl/5";
    const adjusted = addJournalEntry(book, [invoice("purchases", "stock-and-materials")], {
      documentReference: "JNL-9",
      reason: "Accountancy fee for the year",
      entryType: "adjusting",
      lines: journal("JNL-9", "2025-05-31", [
        ["legal-and-professional", "D", 450],
        ["other-expenses", "C", 450],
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
      ["legal-and-professional", "D", 450],
      ["stock-and-materials", "C", 50],
      ["trade-creditors", "C", 400],
    ]);
    await expect(selfEmploymentAdjustmentsFromBook(book, lines)).resolves.toMatchObject({ expenses: { consolidatedExpenses: 400 } });
  });

  test("a company's book gives none", async () => {
    const book = bookOf("se", ACCOUNTS);
    book.entityInformation["diya-gl:product"] = "Company";
    await expect(selfEmploymentAdjustmentsFromBook(book, [])).rejects.toThrow("not a sole trader's book");
  });
});
