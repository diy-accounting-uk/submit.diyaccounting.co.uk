// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/smallCompanyAccountsFromResults.js
//
// The figures a small company's FRS 102 section 1A filing takes from a loaded Company book's
// calculated results: the full profit and loss account (PubP&L), the balance sheet sub-lines
// (the engine's accountsFacts for PubBalSht), the tangible fixed asset note (PubNotes) and the
// directors. The prior-year balance
// sheet comes from the book's opening balance. The engine publishes no prior-year profit and loss
// account (its comparative cells are 0), so none is derived here. The module has no fs, so the
// browser's books bundle runs it too.

import { smallCompanyProfitAndLossFromPublishedAccount } from "./ct600Figures.js";
import { accountsFacts } from "@diy-accounting-uk/diya-gl/dist/app/lib/accounts-facts.js";
import { directorsAdvancesFrom, factValues, refuseLinesNotFiledFromABook } from "./microEntityAccountsFromResults.js";

const BALANCE_TOLERANCE = 0.005;

// PubNotes columns B to F hold land, plant, fixtures, computer and motor, in that order.
const NOTE_COLUMN_OF_CLASS = {
  landBuildings: "B",
  plantMachinery: "C",
  furnitureFittings: "D",
  computerEquipment: "E",
  motorVehicles: "F",
};

const NOTE_ROW_OF_FIELD = {
  costAtStart: 8,
  additions: 9,
  disposals: 10,
  depreciationAtStart: 14,
  depreciationCharge: 15,
  depreciationOnDisposals: 16,
};

function isoDate(value) {
  if (value === undefined || value === null) return null;
  return new Date(value).toISOString().slice(0, 10);
}

function dayBefore(isoDay) {
  return new Date(new Date(isoDay).getTime() - 86_400_000).toISOString().slice(0, 10);
}

function pence(value) {
  return Math.round(value * 100) / 100;
}

function sumValues(object) {
  return Object.values(object || {}).reduce((total, value) => total + (value || 0), 0);
}

const SUB_LINES = [
  "fixedAssets",
  "stocks",
  "debtors",
  "tradeDebtors",
  "otherDebtors",
  "amountsOwedByDirectors",
  "cashAtBank",
  "bankLoansOverdrafts",
  "tradeCreditors",
  "corporationTax",
  "taxationSocialSecurity",
  "otherCreditors",
  "creditorsAfterOneYear",
  "amountsOwedToDirectors",
  "calledUpShareCapital",
  "profitAndLossAccount",
  "capitalAndReserves",
  "prepayments",
  "accruals",
];

// Prepayments (1350) sit inside debtors and accruals (2350) inside the creditors due within one
// year (Schedule 1 Section B notes (6) and (7)); a year shows each when either year carries it.
const ACCRUAL_LINES = ["prepayments", "accruals"];

/**
 * The balance sheet sub-lines, unrounded, from the engine's accountsFacts for its published
 * balance sheet. Refuses a sheet whose net assets (F33) do not equal shareholders' funds (F39),
 * and a sheet carrying a line the book paths do not file yet.
 * @param {Object} sheet - results.PubBalSht
 */
export function smallCompanyLinesFromPublishedBalanceSheet(sheet) {
  if (!sheet)
    throw new Error("The book's product carries no published balance sheet; only a Company (ltd) book answers small company accounts");
  const netAssets = sheet.F33 ?? 0;
  const shareholdersFunds = sheet.F39 ?? 0;
  if (Math.abs(netAssets - shareholdersFunds) > BALANCE_TOLERANCE) {
    throw new Error(
      `The published balance sheet does not balance: net assets ${pence(netAssets)} against shareholders' funds ${pence(shareholdersFunds)} ` +
        `(a difference of ${pence(netAssets - shareholdersFunds)})`,
    );
  }
  refuseLinesNotFiledFromABook(sheet);
  // The balance sheet lines of accountsFacts read the balance sheet alone.
  return factValues(accountsFacts({ "PubBalSht": sheet, "PubP&L": {} }).frs102, SUB_LINES);
}

