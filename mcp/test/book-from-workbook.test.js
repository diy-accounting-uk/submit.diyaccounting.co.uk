// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// book-from-workbook.test.js -- bookFromWorkbookSet over the public "Precision
// Code Ltd" Company example the spreadsheets repository ships (invented data,
// no copy held in this repository): the workbooks are copied into a scratch
// directory per test and removed afterwards, the same way book-tools.test.js
// reaches its own example books.

import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse as parseToml } from "smol-toml";

import { isOnChart } from "@diy-accounting-uk/diya-gl/dist/app/lib/account-codes.js";
import { applyCellWrites } from "@diy-accounting-uk/diya-gl/dist/app/lib/spreadsheet-runner.js";

import { validateBook, validateLines } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-schema.js";

import {
  bookFromWorkbookSet,
  openingBalancesFromClosingSet,
  openingBankBalanceLines,
  openingJournalLines,
  toToml,
} from "../lib/finance/book-from-workbook.js";

// This workspace's sibling checkout of the spreadsheets repository; never
// copied into this repository. Currentaccount.xlsx carries no line data
// this module reads -- it is here only so the package sniffs as "ltd"
// rather than "se", the same hub-plus-Currentaccount.xlsx check the
// published engine itself runs.
// The spreadsheets repository's public Ltd example set (examples/ltd-latest, an invented
// company), copied here so the test runs in a clean checkout.
const EXAMPLE_DIR = new URL("./fixtures/finance/ltd-example/", import.meta.url).pathname;
const EXAMPLE_FILES = [
  "Financialaccounts.xlsx",
  "Sales.xlsx",
  "Purchases.xlsx",
  "Fixedassets.xlsx",
  "Companysecretary.xlsx",
  "Currentaccount.xlsx",
];

let scratch;
beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), "diya-book-from-workbook-"));
  for (const name of EXAMPLE_FILES) copyFileSync(join(EXAMPLE_DIR, name), join(scratch, name));
});
afterEach(() => {
  rmSync(scratch, { recursive: true, force: true });
});

