// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/ct600Figures.test.js

import { describe, test, expect, beforeAll } from "vitest";
import { join } from "node:path";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { calculatedResultsFor } from "@diy-accounting-uk/diya-gl/dist/app/bin/export.js";
import { loadTaxDataForBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import {
  computationLinesFromFigures,
  ct600FiguresFromResults,
  smallCompanyProfitAndLossFromResults,
  deriveCt600FromFigures,
  validateCt600Figures,
  Ct600RefusedError,
  S455_LATER_RATE_WARNING,
  S455_RATES_IN_RIM,
  S455_RATES_IN_RIM_UNTIL,
} from "@app/services/ct600Figures.js";
import { ltdTaxDataForPeriodEnd, deriveCompanyTaxReturn } from "@app/services/ct600Xml.js";
import { deriveSmallCompanyAccounts } from "@app/services/smallCompanyAccounts.js";

const BOOK_DIRECTORY = join(process.cwd(), "fixtures", "diya-gl", "precision-code-ltd");

const COMPANY = {
  companyName: "Precision Code Ltd",
  companyNumber: "00000007",
  utr: "8596148860",
  companyType: 0,
  declarantName: "Carol Smith",
  declarantStatus: "Director",
};

const PROFIT_AND_LOSS = {
  turnover: 341283,
  costOfSales: 18787,
  grossProfit: 322496,
  administrativeExpenses: 151548,
  operatingProfit: 170948,
  interestReceivable: 340,
  profitBeforeTax: 171288,
  tax: 29062,
  profit: 142226,
};

// The precision-code-ltd book's own profit and loss account, in whole pounds.
const BOOK_PROFIT_AND_LOSS = {
  turnover: 339200,
  costOfSales: 18787,
  grossProfit: 320413,
  distributionCosts: 0,
  otherOperatingIncome: 2500,
  interestPayable: 0,
  administrativeExpenses: 153625,
  operatingProfit: 169288,
  interestReceivable: 275,
  profitBeforeTax: 169563,
  tax: 28738,
  profit: 140825,
};

// A typed return with no book: one 12-month period in the marginal relief band.
const TYPED = {
  ...COMPANY,
  periodStart: "2025-04-01",
  periodEnd: "2026-03-31",
  associatedCompanies: 0,
  profitAndLoss: { current: PROFIT_AND_LOSS },
  nonTradingLoanRelationshipCredits: 340,
  depreciation: 13740,
  amortisation: 2500,
  entertaining: 292,
  annualInvestmentAllowance: 52500,
  mainPoolAllowances: 11500,
};

let results;
let figuresFromBook;

function catchError(action) {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to throw");
}

function derive(figures) {
  return deriveCt600FromFigures(figures, ltdTaxDataForPeriodEnd(figures.periodEnd));
}

beforeAll(async () => {
  const { book, lines } = loadDiyaGlData(BOOK_DIRECTORY);
  results = calculatedResultsFor(book, lines, await loadTaxDataForBook(book));
  const accounts = await deriveSmallCompanyAccounts({ book, lines });
  figuresFromBook = { ...ct600FiguresFromResults(results, accounts), ...COMPANY };
});

describe("deriveCt600FromFigures worked from the precision-code-ltd book", () => {
  test("gives every box of the book's return, with box 705 holding the annual investment allowance", () => {
    const { boxes, computationLines } = derive(figuresFromBook);
    expect(boxes).toMatchObject({
      4: 0,
      145: 341700,
      155: 122820,
      165: 122820,
      170: 275,
      235: 123095,
      300: 123095,
      305: 500,
      315: 122595,
      326: 0,
      329: "yes",
      330: 2025,
      335: 122595,
      340: 25,
      345: 30648.75,
      430: 30648.75,
      435: 1911.08,
      440: 28737.67,
      475: 28737.67,
      510: 28737.67,
      525: 28737.67,
      528: 28737.67,
      600: 28737.67,
      690: 52500,
      705: 64000,
    });
    expect(computationLines).toEqual({
      profitLossPerAccounts: 169563,
      nonTradingLoanRelationshipCredits: 275,
      depreciation: 13740,
      amortisation: 3000,
      entertaining: 292,
      donations: 500,
      adjustedProfitBeforeCapitalAllowances: 186820,
      fullExpensingAllowances: 0,
      fullExpensingBalancingCharges: 0,
      specialRateAllowances: 0,
      specialRateBalancingCharges: 0,
      specialRatePoolAllowances: 0,
      specialRatePoolBalancingCharges: 0,
      totalCapitalAllowances: 64000,
      adjustedProfit: 122820,
    });
  });

  test("names the sources and the rule of each worked box", () => {
    const { worked } = derive(figuresFromBook);
    expect(worked[155].rule).toBe("Box 155 equals the computation's adjusted profit");
    expect(worked[335].rule).toMatch(/^9198/);
    expect(worked[345].rule).toMatch(/^9204 and 9213/);
    expect(worked[440].sources).toEqual(["430", "435"]);
    expect(worked[705].sources).toEqual(["annualInvestmentAllowance", "mainPoolAllowances", "specialRatePoolAnnualInvestmentAllowance"]);
  });

  test("agrees with the working sheet's trading profit to within five pounds", () => {
    const { boxes } = derive(figuresFromBook);
    expect(Math.abs(boxes[155] - figuresFromBook.workingSheet.tradingProfit)).toBeLessThan(5);
  });

  test("the book and the model through the MCP derivation give the same boxes", async () => {
    const { boxes } = await deriveCompanyTaxReturn(loadDiyaGlData(BOOK_DIRECTORY), COMPANY);
    expect(boxes).toEqual(derive(figuresFromBook).boxes);
  });
});

describe("a Company Tax Return from a book with deferred tax", () => {
  // The accruals example kept under FRS 102 Section 1A: its asset schedule's net book value runs
  // ahead of its tax pool, so the accounts charge deferred tax on top of the current tax.
  function bookWithDeferredTax() {
    const session = loadDiyaGlData(join(process.cwd(), "fixtures", "diya-gl", "precision-code-ltd-accruals"));
    session.book.entityInformation["diya-gl:accountsFramework"] = "frs102-section-1a";
    return session;
  }

  test("takes the tax line from the current tax (CorporationTax K35), not the published charge with deferred tax (PubP&L F50)", async () => {
    const session = bookWithDeferredTax();
    const bookResults = calculatedResultsFor(session.book, session.lines, await loadTaxDataForBook(session.book));
    expect(bookResults["PubP&L"].F50).toBeGreaterThan(bookResults.CorporationTax.K35);
    const { figures } = await deriveCompanyTaxReturn(session, COMPANY);
    const currentTax = Math.round(bookResults.CorporationTax.K35);
    expect(figures.profitAndLoss.current.tax).toBe(currentTax);
    expect(figures.profitAndLoss.current.profit).toBe(figures.profitAndLoss.current.profitBeforeTax - currentTax);
  });

  test("the return's tax charge agrees with the current tax", async () => {
    const session = bookWithDeferredTax();
    const bookResults = calculatedResultsFor(session.book, session.lines, await loadTaxDataForBook(session.book));
    const { boxes } = await deriveCompanyTaxReturn(session, COMPANY);
    expect(Math.abs(boxes[440] - bookResults.CorporationTax.K35)).toBeLessThan(5);
  });

  test("files the return although the accounts carry provisions for liabilities", async () => {
    const session = bookWithDeferredTax();
    const bookResults = calculatedResultsFor(session.book, session.lines, await loadTaxDataForBook(session.book));
    expect(bookResults.PubBalSht.F27).toBeGreaterThan(0);
    expect(() => ct600FiguresFromResults(bookResults, { profitAndLoss: {} })).not.toThrow();
  });
});

describe("a Company Tax Return from results whose published balance sheet does not balance", () => {
  test("is refused, naming net assets, shareholders' funds and the difference", async () => {
    const session = loadDiyaGlData(BOOK_DIRECTORY);
    const results = calculatedResultsFor(session.book, session.lines, await loadTaxDataForBook(session.book));
    const shareholdersFunds = results.PubBalSht.F39;
    const unbalanced = { ...results, PubBalSht: { ...results.PubBalSht, F39: shareholdersFunds + 2000 } };
    const refusal = (() => {
      try {
        ct600FiguresFromResults(unbalanced, { profitAndLoss: {} });
      } catch (error) {
        return error;
      }
      throw new Error("the return was not refused");
    })();
    expect(refusal).toBeInstanceOf(Ct600RefusedError);
    expect(refusal.message).toMatch(
      /^The published balance sheet does not balance: net assets [\d.]+ against shareholders' funds [\d.]+ \(a difference of -2000\)$/,
    );
  });
});

describe("deriveCt600FromFigures worked from typed figures", () => {
  test("charges the tax from the typed figures with no book and no working sheet", () => {
    const { boxes } = derive(TYPED);
    expect(boxes[155]).toBe(123480);
    expect(boxes[315]).toBe(123820);
    expect(boxes[345]).toBe((123820 * 25) / 100);
    expect(boxes[345]).toBe(30955);
    expect(boxes[440]).toBe(boxes[430] - boxes[435]);
  });

  test("box 4 is the typed company type", () => {
    expect(derive(TYPED).boxes[4]).toBe(0);
    expect(derive({ ...TYPED, companyType: undefined }).boxes[4]).toBe(0);
  });

  test("works the allowances: 705 less 710 is the computation's total", () => {
    const figures = { ...TYPED, annualInvestmentAllowance: 1000, mainPoolAllowances: 500, mainPoolBalancingCharges: 200 };
    const { boxes, computationLines } = derive(figures);
    expect(boxes[690]).toBe(1000);
    expect(boxes[705]).toBe(1500);
    expect(boxes[710]).toBe(200);
    expect(computationLines.totalCapitalAllowances).toBe(1300);
  });

  test("takes losses brought forward off the trading profit", () => {
    const { boxes } = derive({ ...TYPED, lossesBroughtForward: 3480 });
    expect(boxes[160]).toBe(3480);
    expect(boxes[165]).toBe(120000);
    expect(boxes[235]).toBe(120340);
  });

  test("takes tax already paid and Income Tax deducted off the amount outstanding", () => {
    const { boxes } = derive({ ...TYPED, incomeTaxDeducted: 100, taxAlreadyPaid: 10000 });
    expect(boxes[515]).toBe(100);
    expect(boxes[525]).toBeCloseTo(boxes[510] - 100, 2);
    expect(boxes[595]).toBe(10000);
    expect(boxes[600]).toBeCloseTo(boxes[525] - 10000, 2);
  });

  test("charges the main rate and gives no marginal relief above the upper limit", () => {
    const { boxes } = derive({ ...TYPED, profitAndLoss: { current: { ...PROFIT_AND_LOSS, profitBeforeTax: 400000 } } });
    expect(boxes[340]).toBe(25);
    expect(boxes[435]).toBeUndefined();
    expect(boxes[329]).toBeUndefined();
  });

  test("charges the small profits rate and claims it in box 329 below the lower limit", () => {
    const figures = {
      ...TYPED,
      profitAndLoss: { current: { ...PROFIT_AND_LOSS, profitBeforeTax: 30000 } },
      nonTradingLoanRelationshipCredits: 0,
      depreciation: 0,
      amortisation: 0,
      entertaining: 0,
      annualInvestmentAllowance: 0,
      mainPoolAllowances: 0,
    };
    const { boxes } = derive(figures);
    expect(boxes[315]).toBe(30000);
    expect(boxes[340]).toBe(19);
    expect(boxes[345]).toBe(5700);
    expect(boxes[329]).toBe("yes");
    expect(boxes[435]).toBeUndefined();
  });

  test("reduces both limits by the associated companies", () => {
    const { boxes } = derive({ ...TYPED, associatedCompanies: 1 });
    expect(boxes[326]).toBe(1);
    expect(boxes[435]).toBe(17.7);
    expect(boxes[340]).toBe(25);
  });

  test("files a nil return with the mandatory boxes at zero when there is no profit", () => {
    const nil = {
      ...TYPED,
      profitAndLoss: { current: { ...PROFIT_AND_LOSS, profitBeforeTax: 0 } },
      nonTradingLoanRelationshipCredits: 0,
      depreciation: 0,
      amortisation: 0,
      entertaining: 0,
      annualInvestmentAllowance: 0,
      mainPoolAllowances: 0,
    };
    const { boxes } = derive(nil);
    expect(boxes[315]).toBe(0);
    expect(boxes[155]).toBeUndefined();
    expect(boxes[330]).toBeUndefined();
    expect(boxes[440]).toBe(0);
    expect(boxes[525]).toBe(0);
  });
});

describe("deriveCt600FromFigures on a period that straddles 1 April", () => {
  const straddling = { ...TYPED, periodStart: "2025-01-01", periodEnd: "2025-12-31" };

  test("splits the profit between the financial years by days, rounding half up (rule 9198)", () => {
    const { boxes } = derive(straddling);
    const firstShare = Math.round((123820 * 90) / 365);
    expect(boxes[330]).toBe(2024);
    expect(boxes[335]).toBe(firstShare);
    expect(boxes[380]).toBe(2025);
    expect(boxes[385]).toBe(123820 - firstShare);
    expect(boxes[335] + boxes[385]).toBe(boxes[315]);
    expect(boxes[326]).toBeUndefined();
    expect(boxes[327]).toBe(0);
    expect(boxes[328]).toBe(0);
  });

  test("charges each share at its year's rate to the penny (rules 9204 and 9213)", () => {
    const { boxes } = derive(straddling);
    expect(boxes[345]).toBe((boxes[335] * boxes[340]) / 100);
    expect(boxes[395]).toBe((boxes[385] * boxes[390]) / 100);
    expect(boxes[430]).toBe((boxes[335] * boxes[340] + boxes[385] * boxes[390]) / 100);
    expect(Number.isInteger(Math.round(boxes[430] * 100))).toBe(true);
  });
});

describe("a trading loss from the book", () => {
  let lossFigures;
  let lossResults;

  beforeAll(async () => {
    const { book, lines } = loadDiyaGlData(BOOK_DIRECTORY);
    const lossLines = lines.map((line) => (/^400\d$/.test(line.accountMainID) ? { ...line, amount: line.amount * 0.2 } : line));
    lossResults = calculatedResultsFor(book, lossLines, await loadTaxDataForBook(book));
    const accounts = await deriveSmallCompanyAccounts({ book, lines: lossLines });
    lossFigures = { ...ct600FiguresFromResults(lossResults, accounts), ...COMPANY, incomeTaxDeducted: 0 };
  });

  test("carries the book's trading loss arising and files it in box 780", () => {
    expect(lossFigures.workingSheet.tradingLoss).toBeGreaterThan(0);
    const { boxes, losses } = derive(lossFigures);
    expect(boxes[780]).toBeCloseTo(lossFigures.workingSheet.tradingLoss, 0);
    expect(boxes).not.toHaveProperty("155");
    expect(losses.arising).toBeCloseTo(lossFigures.workingSheet.tradingLoss, 0);
    expect(losses.carriedForwardFromPeriod).toBe(losses.arising);
  });

  test("lets a claim against total profits run", () => {
    const { boxes, losses } = derive({ ...lossFigures, lossAgainstTotalProfits: 100 });
    expect(boxes[275]).toBe(100);
    expect(losses.usedAgainstTotalProfits).toBe(100);
  });

  test("refuses a claim above the book's loss", () => {
    expect(() => derive({ ...lossFigures, lossAgainstTotalProfits: 1e9 })).toThrow(/more than the trading loss of the period/);
  });

  test("refuses when the computation's loss disagrees with the book's", () => {
    const figures = { ...lossFigures, workingSheet: { ...lossFigures.workingSheet, tradingLoss: 1 } };
    expect(() => derive(figures)).toThrow(/disagrees with the book's trading loss arising/);
  });

  test("a book with a profit carries no trading loss", () => {
    expect(figuresFromBook.workingSheet.tradingLoss).toBe(0);
    expect(derive(figuresFromBook).boxes).not.toHaveProperty("780");
  });
});

describe("the marginal relief band", () => {
  test("gives box 435 as (upper limit - profit) x 3/200 on a profit between the limits", () => {
    const { boxes } = derive(TYPED);
    expect(boxes[435]).toBe(Math.round((250000 - boxes[315]) * 0.015 * 100) / 100);
  });
});

describe("the limits of a period under 12 months (CTA 2010 section 18D)", () => {
  const BARE = {
    ...TYPED,
    nonTradingLoanRelationshipCredits: 0,
    depreciation: 0,
    amortisation: 0,
    entertaining: 0,
    annualInvestmentAllowance: 0,
    mainPoolAllowances: 0,
  };
  const withProfit = (profitBeforeTax, changes) => ({
    ...BARE,
    profitAndLoss: { current: { ...PROFIT_AND_LOSS, profitBeforeTax } },
    ...changes,
  });

  test("a 90-day period scales both limits to 90/365: 12,328.77 and 61,643.84", () => {
    const { boxes } = derive(withProfit(24956, { periodStart: "2026-01-01", periodEnd: "2026-03-31" }));
    expect(boxes[315]).toBe(24956);
    expect(boxes[340]).toBe(25);
    expect(boxes[430]).toBe(6239);
    expect(boxes[435]).toBe(550.32);
    expect(boxes[440]).toBe(5688.68);
    expect(Math.round(50000 * (90 / 365) * 100) / 100).toBe(12328.77);
    expect(Math.round(250000 * (90 / 365) * 100) / 100).toBe(61643.84);
  });

  test("a 90-day period above its scaled upper limit pays the main rate with no relief", () => {
    const { boxes } = derive(withProfit(70000, { periodStart: "2026-01-01", periodEnd: "2026-03-31" }));
    expect(boxes[340]).toBe(25);
    expect(boxes[435]).toBeUndefined();
  });

  test("a 90-day period below its scaled lower limit pays the small profits rate", () => {
    const { boxes } = derive(withProfit(12000, { periodStart: "2026-01-01", periodEnd: "2026-03-31" }));
    expect(boxes[340]).toBe(19);
    expect(boxes[329]).toBe("yes");
    expect(boxes[435]).toBeUndefined();
  });

  test("a 12-month period keeps the full limits", () => {
    const { boxes } = derive(withProfit(100000));
    expect(boxes[435]).toBe(2250);
    expect(boxes[440]).toBe(22750);
  });

  test("a period in a 366-day financial year divides by 366", () => {
    const { boxes } = derive(withProfit(30000, { periodStart: "2023-10-01", periodEnd: "2023-12-31" }));
    const upperLimit = (250000 * 92) / 366;
    expect(boxes[435]).toBe(Math.round((upperLimit - 30000) * 0.015 * 100) / 100);
    expect(boxes[435]).toBe(492.62);
  });

  test("a 6-month period across 1 April scales each year's limits by its days over that year's days", () => {
    const { boxes } = derive(withProfit(40000, { periodStart: "2025-01-01", periodEnd: "2025-06-30" }));
    expect(boxes[330]).toBe(2024);
    expect(boxes[380]).toBe(2025);
    expect(boxes[340]).toBe(25);
    expect(boxes[390]).toBe(25);
    expect(boxes[435]).toBe(Math.round(((250000 * 181) / 365 - 40000) * 0.015 * 100) / 100);
    expect(boxes[435]).toBe(1259.59);
  });

  test("a short period with an associated company halves the scaled limits", () => {
    const { boxes } = derive(withProfit(24956, { periodStart: "2026-01-01", periodEnd: "2026-03-31", associatedCompanies: 1 }));
    expect(boxes[326]).toBe(1);
    expect(boxes[435]).toBe(Math.round(((250000 * 90) / 365 / 2 - 24956) * 0.015 * 100) / 100);
    expect(boxes[435]).toBe(87.99);
  });

  test("the annual investment allowance of a 90-day period is at most 246,575", () => {
    const short = { periodStart: "2026-01-01", periodEnd: "2026-03-31" };
    expect(derive(withProfit(500000, { ...short, annualInvestmentAllowance: 246575, mainPoolAllowances: 246575 })).boxes[690]).toBe(246575);
    expect(() => derive(withProfit(500000, { ...short, annualInvestmentAllowance: 246576 }))).toThrow(
      /annual investment allowance of a 90-day period can be 246,575 at most/,
    );
    const refusal = validateCt600Figures(withProfit(500000, { ...short, annualInvestmentAllowance: 246576 }), {
      taxDataByYear: ltdTaxDataForPeriodEnd(short.periodEnd),
    }).find((entry) => entry.refusal);
    expect(refusal?.field).toBe("annualInvestmentAllowance");
  });

  test("the annual investment allowance of a 12-month period is at most 1,000,000", () => {
    expect(() => derive(withProfit(2000000, { annualInvestmentAllowance: 1000001 }))).toThrow(/at most/);
  });
});

describe("the figures refusals", () => {
  test.each([
    ["a company type other than 0", { companyType: 6 }, /Company type 6/, "companyType"],
    ["a period over 12 months", { periodEnd: "2026-04-30" }, /longer than 12 months/, "period"],
    ["a period starting before 1 April 2015", { periodStart: "2015-01-01", periodEnd: "2015-12-31" }, /on or after 2015-04-01/, "period"],
    ["a negative turnover", { profitAndLoss: { current: { ...PROFIT_AND_LOSS, turnover: -1 } } }, /turnover is negative/, "profitAndLoss"],
    [
      "Income Tax deducted beyond the Corporation Tax charged (box 515 over 440)",
      { incomeTaxDeducted: 29063 },
      /Income Tax deducted 29063.00 is more than the Corporation Tax charged 29062.30; the repayment boxes/,
      "incomeTaxDeducted",
    ],
    ["tax paid beyond the amount payable (box 595 over 525)", { taxAlreadyPaid: 50000 }, /repayment boxes/, "taxAlreadyPaid"],
  ])("%s", (_label, changes, message, field) => {
    expect(() => derive({ ...TYPED, ...changes })).toThrow(message);
    const refusal = validateCt600Figures({ ...TYPED, ...changes }, { taxDataByYear: ltdTaxDataForPeriodEnd(TYPED.periodEnd) }).find(
      (entry) => entry.refusal,
    );
    expect(refusal?.field).toBe(field);
    expect(() => derive({ ...TYPED, ...changes })).toThrow(Ct600RefusedError);
  });

  test("a return with chargeable profits and no tax data for its financial year", () => {
    const refusal = catchError(() => deriveCt600FromFigures(TYPED, {}));
    expect(refusal).toBeInstanceOf(Ct600RefusedError);
    expect(refusal.message).toBe("No tax data is held for the financial year 2025");
    expect(refusal.field).toBe("period");
  });

  test("a return that needs a supplementary page other than CT600A or a claim sent as a PDF", () => {
    const figures = { ...TYPED, otherPagesNeeded: true };
    const refusal = catchError(() => derive(figures));
    expect(refusal).toBeInstanceOf(Ct600RefusedError);
    expect(refusal.message).toMatch(/^A supplementary page other than CT600A, or a claim, election or statement sent as a PDF/);
    expect(refusal.field).toBe("otherPagesNeeded");
    const problems = validateCt600Figures(figures, { taxDataByYear: ltdTaxDataForPeriodEnd(TYPED.periodEnd) });
    expect(problems.find((entry) => entry.refusal)?.field).toBe("otherPagesNeeded");
  });

  test("a return that needs nothing beyond CT600A is filed", () => {
    expect(derive({ ...TYPED, otherPagesNeeded: false }).boxes[440]).toBeGreaterThan(0);
  });

  test("an answer to the supplementary page question that is not yes or no is a problem, not a refusal", () => {
    const problems = validateCt600Figures(
      { ...TYPED, otherPagesNeeded: "yes" },
      { taxDataByYear: ltdTaxDataForPeriodEnd(TYPED.periodEnd) },
    );
    const problem = problems.find((entry) => entry.field === "otherPagesNeeded");
    expect(problem).toMatchObject({ refusal: false });
  });

  test("accepts Income Tax deducted equal to the Corporation Tax charged", () => {
    const { boxes } = derive({ ...TYPED, incomeTaxDeducted: 29062.3 });
    expect(boxes[515]).toBe(29062.3);
    expect(boxes[525]).toBe(0);
  });

  test("a book with no CT600 sheet", () => {
    expect(() => ct600FiguresFromResults({ ...results, CT600: undefined }, { profitAndLoss: { currentYear: PROFIT_AND_LOSS } })).toThrow(
      /only a Company \(ltd\) book/,
    );
  });
});

describe("the £5 check", () => {
  test("stops a working sheet whose trading profit disagrees", () => {
    expect(() => derive({ ...figuresFromBook, workingSheet: { ...figuresFromBook.workingSheet, tradingProfit: 200000 } })).toThrow(
      /disagrees with the working sheet/,
    );
  });

  test("compares box 440 with the customer's own working on the typed path", () => {
    expect(derive({ ...TYPED, ownCorporationTax: 29065 }).boxes[440]).toBe(29062.3);
    expect(() => derive({ ...TYPED, ownCorporationTax: 29100 })).toThrow(/disagrees with your own working's 29100.00/);
  });
});

describe("validateCt600Figures", () => {
  test("gives no entries for figures that stand", () => {
    expect(validateCt600Figures(TYPED, { today: "2026-10-24", taxDataByYear: ltdTaxDataForPeriodEnd(TYPED.periodEnd) })).toEqual([]);
  });

  test("names the field of each problem", () => {
    const problems = validateCt600Figures({
      ...TYPED,
      utr: "12",
      depreciation: 1.5,
      entertaining: 999999,
      declarantName: "",
      associatedCompanies: -1,
    });
    expect(problems.map((entry) => entry.field).sort()).toEqual([
      "associatedCompanies",
      "declarantName",
      "depreciation",
      "entertaining",
      "utr",
    ]);
    expect(problems.every((entry) => entry.refusal === false)).toBe(true);
  });

  test("asks for a period that ended before today", () => {
    expect(validateCt600Figures(TYPED, { today: "2026-03-31" }).map((entry) => entry.message)).toContain(
      "The period must end before today",
    );
  });
});

describe("the prior year's profit and loss", () => {
  const accounts = (priorYear) => ({ profitAndLoss: { currentYear: PROFIT_AND_LOSS, ...(priorYear ? { priorYear } : {}) } });

  test("is in the figures when the accounts carry a prior year", () => {
    const figures = ct600FiguresFromResults(results, accounts({ ...PROFIT_AND_LOSS, turnover: 300000 }));
    expect(figures.profitAndLoss.prior.turnover).toBe(300000);
    expect(figures.profitAndLoss.current).toEqual(BOOK_PROFIT_AND_LOSS);
  });

  test("is absent when the accounts carry none", () => {
    expect(ct600FiguresFromResults(results, accounts()).profitAndLoss).not.toHaveProperty("prior");
  });

  test("the book's own profit and loss gives the current year only", () => {
    expect(smallCompanyProfitAndLossFromResults(results).profitBeforeTax).toBe(169563);
  });

  test("a prior year without turnover and profit before tax is a problem", () => {
    const problems = validateCt600Figures({ ...TYPED, profitAndLoss: { current: PROFIT_AND_LOSS, prior: { turnover: 1 } } });
    expect(problems.map((entry) => entry.message)).toContain(
      "The prior year's profit and loss account needs turnover and profit before tax",
    );
  });
});

describe("computationLinesFromFigures", () => {
  test("adds up from the lines", () => {
    const lines = computationLinesFromFigures(TYPED);
    expect(lines.adjustedProfitBeforeCapitalAllowances).toBe(171288 - 340 + 13740 + 2500 + 292);
    expect(lines.adjustedProfit).toBe(lines.adjustedProfitBeforeCapitalAllowances - lines.totalCapitalAllowances);
  });
});

// A period that makes a trading loss of 50,000 and nothing else.
const LOSS = {
  ...COMPANY,
  periodStart: "2025-04-01",
  periodEnd: "2026-03-31",
  associatedCompanies: 0,
  profitAndLoss: { current: { ...PROFIT_AND_LOSS, profitBeforeTax: -50000 } },
  nonTradingLoanRelationshipCredits: 0,
  depreciation: 0,
  amortisation: 0,
  entertaining: 0,
  annualInvestmentAllowance: 0,
  mainPoolAllowances: 0,
};

describe("a trading loss from the computation", () => {
  test("is the loss arising in box 780 and is carried forward when no claim uses it", () => {
    const { boxes, computationLines, losses, carryBack } = derive(LOSS);
    expect(computationLines.adjustedProfit).toBe(-50000);
    expect(boxes[780]).toBe(50000);
    expect(boxes[790]).toBeUndefined();
    expect([155, 160, 165, 235, 275, 285, 295, 300, 305, 330].map((box) => boxes[box])).toEqual(Array(10).fill(undefined));
    expect(boxes[315]).toBe(0);
    expect(boxes[440]).toBe(0);
    expect(losses).toMatchObject({ arising: 50000, carriedForwardFromPeriod: 50000, totalCarriedForward: 50000 });
    expect(carryBack).toBeUndefined();
  });

  test("goes in box 790 when the trade is wholly outside the UK", () => {
    const { boxes } = derive({ ...LOSS, lossOutsideUk: true });
    expect(boxes[790]).toBe(50000);
    expect(boxes[780]).toBeUndefined();
  });

  test("is set against the same period's other profits in box 275, with the totals in 295 and 315", () => {
    const figures = {
      ...LOSS,
      profitAndLoss: { current: { ...PROFIT_AND_LOSS, profitBeforeTax: -50000 } },
      nonTradingLoanRelationshipCredits: 2000,
    };
    const { boxes, losses } = derive({ ...figures, lossAgainstTotalProfits: 1500 });
    expect(boxes[780]).toBe(52000);
    expect(boxes[170]).toBe(2000);
    expect(boxes[235]).toBe(2000);
    expect(boxes[275]).toBe(1500);
    expect(boxes[295]).toBe(1500);
    expect(boxes[300]).toBe(500);
    expect(boxes[315]).toBe(500);
    expect(losses).toMatchObject({ usedAgainstTotalProfits: 1500, carriedForwardFromPeriod: 50500 });
  });

  test.each([
    [
      "a claim above the loss",
      { lossAgainstTotalProfits: 60000 },
      /more than the trading loss of the period 50000/,
      "lossAgainstTotalProfits",
    ],
    [
      "a claim above the period's profits",
      { lossAgainstTotalProfits: 100 },
      /more than the profits of the period 0/,
      "lossAgainstTotalProfits",
    ],
    ["a claim where the period made a profit", {}, /more than the trading loss of the period 0/, "lossAgainstTotalProfits"],
  ])("refuses %s", (label, changes, message, field) => {
    const figures =
      label === "a claim where the period made a profit" ? { ...TYPED, lossAgainstTotalProfits: 10 } : { ...LOSS, ...changes };
    expect(() => derive(figures)).toThrow(message);
    expect(() => derive(figures)).toThrow(Ct600RefusedError);
    const refusal = validateCt600Figures(figures, { taxDataByYear: ltdTaxDataForPeriodEnd(figures.periodEnd) }).find(
      (entry) => entry.refusal,
    );
    expect(refusal?.field).toBe(field);
  });

  test("carried back is a claim against the previous period's profits with the repayment it gives", () => {
    const { boxes, losses, carryBack } = derive({ ...LOSS, lossCarriedBack: 30000, priorPeriodChargeableProfits: 80000 });
    expect(losses).toMatchObject({ carriedBack: 30000, carriedForwardFromPeriod: 20000 });
    expect(carryBack).toEqual({
      amount: 30000,
      priorPeriodStart: "2024-04-01",
      priorPeriodEnd: "2025-03-31",
      boxes: { 275: 30000, 280: "yes" },
      taxRepayable: 7950,
    });
    expect(boxes[275]).toBeUndefined();
    expect(boxes[780]).toBe(50000);
  });

  test.each([
    [
      "more than the previous period's profits",
      { lossCarriedBack: 30000, priorPeriodChargeableProfits: 20000 },
      /more than the previous period's chargeable profits 20000/,
    ],
    ["without the previous period's profits", { lossCarriedBack: 1000 }, /previous period's chargeable profits 0/],
    ["more than the loss left", { lossCarriedBack: 60000, priorPeriodChargeableProfits: 90000 }, /more than the trading loss left/],
  ])("refuses a carry-back %s", (_label, changes, message) => {
    expect(() => derive({ ...LOSS, ...changes })).toThrow(message);
  });

  test("refuses a carry-back when no tax data is held for the financial year of the period", () => {
    const figures = { ...LOSS, lossCarriedBack: 30000, priorPeriodChargeableProfits: 80000 };
    const refusal = catchError(() => deriveCt600FromFigures(figures, {}));
    expect(refusal).toBeInstanceOf(Ct600RefusedError);
    expect(refusal.message).toBe("No tax data is held for the financial year 2025");
    expect(refusal.field).toBe("period");
  });

  test("refuses a carry-back whose previous period's tax cannot be worked from the tax data held", () => {
    const figures = { ...LOSS, lossCarriedBack: 30000, priorPeriodChargeableProfits: 80000 };
    const held = ltdTaxDataForPeriodEnd(figures.periodEnd)[2025];
    const withoutPreviousYear = { 2025: { ...held, corporation_tax_previous_financial_year: undefined } };
    const refusal = catchError(() => deriveCt600FromFigures(figures, withoutPreviousYear));
    expect(refusal).toBeInstanceOf(Ct600RefusedError);
    expect(refusal.message).toMatch(/^The previous period's tax cannot be worked for the claim: /);
    expect(refusal.field).toBe("lossCarriedBack");
  });

  test("makes no carry-back repayment when no claim is made", () => {
    expect(derive({ ...LOSS, priorPeriodChargeableProfits: 80000 }).carryBack).toBeUndefined();
  });
});

describe("losses brought forward", () => {
  test("the trading profit takes what it can in box 160 and the rest is carried forward", () => {
    const { boxes, losses } = derive({ ...TYPED, lossesBroughtForward: 200000 });
    expect(boxes[160]).toBe(123480);
    expect(boxes[165]).toBe(0);
    expect(boxes[235]).toBe(340);
    expect(boxes[285]).toBeUndefined();
    expect(losses).toMatchObject({ broughtForward: 200000, broughtForwardUsedAgainstTrading: 123480, broughtForwardCarriedForward: 76520 });
  });

  test("a claim against total profits uses the rest in box 285", () => {
    const { boxes, losses } = derive({ ...TYPED, lossesBroughtForward: 200000, lossesBroughtForwardAgainstTotalProfits: 340 });
    expect(boxes[285]).toBe(340);
    expect(boxes[295]).toBe(340);
    expect(boxes[300]).toBe(0);
    expect(boxes[315]).toBe(0);
    expect(losses).toMatchObject({ broughtForwardAgainstTotalProfits: 340, broughtForwardCarriedForward: 76180 });
  });

  test("a loss period carries the whole pool forward, with the period's loss", () => {
    const { boxes, losses } = derive({ ...LOSS, lossesBroughtForward: 1000 });
    expect(boxes[160]).toBeUndefined();
    expect(losses).toMatchObject({ broughtForwardCarriedForward: 1000, carriedForwardFromPeriod: 50000, totalCarriedForward: 51000 });
  });

  test.each([
    [
      "a claim above what the trading profit leaves",
      { lossesBroughtForward: 123500, lossesBroughtForwardAgainstTotalProfits: 100 },
      /more than the 20 the trading profit leaves/,
    ],
    [
      "a claim above the period's profits",
      { lossesBroughtForward: 200000, lossesBroughtForwardAgainstTotalProfits: 341 },
      /more than the profits of the period 340/,
    ],
  ])("refuses %s", (_label, changes, message) => {
    expect(() => derive({ ...TYPED, ...changes })).toThrow(message);
  });
});

describe("donations", () => {
  test("are added back to the trading profit and claimed in box 305, so the chargeable profits stay", () => {
    const { boxes, computationLines, worked } = derive({ ...TYPED, donations: 1000 });
    expect(computationLines.donations).toBe(1000);
    expect(computationLines.adjustedProfit).toBe(124480);
    expect(boxes[155]).toBe(124480);
    expect(boxes[235]).toBe(124820);
    expect(boxes[300]).toBe(124820);
    expect(boxes[305]).toBe(1000);
    expect(boxes[315]).toBe(123820);
    expect(worked[305].sources).toEqual(["donations", "300"]);
  });

  test("in a period that still makes a loss are added back and not claimed", () => {
    const { boxes, computationLines } = derive({ ...LOSS, donations: 500 });
    expect(computationLines.adjustedProfit).toBe(-49500);
    expect(boxes[780]).toBe(49500);
    expect(boxes[305]).toBeUndefined();
    expect(boxes[315]).toBe(0);
  });

  test("are claimed only as far as the profits in box 300 allow", () => {
    const { boxes } = derive({ ...LOSS, profitAndLoss: { current: { ...PROFIT_AND_LOSS, profitBeforeTax: -300 } }, donations: 500 });
    expect(boxes[155]).toBe(200);
    expect(boxes[300]).toBe(200);
    expect(boxes[305]).toBe(200);
    expect(boxes[315]).toBe(0);
  });

  test("more than the costs of the period are a problem on the field", () => {
    const problems = validateCt600Figures({ ...TYPED, donations: 999999 });
    expect(problems.find((entry) => entry.field === "donations")?.message).toMatch(/more than the cost of sales/);
  });

  test("the book's donations cell is added back and agrees with the working sheet", () => {
    expect(figuresFromBook.donations).toBe(500);
    expect(figuresFromBook.workingSheet.tradingProfit).toBeCloseTo(122819.68, 1);
  });
});

describe("loans to participators (supplementary page CT600A)", () => {
  const TODAY = "2026-11-03";
  const LOAN = { name: "Carol Smith", amount: 12000 };
  const withLoans = (loansToParticipators, extra = {}) => ({ ...TYPED, loansToParticipators, ...extra });
  const loans = (overrides = {}) => ({ releasedBeforeEnd: false, loans: [LOAN], repayments: [], ...overrides });
  const deriveWith = (figures, options = { today: TODAY }, taxData = ltdTaxDataForPeriodEnd(figures.periodEnd)) =>
    deriveCt600FromFigures(figures, taxData, options);
  const repayment = (overrides = {}) => ({ name: "Carol Smith", date: "2026-06-30", repaid: 2000, releasedOrWrittenOff: 0, ...overrides });
  const refusalOf = (figures, options, taxData) => {
    try {
      deriveWith(figures, options, taxData);
    } catch (error) {
      return error;
    }
    throw new Error("the return was not refused");
  };

  test("charges the loans at the dividend upper rate to the penny, half up", () => {
    expect(deriveWith(withLoans(loans())).ct600a).toMatchObject({ totalLoans: 12000, taxChargeable: 4050, taxPayable: 4050 });
    const small = deriveWith(withLoans(loans({ loans: [{ name: "Carol Smith", amount: 1234 }] }))).ct600a;
    expect(small.taxChargeable).toBe(416.48);
  });

  test("ticks box 95, carries A80 to box 480 and adds it to box 510 and the boxes worked from it", () => {
    const without = derive(TYPED).boxes;
    const { boxes } = deriveWith(withLoans(loans()));
    expect(boxes[95]).toBe("yes");
    expect(boxes[480]).toBe(4050);
    expect(boxes[485]).toBeUndefined();
    expect(boxes[510]).toBeCloseTo(boxes[475] + boxes[480], 2);
    for (const box of [510, 525, 528, 600]) expect(boxes[box]).toBeCloseTo(without[box] + 4050, 2);
  });

  test("a loans file with no repayments list reports the loan on CT600A with nothing repaid", () => {
    const { repayments, ...withoutRepayments } = loans();
    expect(repayments).toEqual([]);
    const { ct600a, boxes } = deriveWith(withLoans(withoutRepayments));
    expect(ct600a).toMatchObject({ totalLoans: 12000, totalLoansOutstanding: 12000, taxChargeable: 4050, taxPayable: 4050 });
    expect(ct600a.partTwo).toBeUndefined();
    expect(ct600a.partThree).toBeUndefined();
    expect(boxes[95]).toBe("yes");
    expect(boxes[480]).toBe(4050);
  });

  test("a company that made no loans carries no page and no loan boxes", () => {
    const { boxes, ct600a } = derive(TYPED);
    expect(ct600a).toBeUndefined();
    for (const box of [95, 480, 485]) expect(boxes[box]).toBeUndefined();
  });

  test("a repayment within nine months is relieved in part 2 at the rate of the loan", () => {
    const { ct600a, boxes } = deriveWith(withLoans(loans({ repayments: [repayment()] })));
    expect(ct600a.partTwo).toMatchObject({ repaid: 2000, releasedOrWrittenOff: 0, total: 2000, relief: 675 });
    expect(ct600a.partThree).toBeUndefined();
    expect(ct600a).toMatchObject({ totalLoansOutstanding: 10000, taxPayable: 3375 });
    expect(boxes[480]).toBe(3375);
    expect(boxes[485]).toBeUndefined();
  });

  test("routes a repayment to part 2 up to the last day of the ninth month and to part 3 after it", () => {
    const figures = (date) => withLoans(loans({ repayments: [repayment({ date })] }));
    const lastDay = deriveWith(figures("2026-12-31"), { today: "2028-06-30" }).ct600a;
    expect(lastDay.partTwo).toBeDefined();
    const later = deriveWith(figures("2027-01-01"), { today: "2028-06-30" }).ct600a;
    expect(later.partTwo).toBeUndefined();
    expect(later.partThree).toMatchObject({ total: 2000, relief: 675 });
  });

  test("a period that does not end on a month end takes the same day nine months later", () => {
    const base = { periodStart: "2025-04-01", periodEnd: "2026-03-30" };
    const figures = (date) => ({ ...withLoans(loans({ repayments: [repayment({ date })] })), ...base });
    expect(deriveWith(figures("2026-12-30"), { today: "2028-06-30" }).ct600a.partTwo).toBeDefined();
    expect(deriveWith(figures("2026-12-31"), { today: "2028-06-30" }).ct600a.partThree).toBeDefined();
  });

  test("box 485 is ticked only when part 3 carries relief", () => {
    const { boxes, ct600a } = deriveWith(withLoans(loans({ repayments: [repayment({ date: "2027-02-01" })] })), { today: "2028-06-30" });
    expect(ct600a.partThree.relief).toBe(675);
    expect(boxes[485]).toBe("yes");
  });

  test("relief is never more than the tax on the loans, and A80 stops at 0", () => {
    const { ct600a, boxes } = deriveWith(withLoans(loans({ repayments: [repayment({ repaid: 12000 })] })));
    expect(ct600a.partTwo.relief).toBe(4050);
    expect(ct600a.taxPayable).toBe(0);
    expect(ct600a.totalLoansOutstanding).toBeUndefined();
    expect(boxes[480]).toBe(0);
  });

  test("releases and write-offs count as repayments", () => {
    const { ct600a } = deriveWith(withLoans(loans({ repayments: [repayment({ repaid: 500, releasedOrWrittenOff: 1500 })] })));
    expect(ct600a.partTwo).toMatchObject({ repaid: 500, releasedOrWrittenOff: 1500, total: 2000, relief: 675 });
  });

  test("files at the 33.75% HMRC's online rules accept for a part lent on or after 6 April 2026, with the warning", () => {
    const crossing = withLoans(loans({ loans: [{ name: "Carol Smith", amount: 20000, lentFromRateChange: 8000 }] }), {
      periodStart: "2025-10-01",
      periodEnd: "2026-09-30",
    });
    const { ct600a } = deriveWith(crossing, { today: TODAY });
    expect(ct600a.taxChargeable).toBe(6750);
    expect(ct600a.warnings).toEqual([S455_LATER_RATE_WARNING]);
    expect(ct600a.rates[0].parts.map((part) => [part.amount, part.rate, part.source])).toEqual([
      [12000, 0.3375, "tax-data"],
      [8000, 0.3375, "online-rules"],
    ]);
  });

  test("a period wholly after 5 April 2026 files at 33.75% with the warning", () => {
    const { ct600a } = deriveWith(withLoans(loans(), { periodStart: "2026-04-06", periodEnd: "2027-04-05" }), { today: "2027-06-30" });
    expect(ct600a.taxChargeable).toBe(4050);
    expect(ct600a.warnings).toEqual([S455_LATER_RATE_WARNING]);
  });

  test("a rate the customer enters replaces the derived rate, is recorded as entered and draws no warning", () => {
    const figures = withLoans(loans({ loans: [{ name: "Carol Smith", amount: 20000, rate: 0.3575 }] }), {
      periodStart: "2025-10-01",
      periodEnd: "2026-09-30",
    });
    const { ct600a } = deriveWith(figures);
    expect(ct600a.taxChargeable).toBe(7150);
    expect(ct600a.warnings).toEqual([]);
    expect(ct600a.rates[0].parts).toEqual([{ amount: 20000, rate: 0.3575, source: "customer-entered" }]);
  });

  test("tax data that disagrees with HMRC's rules for a date before 6 April 2026 warns and the rate in the rules is used", () => {
    const taxData = ltdTaxDataForPeriodEnd(TYPED.periodEnd);
    const mismatched = { ...taxData, 2024: { ...taxData[2024], dividend_tax: { ...taxData[2024].dividend_tax, higher_rate: 0.35 } } };
    const { ct600a } = deriveWith(withLoans(loans()), { today: TODAY }, mismatched);
    expect(ct600a.taxChargeable).toBe(4050);
    expect(ct600a.warnings).toEqual(["The tax data and HMRC's rules disagree on the section 455 rate for 2025-04-01"]);
    expect(ct600a.rates[0].parts[0]).toMatchObject({ rate: 0.3375, taxDataRate: 0.35, source: "online-rules" });
  });

  test("a period with no rate in the tax data is refused unless every loan carries its own rate", () => {
    const taxData = ltdTaxDataForPeriodEnd(TYPED.periodEnd);
    const noRate = { ...taxData, 2024: { ...taxData[2024], dividend_tax: undefined } };
    const refusal = refusalOf(withLoans(loans()), { today: TODAY }, noRate);
    expect(deriveWith(withLoans(loans({ loans: [{ ...LOAN, rate: 0.3375 }] })), { today: TODAY }, noRate).ct600a.taxChargeable).toBe(4050);
    expect(refusal).toBeInstanceOf(Ct600RefusedError);
    expect(refusal.message).toMatch(/No section 455 rate is held for the tax year starting 6 April 2024/);
  });

  test("the RIM rates are the dividend upper rate from 6 April 2016 and from 6 April 2022, to 5 April 2026", () => {
    expect(S455_RATES_IN_RIM).toEqual([
      { from: "2016-04-06", rate: 0.325 },
      { from: "2022-04-06", rate: 0.3375 },
    ]);
    expect(S455_RATES_IN_RIM_UNTIL).toBe("2026-04-05");
  });

  test.each([
    ["a name of one character", loans({ loans: [{ name: "C", amount: 100 }] }), /name must be 2 to 56 characters/],
    ["a name of 57 characters", loans({ loans: [{ name: "x".repeat(57), amount: 100 }] }), /name must be 2 to 56 characters/],
    ["an amount of 0", loans({ loans: [{ name: "Carol Smith", amount: 0 }] }), /whole pounds above 0/],
    ["a fractional amount", loans({ loans: [{ name: "Carol Smith", amount: 10.5 }] }), /whole pounds above 0/],
    ["no loans", loans({ loans: [] }), /at least one loan/],
    [
      "no answer to the released before the end question",
      loans({ releasedBeforeEnd: undefined }),
      /repaid, released or written off before/,
    ],
    ["the same participator twice", loans({ loans: [LOAN, { name: "Carol Smith", amount: 5 }] }), /appears twice/],
    [
      "a repayment naming no loan participator",
      loans({ repayments: [repayment({ name: "Pat Lee" })] }),
      /name a participator from the loans/,
    ],
    ["a repayment with no amount", loans({ repayments: [repayment({ repaid: 0 })] }), /enter an amount repaid/],
    [
      "repayments above the loan",
      loans({ repayments: [repayment({ repaid: 7000 }), repayment({ repaid: 6000, date: "2026-07-31" })] }),
      /more than the loan of 12000/,
    ],
    [
      "a part lent after the rate change above the loan",
      loans({ loans: [{ ...LOAN, lentFromRateChange: 13000 }] }),
      /no more than the amount owed/,
    ],
    ["a rate of 100%", loans({ loans: [{ ...LOAN, rate: 1 }] }), /between 0 and 1/],
    ["a rate with five decimals", loans({ loans: [{ ...LOAN, rate: 0.33751 }] }), /no more than 4 decimal places/],
  ])("is a problem to fix for %s", (_label, answers, message) => {
    const problems = validateCt600Figures(withLoans(answers));
    expect(problems.find((entry) => entry.field === "loansToParticipators")?.message).toMatch(message);
    expect(problems.every((entry) => !entry.refusal)).toBe(true);
  });

  test("more than 999 loans or repayments are a problem", () => {
    const many = Array.from({ length: 1000 }, (_, index) => ({ name: `Person ${index}`, amount: 1 }));
    expect(validateCt600Figures(withLoans(loans({ loans: many }))).some((entry) => /At most 999 loans/.test(entry.message))).toBe(true);
  });

  test("loans above the overdrawn balance the book shows are a problem on the book path", () => {
    const problems = validateCt600Figures(withLoans(loans({ loans: [{ ...LOAN, amount: 12001 }] }), { directorsLoanOverdrawn: 12000 }));
    expect(problems.find((entry) => entry.field === "loansToParticipators").message).toMatch(/more than the 12000/);
  });

  test("no loans answer while the book's account is more overdrawn at the end than at the start is a problem", () => {
    const figures = { ...TYPED, directorsLoanOverdrawn: 12000, directorsLoanOpeningOverdrawn: 2000 };
    expect(validateCt600Figures(figures).find((entry) => entry.field === "loansToParticipators").message).toMatch(
      /10000 more overdrawn at the end than at the start, so the company lent in the period/,
    );
    expect(validateCt600Figures({ ...figures, directorsLoanOpeningOverdrawn: 12000 })).toEqual([]);
  });

  test("a repayment on or before the period end is a refusal", () => {
    const refusal = refusalOf(withLoans(loans({ repayments: [repayment({ date: "2026-03-31" })] })));
    expect(refusal).toBeInstanceOf(Ct600RefusedError);
    expect(refusal.message).toMatch(/on or before the end of the period/);
  });

  test("a repayment after today is a refusal", () => {
    const refusal = refusalOf(withLoans(loans({ repayments: [repayment({ date: "2026-11-04" })] })));
    expect(refusal.message).toMatch(/after today/);
  });

  test("a part 3 row whose relief is not due yet is a refusal naming the date it falls due", () => {
    const refusal = refusalOf(withLoans(loans({ repayments: [repayment({ date: "2027-02-01" })] })), { today: "2027-06-30" });
    expect(refusal.message).toBe("Relief on the repayment of 2027-02-01 is due on 2028-01-01. Claim it from HMRC after that date.");
  });

  test("a book's overdrawn balances at both dates are book facts", () => {
    const overdrawn = {
      ...results,
      PubBalSht: { ...results.PubBalSht, E29: -12000 },
      OpenAccounts: { ...results.OpenAccounts, E30: -3000 },
    };
    const figures = ct600FiguresFromResults(overdrawn, { profitAndLoss: { currentYear: PROFIT_AND_LOSS } });
    expect(figures).toMatchObject({ directorsLoanOverdrawn: 12000, directorsLoanOpeningOverdrawn: 3000 });
    expect(figuresFromBook).toMatchObject({ directorsLoanOverdrawn: 0, directorsLoanOpeningOverdrawn: 0 });
  });
});

describe("the capital allowance classes", () => {
  test("full expensing is its own pair of boxes and its own computation lines, not part of box 705", () => {
    const { boxes, computationLines } = derive({
      ...TYPED,
      annualInvestmentAllowance: 0,
      mainPoolAllowances: 1000,
      fullExpensingAllowances: 20000,
      fullExpensingBalancingCharges: 500,
    });
    expect(boxes[688]).toBe(20000);
    expect(boxes[689]).toBe(500);
    expect(boxes[705]).toBe(1000);
    expect(boxes[690]).toBeUndefined();
    expect(computationLines).toMatchObject({
      fullExpensingAllowances: 20000,
      fullExpensingBalancingCharges: 500,
      totalCapitalAllowances: 20500,
    });
    expect(boxes[155]).toBe(computationLines.adjustedProfit);
  });

  test("the special rate allowance and the special rate pool take boxes 693 and 694, and 695 and 700", () => {
    const { boxes, computationLines } = derive({
      ...TYPED,
      annualInvestmentAllowance: 5000,
      mainPoolAllowances: 1000,
      specialRateAllowances: 3000,
      specialRateAllowanceExpenditure: 6000,
      specialRateBalancingCharges: 100,
      specialRatePoolAllowances: 800,
      specialRatePoolAnnualInvestmentAllowance: 2000,
      specialRatePoolBalancingCharges: 50,
    });
    expect(boxes).toMatchObject({ 690: 5000, 693: 3000, 694: 100, 695: 2800, 700: 50, 705: 4000 });
    expect(computationLines).toMatchObject({
      specialRateAllowances: 3000,
      specialRatePoolAllowances: 800,
      totalCapitalAllowances: 5000 + 1000 + 3000 - 100 + 800 - 50,
    });
  });

  test("the information boxes 735, 760 and 775 are emitted and do not change the tax", () => {
    const plain = derive(TYPED);
    const { boxes, computationLines } = derive({
      ...TYPED,
      annualInvestmentAllowanceOutsideTrade: 4000,
      firstYearAllowanceExpenditure: 9000,
      otherMachineryAndPlantExpenditure: 12000,
    });
    expect(boxes).toMatchObject({ 735: 4000, 760: 9000, 775: 12000 });
    expect(computationLines.totalCapitalAllowances).toBe(plain.computationLines.totalCapitalAllowances);
    expect(boxes[440]).toBe(plain.boxes[440]);
  });

  test("leaves every class box out when it is zero", () => {
    const { boxes } = derive(TYPED);
    for (const box of [688, 689, 693, 694, 695, 700, 710, 735, 760, 775]) expect(boxes[box], `box ${box}`).toBeUndefined();
  });

  test("a special rate allowance needs its qualifying expenditure in box 773", () => {
    const problems = validateCt600Figures({ ...TYPED, specialRateAllowances: 3000 });
    expect(problems.find((entry) => entry.field === "specialRateAllowanceExpenditure")?.message).toMatch(/box 773/);
    expect(derive({ ...TYPED, specialRateAllowances: 3000, specialRateAllowanceExpenditure: 6000 }).boxes[773]).toBe(6000);
  });

  test("the annual investment allowance on the special rate pool is no more than the annual investment allowance", () => {
    const problems = validateCt600Figures({ ...TYPED, annualInvestmentAllowance: 100, specialRatePoolAnnualInvestmentAllowance: 200 });
    expect(problems.map((entry) => entry.field)).toContain("specialRatePoolAnnualInvestmentAllowance");
  });

  test.each([
    "fullExpensingAllowances",
    "fullExpensingBalancingCharges",
    "specialRateAllowances",
    "specialRateBalancingCharges",
    "specialRatePoolAllowances",
    "specialRatePoolBalancingCharges",
    "annualInvestmentAllowanceOutsideTrade",
    "firstYearAllowanceExpenditure",
    "specialRateAllowanceExpenditure",
    "otherMachineryAndPlantExpenditure",
  ])("%s must be whole pounds, 0 or more", (field) => {
    expect(validateCt600Figures({ ...TYPED, [field]: -1 }).map((entry) => entry.field)).toContain(field);
    expect(validateCt600Figures({ ...TYPED, [field]: 1.5 }).map((entry) => entry.field)).toContain(field);
  });
});

describe("the figures of one accounting period of a longer period of account", () => {
  test("donations paid in the period are claimed in box 305 while the add-back stays the whole period's", () => {
    const { boxes, computationLines } = derive({ ...TYPED, donations: 1000, donationsPaid: 400 });
    expect(computationLines.donations).toBe(1000);
    expect(boxes[305]).toBe(400);
    expect(boxes[315]).toBe(boxes[300] - 400);
    expect(derive({ ...TYPED, donations: 1000, donationsPaid: 0 }).boxes[305]).toBeUndefined();
  });

  test("a loss carried back from the next accounting period is box 275, with box 280 ticked", () => {
    const base = derive(TYPED).boxes;
    const { boxes, worked } = derive({ ...TYPED, lossCarriedBackFromLaterPeriod: 5000 });
    expect(boxes).toMatchObject({ 275: 5000, 280: "yes", 295: 5000, 300: base[300] - 5000, 315: base[315] - 5000 });
    expect(worked[295].sources).toContain("lossCarriedBackFromLaterPeriod");
    expect(base[280]).toBeUndefined();
  });

  test("a loss carried back from the next period adds to the loss claimed against this period's total profits", () => {
    const figures = {
      ...TYPED,
      profitAndLoss: { current: { ...PROFIT_AND_LOSS, profitBeforeTax: 1000, operatingProfit: 660 } },
      nonTradingLoanRelationshipCredits: 340,
      depreciation: 0,
      amortisation: 0,
      entertaining: 0,
      annualInvestmentAllowance: 0,
      mainPoolAllowances: 0,
    };
    const base = derive(figures).boxes;
    expect(base[235]).toBe(1000);
    expect(() => derive({ ...figures, lossCarriedBackFromLaterPeriod: 1001 })).toThrow(
      /more than the profits this period's other claims leave/,
    );
    expect(derive({ ...figures, lossCarriedBackFromLaterPeriod: 1000 }).boxes).toMatchObject({ 275: 1000, 280: "yes", 315: 0 });
  });

  test("the computation lines of a return in a period of account carry the apportionment", () => {
    const periodOfAccount = {
      periodStart: "2025-01-01",
      periodEnd: "2026-03-31",
      days: 455,
      apportioned: { turnover: 200549, nonTradingLoanRelationshipCredits: 802, adjustedProfitBeforeCapitalAllowances: 101879 },
    };
    const figures = {
      ...TYPED,
      periodStart: "2025-01-01",
      periodEnd: "2025-12-31",
      profitAndLoss: { current: { ...PROFIT_AND_LOSS, turnover: 250000, profitBeforeTax: 120000 } },
      nonTradingLoanRelationshipCredits: 1000,
      depreciation: 6000,
      donations: 2000,
      amortisation: 0,
      entertaining: 0,
      annualInvestmentAllowance: 12000,
      mainPoolAllowances: 1800,
      periodOfAccount,
    };
    const lines = computationLinesFromFigures(figures);
    expect(lines).toMatchObject({
      adjustedProfitBeforeAccountingPeriodAdjustments: 127000,
      timeApportionment: -25121,
      adjustedProfitBeforeCapitalAllowances: 101879,
      adjustedProfit: 88079,
    });
    expect(computationLinesFromFigures({ ...figures, periodOfAccount: undefined }).timeApportionment).toBeUndefined();
  });

  test("a return longer than 12 months that was not split is refused", () => {
    expect(() => derive({ ...TYPED, periodEnd: "2026-03-31", periodStart: "2025-01-01" })).toThrow(/longer than 12 months/);
  });
});