/**
 * The balance sheet sub-lines, unrounded, from the book's opening balance. Refuses an opening
 * balance whose assets do not equal its liabilities and equity.
 * @param {Object} opening - scenario.opening_balance, snake_case keys
 */
export function smallCompanyLinesFromOpeningBalance(opening = {}) {
  const at = (key) => opening[key] || 0;
  const fixedAssets = sumValues(opening.fixed_asset_cost) - sumValues(opening.fixed_asset_depreciation);
  const stocks = at("stock");
  const tradeDebtors = at("trade_debtors");
  const otherDebtors = at("long_term_debtors");
  const amountsOwedByDirectors = Math.max(0, -at("directors_loan"));
  const prepayments = at("prepayments_accrued_income");
  const debtors = tradeDebtors + otherDebtors + amountsOwedByDirectors + prepayments;
  const statementAccounts = at("current_account") + at("savings_account") + at("credit_card");
  const bankLoansOverdrafts = statementAccounts < 0 ? -statementAccounts : 0;
  const cashAtBank = (statementAccounts < 0 ? 0 : statementAccounts) + at("cash");
  const tradeCreditors = at("trade_creditors");
  const corporationTax = at("corporation_tax");
  const taxationSocialSecurity = at("paye_due") + at("vat_due") + at("cis_due");
  const otherCreditors = at("net_wages_due") + at("wage_deductions_due") + at("dividends_due");
  const accruals = at("accruals_deferred_income");
  const amountsOwedToDirectors = Math.max(0, at("directors_loan"));
  const creditorsAfterOneYear = amountsOwedToDirectors + at("long_term_creditors");
  const calledUpShareCapital = at("share_capital");
  const profitAndLossAccount = at("retained_earnings") + at("capital_reserves");
  const capitalAndReserves = calledUpShareCapital + profitAndLossAccount;
  const netAssets =
    fixedAssets +
    stocks +
    debtors +
    cashAtBank -
    bankLoansOverdrafts -
    tradeCreditors -
    corporationTax -
    taxationSocialSecurity -
    otherCreditors -
    accruals -
    creditorsAfterOneYear;
  if (Math.abs(netAssets - capitalAndReserves) > BALANCE_TOLERANCE) {
    throw new Error(
      `The opening balance sheet does not balance: net assets ${pence(netAssets)} against capital and reserves ${pence(capitalAndReserves)} ` +
        `(a difference of ${pence(netAssets - capitalAndReserves)})`,
    );
  }
  return {
    fixedAssets,
    stocks,
    debtors,
    tradeDebtors,
    otherDebtors,
    amountsOwedByDirectors,
    cashAtBank,
    bankLoansOverdrafts,
    tradeCreditors,
    corporationTax,
    taxationSocialSecurity,
    otherCreditors,
    creditorsAfterOneYear,
    amountsOwedToDirectors,
    calledUpShareCapital,
    profitAndLossAccount,
    capitalAndReserves,
    ...(prepayments ? { prepayments } : {}),
    ...(accruals ? { accruals } : {}),
  };
}

/**
 * Whole pounds with the filing's identity intact: every sub-line and share capital is rounded,
 * capital and reserves is derived from them, and the profit and loss account is the remainder.
 */