describe("bookFromWorkbookSet", () => {
  it("seeds a v2 book from the public Company example package", async () => {
    const book = await bookFromWorkbookSet({ dir: scratch });

    expect(book.entityInformation["diya-gl:product"]).toBe("Company");
    expect(book.entityInformation.organizationIdentifier).toBe("Precision Code Ltd");
    expect(book.entityInformation["diya-gl:companyNumber"]).toBe("12345678");

    expect(book.openingBalances.tradeCreditors).toBeGreaterThan(0);
    expect(book.creditors.length).toBeGreaterThan(0);
    expect(book.debtors.length).toBeGreaterThan(0);
    expect(book.fixedAssets.length).toBeGreaterThan(0);
    expect(book.members.length).toBeGreaterThan(0);
    expect(book.dividends.length).toBeGreaterThan(0);

    for (const code of Object.keys(book.accounts.sales)) expect(isOnChart("ltd", code), code).toBe(true);
    for (const code of Object.keys(book.accounts.purchases)) expect(isOnChart("ltd", code), code).toBe(true);
  }, 30_000);

  it("restores the leading zero the OpenAccounts company-number cell drops", async () => {
    // The example's own company number is already eight digits, so this
    // proves the fix by writing a seven-digit one over it with the
    // package's own cell writer, not by relying on a real workbook's quirk.
    const path = join(scratch, "Financialaccounts.xlsx");
    const patched = await applyCellWrites(readFileSync(path), { OpenAccounts: { E3: 1234567 } });
    writeFileSync(path, patched);

    const book = await bookFromWorkbookSet({ dir: scratch });
    expect(book.entityInformation["diya-gl:companyNumber"]).toBe("01234567");
  }, 30_000);

  it("requires a dir", async () => {
    await expect(bookFromWorkbookSet({})).rejects.toThrow(/requires a dir/);
  });

  it("throws when the directory carries no Company workbook set", async () => {
    const empty = mkdtempSync(join(tmpdir(), "diya-book-from-workbook-empty-"));
    try {
      await expect(bookFromWorkbookSet({ dir: empty })).rejects.toThrow();
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });
});

// The opening balances DIY Accounting Limited's own 1 April 2026 balance
// sheet carries, taken from the 2025-2026 accounts' closing control
// (drive/DIY Accounting Limited/finance/2025-2026 accounts/Financialaccounts.xlsx,
// OpenAccounts sheet, closing column). directorsLoan is negative: the
// director owed the company money at that date, the opposite of the
// account's normal credit side.
const DIYA_OPENING_BOOK = {
  documentInfo: { periodCoveredStart: "2026-04-01" },
  accounts: {
    bank: {
      "current-account": { accountMainDescription: "Current account", accountType: "bank" },
      "savings-account": { accountMainDescription: "Savings account", accountType: "bank" },
      "cash-account": { accountMainDescription: "Cash account", accountType: "bank" },
      "credit-card-account": { accountMainDescription: "Credit card account", accountType: "bank" },
    },
    capital: {
      "share-capital": { accountMainDescription: "Share capital" },
      "retained-earnings": { accountMainDescription: "Retained earnings" },
      "dividends": { accountMainDescription: "Dividends due" },
    },
    liabilities: {
      "corporation-tax-liability": { accountMainDescription: "Corporation Tax liability" },
    },
  },
  openingBalances: {
    corporationTaxDue: 717.06,
    dividendsDue: 660.0,
    directorsLoan: -443.29,
    shareCapital: 100.0,
    retainedEarnings: 58.5,
    bankAccounts: { "current-account": 903.18, "savings-account": 246.82, "cash-account": 94.27, "credit-card-account": 136.47 },
  },
};

describe("openingJournalLines", () => {
  it("emits one journal line per opening balance, on its account's normal side", () => {
    const { lines } = openingJournalLines(DIYA_OPENING_BOOK);

    expect(lines).toHaveLength(9);
    for (const line of lines) {
      expect(line.sourceJournalID).toBe("journal");
      expect(line.postingDate).toBe("2026-04-01");
      expect(line.documentReference).toMatch(/^OB-/);
    }

    const currentAccount = lines.find((line) => line.accountMainID === "current-account");
    expect(currentAccount).toMatchObject({ amount: 903.18, debitCreditCode: "D" });

    const corporationTax = lines.find((line) => line.accountMainID === "corporation-tax-liability");
    expect(corporationTax).toMatchObject({ amount: 717.06, debitCreditCode: "C" });
  });

  it("flips a balance sitting on the opposite of its account's normal side", () => {
    const { lines } = openingJournalLines(DIYA_OPENING_BOOK);
    const directorsLoan = lines.find((line) => line.accountMainID === "directors-loan-account");
    // directorsLoan is normally a credit (it is a liability); a negative
    // figure means the director owed the company, so this balance sits on
    // the debit side instead.
    expect(directorsLoan).toMatchObject({ amount: 443.29, debitCreditCode: "D" });
  });

  it("declares an account book.toml does not already carry, from the fixed account map", () => {
    expect(DIYA_OPENING_BOOK.accounts.liabilities["directors-loan-account"]).toBeUndefined();
    const { book } = openingJournalLines(DIYA_OPENING_BOOK);
    expect(book.accounts.liabilities["directors-loan-account"]).toMatchObject({ accountMainDescription: "Directors loan" });
    // The input book is not mutated.
    expect(DIYA_OPENING_BOOK.accounts.liabilities["directors-loan-account"]).toBeUndefined();
  });

  it("emits lines that validate against the diya-gl lines schema and the declared book", () => {
    const { book, lines } = openingJournalLines(DIYA_OPENING_BOOK);
    const result = validateLines(lines, book);
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it("requires documentInfo.periodCoveredStart", () => {
    expect(() => openingJournalLines({ openingBalances: {} })).toThrow(/periodCoveredStart/);
  });

  it("rejects an opening balance account it has no mapping for", () => {
    const withUnknown = { ...DIYA_OPENING_BOOK, openingBalances: { ...DIYA_OPENING_BOOK.openingBalances, unknownAccount: 1 } };
    expect(() => openingJournalLines(withUnknown)).toThrow(/unknownAccount.*no opening journal account mapping/);
  });
});

describe("the opening lines of a DIYA-GL book with every account", () => {
  const FIXTURES = new URL("./fixtures/", import.meta.url).pathname;
  const savedBook = (name) => parseToml(readFileSync(join(FIXTURES, name, "book.toml"), "utf8"));
  const openingBalances = (bankAccounts) => ({ stock: 100, vatDue: 40, shareCapital: 10, retainedEarnings: 60, bankAccounts });
  const inNumbers = { ...savedBook("every-account-ltd"), openingBalances: openingBalances({ 1200: 5, 1230: 5 }) };
  const inLongCodes = {
    ...savedBook("every-account-ltd-long-codes"),
    openingBalances: openingBalances({ "current-account": 5, "credit-card-account": 5 }),
  };

  it("post to the accounts that the book declares, and declare no account beside them", () => {
    const { book, lines } = openingJournalLines(inLongCodes);
    expect(book.accounts).toEqual(inLongCodes.accounts);
    expect(lines.map((line) => line.accountMainID)).toEqual([
      "stock",
      "vat-liability",
      "share-capital",
      "retained-earnings",
      "current-account",
      "credit-card-account",
    ]);
  });

  it("are the same for the book in numbers", () => {
    const numbered = openingJournalLines(inNumbers);
    expect(numbered).toEqual(openingJournalLines(inLongCodes));
    expect(openingBankBalanceLines(inNumbers)).toEqual(openingBankBalanceLines(inLongCodes));
    expect(numbered.book.documentInfo["diya-gl:formatVersion"]).toBe("diya-gl/5");
  });
});

describe("openingBankBalanceLines", () => {
  it("emits one BC-coded bank line per opening bank balance, dated the period's first day", () => {
    const lines = openingBankBalanceLines(DIYA_OPENING_BOOK);

    expect(lines).toHaveLength(4);
    const current = lines.find((line) => line.accountMainID === "current-account");
    expect(current).toMatchObject({ sourceJournalID: "bank", postingDate: "2026-04-01", amount: 903.18 });
  });

  it("codes every line D, since every DIYA bank balance is money the account holds", () => {
    const lines = openingBankBalanceLines(DIYA_OPENING_BOOK);
    for (const line of lines) {
      expect(line["diya-gl:bankCode"]).toBe("BC");
      expect(line.debitCreditCode).toBe("D");
      expect(line["diya-gl:bankAccountID"]).toBe(line.accountMainID);
    }
  });

  it("carries each account's opening figure from book.openingBalances.bankAccounts", () => {
    const lines = openingBankBalanceLines(DIYA_OPENING_BOOK);
    const byAccount = Object.fromEntries(lines.map((line) => [line.accountMainID, line.amount]));
    expect(byAccount).toEqual({
      "current-account": 903.18,
      "savings-account": 246.82,
      "cash-account": 94.27,
      "credit-card-account": 136.47,
    });
  });

  it("emits lines that validate against the diya-gl lines schema", () => {
    const lines = openingBankBalanceLines(DIYA_OPENING_BOOK);
    const result = validateLines(lines, DIYA_OPENING_BOOK);
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it("requires documentInfo.periodCoveredStart", () => {
    expect(() => openingBankBalanceLines({ openingBalances: { bankAccounts: { "current-account": 1 } } })).toThrow(/periodCoveredStart/);
  });
});

describe("toToml", () => {
  it("round-trips the seeded book through smol-toml", async () => {
    const book = await bookFromWorkbookSet({ dir: scratch });
    const toml = toToml(book);
    expect(toml).toContain("Precision Code Ltd");
    const parsed = parseToml(toml);
    expect(parsed.entityInformation.organizationIdentifier).toBe("Precision Code Ltd");
    expect(parsed.openingBalances.tradeCreditors).toBe(book.openingBalances.tradeCreditors);
  }, 30_000);
});

const CLOSING_SET_2025_2026 = "/Users/antony/projects/diy-accounting-limited/drive/DIY Accounting Limited/finance/2025-2026 accounts/";

describe.skipIf(!existsSync(CLOSING_SET_2025_2026))("openingBalancesFromClosingSet", () => {
  it("carries the 2025-2026 closing balances into a balanced, schema-valid opening journal", async () => {
    const openingBalances = await openingBalancesFromClosingSet({ dir: CLOSING_SET_2025_2026 });
    const seeded = await bookFromWorkbookSet({ dir: scratch });
    const merged = { ...seeded, documentInfo: { ...seeded.documentInfo, periodCoveredStart: "2026-04-01" }, openingBalances };

    expect(validateBook(merged).errors).toEqual([]);

    const { book: declared, lines } = openingJournalLines(merged);
    const bankLines = openingBankBalanceLines(declared);
    const signed = (line) => (line.debitCreditCode === "D" ? line.amount : -line.amount);
    const residual = Math.round(lines.reduce((sum, line) => sum + signed(line), 0) * 100) / 100;
    expect(Math.abs(residual)).toBe(0);
    expect(bankLines).toHaveLength(4);
  });

  it("posts the closing debit Trade Creditors balance to tradeDebtors", async () => {
    const openingBalances = await openingBalancesFromClosingSet({ dir: CLOSING_SET_2025_2026 });

    expect(openingBalances.tradeDebtors).toBeCloseTo(0.02, 10);
    expect(openingBalances.tradeCreditors).toBeUndefined();
    expect(openingBalances).toEqual({
      corporationTaxDue: 745.49,
      dividendsDue: 660,
      directorsLoan: -443.29,
      shareCapital: 100,
      retainedEarnings: 15.9,
      tradeDebtors: 0.02,
      bankAccounts: { "current-account": 614.52, "savings-account": 247.01, "cash-account": 80.08, "credit-card-account": 136.47 },
    });
  });

  it("requires a dir", async () => {
    await expect(openingBalancesFromClosingSet()).rejects.toThrow(/requires a dir/);
  });
});
