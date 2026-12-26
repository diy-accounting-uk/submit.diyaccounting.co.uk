// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/smallCompanyAccountsFromResults.test.js

import { describe, test, expect } from "vitest";
import { loadDiyaGlData, diyaGlToScenario } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { deriveSmallCompanyAccounts } from "@app/services/smallCompanyAccounts.js";
import { deriveMicroEntityAccounts, deriveCompanyBookFigures } from "@app/services/microEntityAccounts.js";
import { microEntityAccountsFromResults } from "@app/services/microEntityAccountsFromResults.js";
import { calculatedResultsFor } from "@diy-accounting-uk/diya-gl/dist/app/bin/export.js";
import { loadTaxDataForBook, productOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import {
  smallCompanyAccountsFromResults,
  smallCompanyFormat2ProfitAndLossFromResults,
  smallCompanyLinesFromOpeningBalance,
  smallCompanyLinesFromPublishedBalanceSheet,
  roundSmallCompanyBalanceSheet,
  scheduleOneNotesFromRegisters,
} from "@app/services/smallCompanyAccountsFromResults.js";
import { roundToReserve } from "@app/services/microEntityAccountsFromResults.js";
import { smallCompanyProfitAndLossFromResults } from "@app/services/ct600Figures.js";
import { buildSmallCompanyAccounts, format2ProfitAndLossProblems, profitAndLossProblems } from "@app/services/smallCompanyAccountsIxbrl.js";

// Purchases, sub-contractors, wages, directors' pay, employer's National Insurance, depreciation and
// goodwill amortisation, with amounts that do not round evenly.
function resultsWithCosts() {
  const monthly = {
    B11: 9000.4,
    B12: 1200.3,
    B13: 800.4,
    B18: 12000.2,
    B19: 6000.3,
    B20: 2100.4,
    B38: 100.4,
    B40: 400.3,
  };
  const costOfSales = monthly.B11 + monthly.B12 + monthly.B13;
  const expenses = monthly.B18 + monthly.B19 + monthly.B20 + monthly.B38 + monthly.B40 + 3000.7;
  monthly.B41 = expenses;
  const turnover = 50000.6;
  const operatingProfit = turnover - costOfSales - expenses;
  const published = { F9: turnover, F16: costOfSales, F44: expenses, F46: operatingProfit, F49: operatingProfit + 50.2, F50: 1500.3 };
  return { "MnthP&L": monthly, "PubP&L": published };
}

describe("services/smallCompanyAccountsFromResults Format 2", () => {
  const results = resultsWithCosts();
  const format2 = smallCompanyFormat2ProfitAndLossFromResults(results);

  test("takes each cost line from the book's lines by nature", () => {
    expect(format2).toMatchObject({
      turnover: 50001,
      changeInStocks: 0,
      ownWorkCapitalised: 0,
      otherOperatingIncome: 0,
      rawMaterialsConsumables: 9000,
      otherExternalCharges: 2001,
      staffCosts: 20101,
      depreciation: 501,
      interestPayable: 0,
    });
  });

  test("holds every Format 2 identity to the pound", () => {
    expect(format2ProfitAndLossProblems(format2)).toEqual([]);
  });

  test("gives the same profit before tax, tax and profit as Format 1", () => {
    const format1 = smallCompanyProfitAndLossFromResults(results);
    expect(profitAndLossProblems(format1)).toEqual([]);
    expect(format2.profitBeforeTax).toBe(format1.profitBeforeTax);
    expect(format2.tax).toBe(format1.tax);
    expect(format2.profit).toBe(format1.profit);
  });

  test("refuses a product with no monthly profit and loss account", () => {
    expect(() => smallCompanyFormat2ProfitAndLossFromResults({ "PubP&L": results["PubP&L"] })).toThrow(/only a Company \(ltd\) book/);
  });
});

describe("services/smallCompanyAccountsFromResults balance sheet lines", () => {
  const sheet = { F6: 1000, E10: 0, E11: 2000, E12: 500, E16: 400, E17: 300, E18: 250, E19: 600, F31: 0, F36: 100, F33: 1950, F39: 1950 };

  test("the published sheet's E19 is the bank overdraft and E18 is taxation and social security", () => {
    const lines = smallCompanyLinesFromPublishedBalanceSheet(sheet, {});
    expect(lines).toMatchObject({ bankLoansOverdrafts: 600, taxationSocialSecurity: 250, otherCreditors: 0 });
  });

  test("the rounded published lines still balance with the overdraft and the tax line", () => {
    const lines = roundSmallCompanyBalanceSheet(smallCompanyLinesFromPublishedBalanceSheet(sheet, {}));
    const netAssets =
      lines.fixedAssets +
      lines.debtors +
      lines.cashAtBank -
      lines.bankLoansOverdrafts -
      lines.tradeCreditors -
      lines.corporationTax -
      lines.taxationSocialSecurity -
      lines.otherCreditors;
    expect(netAssets).toBe(lines.capitalAndReserves);
    expect(lines.profitAndLossAccount).toBe(lines.capitalAndReserves - lines.calledUpShareCapital);
  });

  test("the part due within one year files as other creditors for hire purchase and leases, and as bank loans for a loan", () => {
    const withinOneYear = { ...sheet, E19: 900 + 400 + 300 };
    const trialBalance = { EJ41: -(400 + 300 + 200) };
    const lines = smallCompanyLinesFromPublishedBalanceSheet(withinOneYear, trialBalance, {
      hirePurchase: { M2: 400 },
      leases: { AC15: 300 },
    });
    expect(lines.otherCreditors).toBe(700);
    expect(lines.bankLoansOverdrafts).toBe(900);
  });

  test("the published sheet's E11 is the trade debtors and E29, the directors' loan, is in other creditors", () => {
    const withLoan = { ...sheet, E29: 1200.4, F31: 1500.2, F33: 450, F39: 450 };
    const lines = smallCompanyLinesFromPublishedBalanceSheet(withLoan, {});
    expect(lines).toMatchObject({ debtors: 2000, tradeDebtors: 2000, otherDebtors: 0, otherCreditors: 1200.4 });
    const rounded = roundSmallCompanyBalanceSheet(lines);
    expect(rounded).toMatchObject({
      debtors: 2000,
      tradeDebtors: 2000,
      otherDebtors: 0,
      otherCreditors: 1200,
      amountsOwedToDirectors: 0,
      creditorsAfterOneYear: 300,
      capitalAndReserves: 450,
    });
  });

  test("an opening balance splits the debtors, with the long-term debtors due after more than one year, and puts the directors' loan in other creditors", () => {
    const lines = smallCompanyLinesFromOpeningBalance({
      trade_debtors: 700,
      long_term_debtors: 300,
      directors_loan: 400,
      long_term_creditors: 100,
      share_capital: 500,
    });
    expect(lines).toMatchObject({
      debtors: 1000,
      tradeDebtors: 700,
      otherDebtors: 0,
      debtorsAfterOneYear: 300,
      otherCreditors: 400,
      amountsOwedToDirectors: 0,
      creditorsAfterOneYear: 100,
    });
    expect(roundSmallCompanyBalanceSheet(lines)).toMatchObject({
      tradeDebtors: 700,
      otherDebtors: 0,
      debtorsAfterOneYear: 300,
      otherCreditors: 400,
      creditorsAfterOneYear: 100,
    });
  });

  test("an overdrawn directors' loan account (E29 below 0) is a debtor and leaves the creditors", () => {
    const overdrawn = { ...sheet, E29: -1200.4, F31: -1200.4, F33: 1950, F39: 1950 };
    const lines = smallCompanyLinesFromPublishedBalanceSheet(overdrawn, {});
    expect(lines).toMatchObject({
      debtors: 3200.4,
      tradeDebtors: 2000,
      amountsOwedByDirectors: 1200.4,
      amountsOwedToDirectors: 0,
      creditorsAfterOneYear: 0,
    });
    const rounded = roundSmallCompanyBalanceSheet(lines);
    expect(rounded).toMatchObject({
      debtors: 3200,
      tradeDebtors: 2000,
      otherDebtors: 0,
      amountsOwedByDirectors: 1200,
      creditorsAfterOneYear: 0,
    });
    expect(rounded.tradeDebtors + rounded.otherDebtors + rounded.amountsOwedByDirectors).toBe(rounded.debtors);
  });

  test("an opening balance with the directors' loan negative is a debtor and carries no creditor", () => {
    const lines = smallCompanyLinesFromOpeningBalance({
      trade_debtors: 700,
      directors_loan: -300,
      long_term_creditors: 100,
      share_capital: 900,
    });
    expect(lines).toMatchObject({
      debtors: 1000,
      tradeDebtors: 700,
      amountsOwedByDirectors: 300,
      amountsOwedToDirectors: 0,
      creditorsAfterOneYear: 100,
    });
  });

  test("an opening balance with the three statement accounts overdrawn together gives an overdraft and no cash at bank", () => {
    const lines = smallCompanyLinesFromOpeningBalance({
      current_account: -800,
      savings_account: 300,
      credit_card: -200,
      cash: 50,
      fixed_asset_cost: { computers: 1000 },
      paye_due: 100,
      vat_due: 40,
      cis_due: 10,
      net_wages_due: 20,
      share_capital: 100,
      retained_earnings: 80,
    });
    expect(lines).toMatchObject({ bankLoansOverdrafts: 700, cashAtBank: 50, taxationSocialSecurity: 150, otherCreditors: 20 });
  });

  test("an opening balance with the three statement accounts in credit together gives cash at bank and no overdraft", () => {
    const lines = smallCompanyLinesFromOpeningBalance({
      current_account: -100,
      savings_account: 500,
      credit_card: -50,
      cash: 10,
      share_capital: 360,
    });
    expect(lines).toMatchObject({ bankLoansOverdrafts: 0, cashAtBank: 360 });
  });
});

describe("an overdrawn directors' loan account in a Company book", () => {
  const session = () => {
    const { book, lines } = loadDiyaGlData("fixtures/diya-gl/precision-code-ltd-loan");
    return { book, lines };
  };

  test("the small company accounts show the loan as a debtor and carry the section 413 note rows", async () => {
    const accounts = await deriveSmallCompanyAccounts(session());
    expect(accounts.balanceSheet.currentYear).toMatchObject({
      debtors: 19180,
      tradeDebtors: 7180,
      amountsOwedByDirectors: 12000,
      amountsOwedToDirectors: 0,
      creditorsAfterOneYear: 33650,
    });
    expect(accounts.balanceSheet.priorYear).toMatchObject({ amountsOwedByDirectors: 0, otherCreditors: 20000, amountsOwedToDirectors: 0 });
    expect(accounts.directorsAdvances).toEqual([
      { name: "Carol Smith", balanceAtStart: 0, advanced: 12000, repaid: 0, balanceAtEnd: 12000 },
    ]);
  });

  test("the derived figures build a balanced document once the terms are stated", async () => {
    const accounts = await deriveSmallCompanyAccounts(session());
    const xhtml = buildSmallCompanyAccounts({
      companyNumber: accounts.companyNumber,
      companyName: accounts.companyName,
      registeredOffice: { addressLine1: "1 Test Street", cityOrTown: "London", postalCode: "EC1A 1AA" },
      periodStart: accounts.periodStart,
      periodEnd: accounts.periodEnd,
      averageNumberOfEmployees: accounts.averageNumberOfEmployees,
      principalActivity: "Software",
      accountingPolicies: "Prepared under FRS 102 section 1A.",
      directors: accounts.directors,
      directorName: accounts.directorName,
      dateOfApproval: "2026-09-01",
      balanceSheet: { current: accounts.balanceSheet.currentYear, prior: accounts.balanceSheet.priorYear },
      profitAndLoss: { current: accounts.profitAndLoss.currentYear },
      fixedAssetNote: accounts.fixedAssetNote,
      directorsAdvances: accounts.directorsAdvances.map((advance) => ({ ...advance, terms: "Interest free" })),
    });
    expect(xhtml).toContain("Amounts owed by directors");
    expect(xhtml).toContain("Advances and credits to directors");
  });

  test("the micro-entity accounts count the loan in current assets and leave it out of the creditors", async () => {
    const accounts = await deriveMicroEntityAccounts(session());
    expect(accounts.balanceSheet.currentYear.creditorsAfterOneYear).toBe(33650);
    expect(accounts.directorsAdvances).toEqual([
      { name: "Carol Smith", balanceAtStart: 0, advanced: 12000, repaid: 0, balanceAtEnd: 12000 },
    ]);
    const { currentYear } = accounts.balanceSheet;
    expect(
      currentYear.fixedAssets + currentYear.currentAssets - currentYear.creditorsWithinOneYear - currentYear.creditorsAfterOneYear,
    ).toBe(currentYear.capitalAndReserves);
  });

  describe("with no director named in the book", () => {
    const sessionWithoutDirector = () => {
      const { book, lines } = session();
      return { book: { ...book, directors: [] }, lines };
    };

    test("a filing path refuses to build the small company accounts", async () => {
      await expect(deriveSmallCompanyAccounts(sessionWithoutDirector())).rejects.toThrow(/names no director/);
    });

    test("a filing path refuses to build the micro-entity accounts", async () => {
      await expect(deriveMicroEntityAccounts(sessionWithoutDirector())).rejects.toThrow(/names no director/);
    });

    test("the company book figures come without the note and with the overdrawn loan as a debtor", async () => {
      const { accounts } = await deriveCompanyBookFigures(sessionWithoutDirector(), { requireDirectorsNote: false });
      expect(accounts.directorsAdvances).toBeUndefined();
      expect(accounts.directorName).toBeNull();
      expect(accounts.balanceSheet.currentYear.creditorsAfterOneYear).toBe(33650);
    });

    test("the books bundle fill derives small company and micro-entity figures without the note", async () => {
      const { book, lines } = sessionWithoutDirector();
      const results = calculatedResultsFor(book, lines, await loadTaxDataForBook(book));
      const scenario = diyaGlToScenario(book, lines, productOf(book));
      const options = { requireDirectorsNote: false };
      expect(smallCompanyAccountsFromResults(book, results, scenario, options).directorsAdvances).toBeUndefined();
      expect(microEntityAccountsFromResults(book, results, scenario, options).directorsAdvances).toBeUndefined();
      expect(() => smallCompanyAccountsFromResults(book, results, scenario)).toThrow(/names no director/);
      expect(() => microEntityAccountsFromResults(book, results, scenario)).toThrow(/names no director/);
    });
  });
});

describe("a directors' loan account in credit, whose book states no term", () => {
  const LOAN = "fixtures/diya-gl/precision-code-ltd";
  const session = () => {
    const { book, lines } = loadDiyaGlData(LOAN);
    return { book, lines };
  };
  const owed = async () => {
    const { book, lines } = session();
    return calculatedResultsFor(book, lines, await loadTaxDataForBook(book));
  };

  test("both accounts show it within one year in both years, and only the long-term creditors after it", async () => {
    const { PubBalSht } = await owed();
    const small = (await deriveSmallCompanyAccounts(session())).balanceSheet;
    const micro = (await deriveMicroEntityAccounts(session())).balanceSheet;
    expect(PubBalSht.E29).toBeGreaterThan(0);
    for (const { currentYear, priorYear } of [small, micro]) {
      expect(currentYear.creditorsAfterOneYear).toBe(Math.round(PubBalSht.F31 - PubBalSht.E29));
      expect(priorYear.creditorsAfterOneYear).toBe(25000);
    }
    // £11,350 is the hire purchase and the leases due within one year.
    expect(small.currentYear.otherCreditors).toBe(11350 + Math.round(PubBalSht.E29));
    expect(small.priorYear.otherCreditors).toBe(20000);
    expect(Math.abs(micro.currentYear.creditorsWithinOneYear - PubBalSht.E20 - PubBalSht.E29)).toBeLessThanOrEqual(1);
    expect(small.currentYear.capitalAndReserves).toBe(micro.currentYear.capitalAndReserves);
    expect(small.priorYear.capitalAndReserves).toBe(micro.priorYear.capitalAndReserves);
  });

  test("both accounts say where the loan is and when to move it, and say nothing of it when the directors are owed nothing", async () => {
    const notesOf = async (derive, book) => (await derive(book)).notes.join(" ");
    const overdrawn = () => loadDiyaGlData("fixtures/diya-gl/precision-code-ltd-loan");
    for (const derive of [deriveSmallCompanyAccounts, deriveMicroEntityAccounts]) {
      expect(await notesOf(derive, session())).toMatch(
        /owes its directors .* move the amount to the creditors due after more than one year/,
      );
      expect(await notesOf(derive, overdrawn())).not.toContain("owes its directors");
    }
  });
});

describe("the registers of a Company book fill the Schedule 1 notes", () => {
  const withRegisters = async () => {
    const { book, lines } = loadDiyaGlData("fixtures/diya-gl/precision-code-ltd-loan");
    const { periodStart, periodEnd } = await deriveSmallCompanyAccounts({ book, lines });
    const registered = {
      ...book,
      charges: [{ chargeDate: periodStart, description: "the freehold at 1 Test Street", valuation: 250000, holder: "the lending bank" }],
      dividends: [
        { boardMeetingDate: periodEnd, amount: 4000.4 },
        { boardMeetingDate: "2001-01-01", amount: 999 },
      ],
    };
    return { book: registered, lines, periodStart, periodEnd };
  };

  test("a book with a charge and a dividend fills both notes", async () => {
    const session = await withRegisters();
    const accounts = await deriveSmallCompanyAccounts({ book: session.book, lines: session.lines });
    const security = "A charge over the freehold at 1 Test Street held by the lending bank.";
    const { bankLoansOverdrafts = 0 } = accounts.balanceSheet.currentYear;
    expect(accounts.securedDebts).toEqual([
      ...(bankLoansOverdrafts > 0 ? [{ line: "bankLoansOverdrafts", amount: bankLoansOverdrafts, security }] : []),
      { line: "creditorsAfterOneYear", amount: 33650, security },
    ]);
    expect(accounts.dividends).toEqual({ declared: 4000 });
    expect(accounts.notes.join(" ")).toContain("register of charges");
    expect(accounts.notes.join(" ")).toContain("dividends register");
  });

  test("a charge secures the bank overdraft within one year as well as the creditors after one year", () => {
    const book = { charges: [{ description: "all the company's assets", holder: "the bank" }] };
    const { notes } = scheduleOneNotesFromRegisters(
      book,
      { bankLoansOverdrafts: 2500, creditorsAfterOneYear: 8000, otherCreditors: 1000 },
      "2025-04-01",
      "2026-03-31",
    );
    const security = "A charge over all the company's assets held by the bank.";
    expect(notes.securedDebts).toEqual([
      { line: "bankLoansOverdrafts", amount: 2500, security },
      { line: "creditorsAfterOneYear", amount: 8000, security },
    ]);
  });

  test("the part of the dividends unpaid at the period end is the dividends creditor's closing balance, at most what was declared", () => {
    const book = { dividends: [{ boardMeetingDate: "2026-03-01", amount: 4000 }] };
    const unpaid = (dividendsDueAtPeriodEnd) =>
      scheduleOneNotesFromRegisters(book, {}, "2025-04-01", "2026-03-31", { dividendsDueAtPeriodEnd }).notes.dividends;
    expect(unpaid(1500)).toEqual({ declared: 4000, unpaidAtPeriodEnd: 1500 });
    expect(unpaid(9000)).toEqual({ declared: 4000, unpaidAtPeriodEnd: 4000 });
    expect(unpaid(0)).toEqual({ declared: 4000 });
  });

  test("a book with neither register leaves both notes to the director", async () => {
    const { book, lines } = loadDiyaGlData("fixtures/diya-gl/precision-code-ltd-loan");
    const accounts = await deriveSmallCompanyAccounts({ book: { ...book, charges: [], dividends: [] }, lines });
    expect(accounts.securedDebts).toBeUndefined();
    expect(accounts.dividends).toBeUndefined();
  });

  test("the notes the registers fill print in the accounts with their facts", async () => {
    const session = await withRegisters();
    const accounts = await deriveSmallCompanyAccounts({ book: session.book, lines: session.lines });
    const xhtml = buildSmallCompanyAccounts({
      companyNumber: accounts.companyNumber,
      companyName: accounts.companyName,
      registeredOffice: { addressLine1: "1 Test Street", cityOrTown: "London", postalCode: "EC1A 1AA" },
      periodStart: accounts.periodStart,
      periodEnd: accounts.periodEnd,
      averageNumberOfEmployees: accounts.averageNumberOfEmployees,
      principalActivity: "Software",
      accountingPolicies: "Prepared under FRS 102 section 1A.",
      directors: accounts.directors,
      directorName: accounts.directorName,
      dateOfApproval: "2026-09-01",
      balanceSheet: { current: accounts.balanceSheet.currentYear, prior: accounts.balanceSheet.priorYear },
      profitAndLoss: { current: accounts.profitAndLoss.currentYear },
      fixedAssetNote: accounts.fixedAssetNote,
      directorsAdvances: accounts.directorsAdvances.map((advance) => ({ ...advance, terms: "Interest free" })),
      securedDebts: accounts.securedDebts,
      dividends: accounts.dividends,
    });
    expect(xhtml).toContain('name="core:LiabilitiesSecuredByAssets"');
    expect(xhtml).toContain('name="core:DividendsPaidOnShares"');
  });
});

describe("the Format 1 lines a Company book publishes within others", () => {
  // A published account with grants of 2,000 in turnover and bank interest paid of 500 in
  // administrative expenses, and interest received of 300.
  const results = {
    "PubP&L": { F7: 100000, F8: 2000, F9: 102000, F16: 30000, F44: 40000, F46: 32000, F49: 32300, F50: 6000 },
    "MnthP&L": { B11: 20000, B12: 5000, B13: 5000, B18: 20000, B19: 0, B20: 0, B35: 500, B38: 1000, B40: 0 },
  };

  test("the grants are other operating income and the bank interest paid interest payable, out of turnover and administrative expenses", () => {
    const format1 = smallCompanyProfitAndLossFromResults(results);
    expect(format1).toMatchObject({
      turnover: 100000,
      otherOperatingIncome: 2000,
      administrativeExpenses: 39500,
      interestPayable: 500,
      distributionCosts: 0,
      operatingProfit: 32500,
      interestReceivable: 300,
      profitBeforeTax: 32300,
    });
    expect(profitAndLossProblems(format1)).toEqual([]);
  });

  test("a year with no interest shows none, and the administrative expenses take the pound that rounding leaves", () => {
    // £9,699.50 before tax, which is £1 more than the three rounded lines leave.
    const lines = smallCompanyProfitAndLossFromResults({
      "PubP&L": { F9: 10000.5, F16: 100.5, F44: 200.5, F49: 9699.5, F50: 1842.91 },
    });
    expect(lines).toMatchObject({
      turnover: 10001,
      interestReceivable: 0,
      interestPayable: 0,
      tax: 1843,
      profit: 7857,
      profitBeforeTax: 9700,
    });
    expect(profitAndLossProblems(lines)).toEqual([]);
  });

  test("a company with no administrative expenses shows none, and its cost of sales takes the pound", () => {
    const lines = smallCompanyProfitAndLossFromResults({ "PubP&L": { F9: 1000.4, F16: 100.5, F44: 0, F49: 899.9, F50: 0 } });
    expect(lines).toMatchObject({ turnover: 1000, costOfSales: 100, administrativeExpenses: 0, profitBeforeTax: 900 });
    expect(profitAndLossProblems(lines)).toEqual([]);
  });

  test("Format 2 moves them the same way, and its identities hold", () => {
    const format2 = smallCompanyFormat2ProfitAndLossFromResults(results);
    expect(format2).toMatchObject({
      turnover: 100000,
      otherOperatingIncome: 2000,
      interestPayable: 500,
      operatingProfit: 32500,
      interestReceivable: 300,
    });
    expect(format2ProfitAndLossProblems(format2)).toEqual([]);
  });

  test("a book's page note names what stays 0 and where the grants and bank interest went", async () => {
    const { book, lines } = loadDiyaGlData("fixtures/diya-gl/precision-code-ltd-loan");
    const accounts = await deriveSmallCompanyAccounts({ book, lines });
    expect(accounts.profitAndLoss.currentYear).toMatchObject({ distributionCosts: 0, otherOperatingIncome: 2500 });
    expect(profitAndLossProblems(accounts.profitAndLoss.currentYear)).toEqual([]);
    const note = accounts.notes.find((text) => text.startsWith("Other operating income is the book's grants received"));
    expect(note).toContain("Distribution costs are 0");
  });
});

describe("the reserve of a rounded balance sheet", () => {
  const names = { assets: ["debtors", "cashAtBank"], liabilities: ["taxationSocialSecurity", "corporationTax"] };
  const round = (lines) => {
    const sheet = Object.fromEntries(Object.entries(lines).map(([name, amount]) => [name, Math.round(amount)]));
    return {
      ...sheet,
      profitAndLossAccount: sheet.debtors + sheet.cashAtBank - sheet.taxationSocialSecurity - sheet.corporationTax,
    };
  };

  test("the line whose pence stand nearest to the other pound moves, so the reserve is the profit's", () => {
    const lines = { debtors: 12000, cashAtBank: -105, taxationSocialSecurity: 1982.5, corporationTax: 1883.38 };
    expect(round(lines).profitAndLossAccount).toBe(8029);
    expect(roundToReserve(lines, round, names, 8030)).toEqual({
      debtors: 12000,
      cashAtBank: -105,
      taxationSocialSecurity: 1982,
      corporationTax: 1883,
      profitAndLossAccount: 8030,
    });
  });

  test("a reserve that no pence can reach leaves each line as it rounds alone", () => {
    const lines = { debtors: 100, cashAtBank: 20.4, taxationSocialSecurity: 0, corporationTax: 0 };
    expect(roundToReserve(lines, round, names, 150)).toEqual(round(lines));
  });
});