export function roundSmallCompanyBalanceSheet(lines) {
  const fixedAssets = Math.round(lines.fixedAssets);
  const stocks = Math.round(lines.stocks);
  const debtors = Math.round(lines.debtors);
  const cashAtBank = Math.round(lines.cashAtBank);
  const bankLoansOverdrafts = Math.round(lines.bankLoansOverdrafts);
  const tradeCreditors = Math.round(lines.tradeCreditors);
  const corporationTax = Math.round(lines.corporationTax);
  const taxationSocialSecurity = Math.round(lines.taxationSocialSecurity);
  const otherCreditors = Math.round(lines.otherCreditors);
  const creditorsAfterOneYear = Math.round(lines.creditorsAfterOneYear);
  const accruals = Math.round(lines.accruals ?? 0);
  // The debtors split adds up to the rounded debtors, and the directors' loan stays within the creditors it splits.
  const otherDebtors = Math.round(lines.otherDebtors ?? 0);
  const amountsOwedByDirectors = Math.round(lines.amountsOwedByDirectors ?? 0);
  const prepayments = Math.round(lines.prepayments ?? 0);
  const tradeDebtors = debtors - otherDebtors - amountsOwedByDirectors - prepayments;
  const amountsOwedToDirectors = Math.min(Math.round(lines.amountsOwedToDirectors ?? 0), creditorsAfterOneYear);
  const calledUpShareCapital = Math.round(lines.calledUpShareCapital);
  const capitalAndReserves =
    fixedAssets +
    stocks +
    debtors +
    cashAtBank -
    bankLoansOverdrafts -
    tradeCreditors -
    corporationTax -
    taxationSocialSecurity -
    otherCreditors -
    accruals -
    creditorsAfterOneYear;
  return {
    fixedAssets,
    stocks,
    debtors,
    tradeDebtors,
    otherDebtors,
    amountsOwedByDirectors,
    cashAtBank,
    bankLoansOverdrafts,
    tradeCreditors,
    corporationTax,
    taxationSocialSecurity,
    otherCreditors,
    creditorsAfterOneYear,
    amountsOwedToDirectors,
    calledUpShareCapital,
    profitAndLossAccount: capitalAndReserves - calledUpShareCapital,
    capitalAndReserves,
    ...(lines.prepayments === undefined ? {} : { prepayments }),
    ...(lines.accruals === undefined ? {} : { accruals }),
  };
}

// The lines to the penny, leaving out prepayments or accruals the balance sheet does not show.
function penceLines(lines, shown) {
  return Object.fromEntries(
    Object.entries(lines)
      .filter(([key]) => !ACCRUAL_LINES.includes(key) || key in shown)
      .map(([key, value]) => [key, pence(value)]),
  );
}

/**
 * The two years' rounded balance sheets, keeping prepayments or accruals in both years when
 * either year carries it and dropping it from both when neither does.
 */
function withAccrualLinesBothYearsShow(currentYear, priorYear) {
  const years = [{ ...currentYear }, { ...priorYear }];
  for (const line of ACCRUAL_LINES) {
    const shown = years.some((year) => (year[line] ?? 0) !== 0);
    for (const year of years) {
      if (shown) year[line] = year[line] ?? 0;
      else delete year[line];
    }
  }
  return { currentYear: years[0], priorYear: years[1] };
}

/**
 * The tangible fixed asset note, per asset class that holds anything, from the engine's published
 * notes, in whole pounds with each class's closing net book value rounded from its own movements.
 * @param {Object} sheet - results.PubNotes
 */
function fixedAssetNoteFromPublishedNotes(sheet) {
  const note = {};
  for (const className of Object.keys(NOTE_COLUMN_OF_CLASS)) {
    const column = NOTE_COLUMN_OF_CLASS[className];
    const figures = {};
    for (const [field, row] of Object.entries(NOTE_ROW_OF_FIELD)) figures[field] = Math.round(sheet?.[`${column}${row}`] ?? 0);
    if (Object.values(figures).some((value) => value !== 0)) note[className] = figures;
  }
  return note;
}

// The monthly profit and loss cell of the book's bank interest paid: bank code J's payments, which
// the trial balance holds on row 82 and the published account counts in administrative expenses.
const BANK_INTEREST_PAID_CELL = "B35";

/**
 * The Format 1 profit and loss lines, in whole pounds, from the published account: its grants
 * (PubP&L F8) leave turnover for other operating income, and its bank interest paid (MnthP&L B35)
 * leaves administrative expenses for interest payable, so operating profit rises by the interest
 * and profit before tax stays as published. The book holds no distribution costs apart.
 * @param {Object} results - calculatedResultsFor output with MnthP&L and PubP&L
 */
export function smallCompanyFormat1ProfitAndLossFromResults(results) {
  const published = smallCompanyProfitAndLossFromPublishedAccount(results["PubP&L"]);
  const otherOperatingIncome = Math.round(results["PubP&L"].F8 ?? 0) || 0;
  const interestPayable = Math.round(results["MnthP&L"]?.[BANK_INTEREST_PAID_CELL] ?? 0) || 0;
  const turnover = published.turnover - otherOperatingIncome;
  const grossProfit = turnover - published.costOfSales;
  const administrativeExpenses = published.administrativeExpenses - interestPayable;
  const operatingProfit = grossProfit - administrativeExpenses + otherOperatingIncome;
  return {
    ...published,
    turnover,
    grossProfit,
    distributionCosts: 0,
    administrativeExpenses,
    otherOperatingIncome,
    operatingProfit,
    interestReceivable: published.profitBeforeTax - operatingProfit + interestPayable,
    interestPayable,
  };
}

/**
 * The Format 2 profit and loss lines (by nature), in whole pounds, from the engine's monthly and
 * published profit and loss sheets. Turnover, operating profit, profit before tax and tax are
 * rounded from the published figures; the cost lines are rounded from the monthly sheet and the
 * remaining operating expenses line takes the rounding, so every identity holds to the pound. The
 * book's stock movement sits inside raw materials, so the change in stocks and own work capitalised
 * are 0. Its grants (PubP&L F8) are other operating income and leave turnover, and its bank
 * interest paid (MnthP&L B35) is interest payable and leaves the other operating expenses, with
 * operating profit raised by it; loan interest the Company chart codes to legal and professional
 * fees stays in the operating expenses.
 * @param {Object} results - calculatedResultsFor output with MnthP&L and PubP&L
 */
export function smallCompanyFormat2ProfitAndLossFromResults(results) {
  const published = results["PubP&L"];
  const monthly = results["MnthP&L"];
  if (!published || !monthly)
    throw new Error(
      "The book's product carries no published profit and loss account; only a Company (ltd) book answers small company accounts",
    );
  const at = (cell) => monthly[cell] ?? 0;
  const otherOperatingIncome = Math.round(published.F8 ?? 0) || 0;
  const turnover = Math.round(published.F9 ?? 0) - otherOperatingIncome;
  const interestPayable = Math.round(at(BANK_INTEREST_PAID_CELL)) || 0;
  const rawMaterialsConsumables = Math.round(at("B11"));
  const otherExternalCharges = Math.round(at("B12") + at("B13"));
  const staffCosts = Math.round(at("B18") + at("B19") + at("B20"));
  const depreciation = Math.round(at("B38") + at("B40"));
  const operatingProfit = Math.round(published.F46 ?? 0) + interestPayable;
  const profitBeforeTax = Math.round(published.F49 ?? 0);
  const tax = Math.round(published.F50 ?? 0);
  const otherOperatingExpenses =
    turnover + otherOperatingIncome - operatingProfit - rawMaterialsConsumables - otherExternalCharges - staffCosts - depreciation;
  return {
    turnover,
    changeInStocks: 0,
    ownWorkCapitalised: 0,
    otherOperatingIncome,
    rawMaterialsConsumables,
    otherExternalCharges,
    staffCosts,
    depreciation,
    otherOperatingExpenses,
    operatingProfit,
    interestReceivable: profitBeforeTax - operatingProfit + interestPayable,
    interestPayable,
    profitBeforeTax,
    tax,
    profit: profitBeforeTax - tax,
  };
}

/**
 * The Schedule 1 notes the book's registers answer: the debts secured by the charges register,
 * against the bank overdraft and the creditors due after more than one year less the directors'
 * loans, because a registered charge secures the company's bank borrowing and a director's loan
 * carries none; and the dividends the board declared in the period from the dividends register,
 * with the part unpaid at the period end from the dividends creditor's closing balance.
 * @param {Object} book
 * @param {Object} currentYear - the rounded current balance sheet
 * @param {string} periodStart
 * @param {string} periodEnd
 */
export function scheduleOneNotesFromRegisters(book, currentYear, periodStart, periodEnd, { dividendsDueAtPeriodEnd = 0 } = {}) {
  const notes = {};
  const pageNotes = [];
  const charges = (book.charges ?? []).filter((charge) => charge?.description);
  if (charges.length > 0) {
    const security = charges
      .map((charge) =>
        charge.holder ? `A charge over ${charge.description} held by ${charge.holder}.` : `A charge over ${charge.description}.`,
      )
      .join(" ");
    // A registered charge, often a debenture, secures the company's bank borrowing: the overdraft
    // within one year, and the loans after one year, which are the creditors after one year less
    // the directors' loans when the book shows no bank loan apart.
    const afterOneYear = currentYear.bankLoansAfterOneYear
      ? { line: "bankLoansAfterOneYear", amount: currentYear.bankLoansAfterOneYear }
      : {
          line: "creditorsAfterOneYear",
          amount: Math.max(0, (currentYear.creditorsAfterOneYear ?? 0) - (currentYear.amountsOwedToDirectors ?? 0)),
        };
    const securedDebts = [{ line: "bankLoansOverdrafts", amount: currentYear.bankLoansOverdrafts ?? 0 }, afterOneYear]
      .filter((debt) => debt.amount > 0)
      .map((debt) => ({ ...debt, security }));
    if (securedDebts.length > 0) {
      notes.securedDebts = securedDebts;
      pageNotes.push(
        "The secured debts note takes its charges from the book's register of charges, and puts them against the bank overdraft and the creditors due after more than one year less the directors' loans; confirm each line and amount.",
      );
    } else {
      pageNotes.push(
        "The book registers a charge but shows no bank overdraft or creditor due after more than one year, so the secured debts note is left to you.",
      );
    }
  }
  const declaredInPeriod = (book.dividends ?? []).filter((dividend) => {
    const day = isoDate(dividend?.declaredDate ?? dividend?.boardMeetingDate);
    return day && day >= periodStart && day <= periodEnd;
  });
  const declared = Math.round(declaredInPeriod.reduce((total, dividend) => total + (dividend.amount || 0), 0));
  if (declared > 0) {
    // The register holds no payment date: the bank pays a dividend under code DV, against the
    // dividends creditor, so the part unpaid at the period end is that creditor's closing balance,
    // at most what the period declared.
    const unpaidAtPeriodEnd = Math.min(declared, Math.max(0, Math.round(dividendsDueAtPeriodEnd)));
    notes.dividends = { declared, ...(unpaidAtPeriodEnd > 0 ? { unpaidAtPeriodEnd } : {}) };
    pageNotes.push(
      "The dividends note takes the dividends declared in the period from the book's dividends register, and the part not yet paid at the balance sheet date from the dividends the bank has not paid (code DV); confirm both.",
    );
  }
  return { notes, pageNotes };
}

/**
 * The figures a small company accounts filing takes, from a loaded Company book and its
 * calculated results. Pure, so the browser's books bundle runs it too.
 * @param {Object} book
 * @param {Object} results - calculatedResultsFor output
 * @param {Object} scenario - diyaGlToScenario output
 * @param {Object} [options]
 * @param {Object} [options.priorYearProfitAndLoss]
 * @param {boolean} [options.requireDirectorsNote] - true (the default) throws when the book owes the company a director's loan and names no director; false leaves the note out
 */
export function smallCompanyAccountsFromResults(book, results, scenario, { priorYearProfitAndLoss, requireDirectorsNote = true } = {}) {
  const info = book.documentInfo ?? {};
  const entity = book.entityInformation ?? {};
  const periodStart = isoDate(info.periodCoveredStart);
  const periodEnd = isoDate(info.periodCoveredEnd);
  if (!periodStart || !periodEnd) throw new Error("The book's documentInfo carries no periodCoveredStart and periodCoveredEnd");

  const current = smallCompanyLinesFromPublishedBalanceSheet(results.PubBalSht);
  refuseLinesNotFiledFromABook({}, scenario.opening_balance);
  const prior = smallCompanyLinesFromOpeningBalance(scenario.opening_balance);
  const { currentYear, priorYear } = withAccrualLinesBothYearsShow(
    roundSmallCompanyBalanceSheet(current),
    roundSmallCompanyBalanceSheet(prior),
  );
  const profitAndLoss = smallCompanyFormat1ProfitAndLossFromResults(results);
  const fixedAssetNote = fixedAssetNoteFromPublishedNotes(results.PubNotes);

  const scheduleOne = scheduleOneNotesFromRegisters(book, currentYear, periodStart, periodEnd, {
    dividendsDueAtPeriodEnd: -(results.TrialBalance?.EJ31 ?? 0),
  });
  const capitalReserve = scenario.opening_balance?.capital_reserves || 0;
  const notes = [
    "Whole pounds: capital and reserves is derived from the rounded sub-lines, and the profit and loss account is the remainder after share capital.",
    "The interest line is profit before tax less operating profit, so every profit and loss subtotal holds after rounding.",
    "Other operating income is the book's grants received, out of turnover, and interest payable its bank interest paid, out of administrative expenses. Distribution costs are 0: the book holds its selling and delivery costs, and any loan interest coded to legal and professional fees, in administrative expenses. Move an amount onto its own line when the company shows it apart.",
    "The average number of employees is the count of the book's employees table; confirm it before filing.",
    priorYearProfitAndLoss
      ? "The prior year's profit and loss account is the one supplied with the request; the book publishes none."
      : "The book publishes no prior-year profit and loss account: supply the comparatives when the company has them, or leave them out.",
    "The principal activity and the accounting policies text are typed on the page; the book holds neither.",
  ];
  if (currentYear.amountsOwedByDirectors > 0 || priorYear.amountsOwedByDirectors > 0)
    notes.push(
      "The director's loan account is overdrawn, so it is a debtor. Add the interest rate and the main conditions of the advance to the advances to directors note; the book holds neither.",
    );
  if (capitalReserve)
    notes.push(
      `A capital reserve of ${pence(capitalReserve)} is folded into the profit and loss account; the sub-line set has no other reserve line.`,
    );

  notes.push(...scheduleOne.pageNotes);

  return {
    companyNumber: entity["diya-gl:companyNumber"] ?? null,
    companyName: entity.organizationIdentifier ?? null,
    periodStart,
    periodEnd,
    priorBalanceSheetDate: dayBefore(periodStart),
    averageNumberOfEmployees: (book.employees ?? []).length,
    directors: (book.directors ?? []).map((director) => director.name).filter(Boolean),
    directorName: book.directors?.[0]?.name ?? null,
    ...directorsAdvancesFrom(currentYear, priorYear, book.directors?.[0]?.name, { requireNote: requireDirectorsNote }),
    profitAndLoss: { currentYear: profitAndLoss, ...(priorYearProfitAndLoss ? { priorYear: priorYearProfitAndLoss } : {}) },
    profitAndLossFormat2: { currentYear: smallCompanyFormat2ProfitAndLossFromResults(results) },
    balanceSheet: { currentYear, priorYear },
    fixedAssetNote,
    ...scheduleOne.notes,
    derivation: {
      currentYear: { sheet: "PubBalSht", lines: penceLines(current, currentYear) },
      priorYear: { sheet: "OpenAccounts", lines: penceLines(prior, priorYear) },
    },
    notes,
  };
}
