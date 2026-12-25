// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/selfEmploymentAdjustments.js
// The adjustments that a sole trader makes to HMRC's year-end summary, from the journal lines of the year in their
// DIYA-GL book. The quarterly updates read the sales, purchases and bank lines and no journal line, so what the
// journals add to an account in the year is what the summary lacks. Pure, so the browser's books bundle runs it.

import { accountOfLongCode } from "@diy-accounting-uk/diya-gl/dist/app/lib/account-codes.js";
import {
  SE_PURCHASE_CODE_MAP,
  TAXI_PURCHASE_CODE_MAP,
  bstPurchaseCodeMapOf,
} from "@diy-accounting-uk/diya-gl/dist/app/lib/scenario-extractor.js";
import { isInYearJournalLine } from "@diy-accounting-uk/diya-gl/dist/app/lib/journal-accounts.js";
import { isPosted } from "@diy-accounting-uk/diya-gl/dist/app/lib/posting-status.js";
import { loadTaxDataForBook, productOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";

// HMRC's field for each code letter of a product's purchase accounts, as the quarterly update files them. A fixed asset
// purchase has no letter here: its cost reaches HMRC as an allowance.
const EXPENSE_FIELDS = {
  se: {
    s: "costOfGoods",
    o: "costOfGoods",
    c: "paymentsToSubcontractors",
    w: "wagesAndStaffCosts",
    p: "premisesRunningCosts",
    m: "maintenanceCosts",
    g: "adminCosts",
    v: "carVanTravelExpenses",
    h: "carVanTravelExpenses",
    a: "advertisingCosts",
    e: "advertisingCosts",
    l: "professionalFees",
    y: "otherExpenses",
  },
  bst: {
    s: "costOfGoods",
    d: "costOfGoods",
    e: "wagesAndStaffCosts",
    p: "premisesRunningCosts",
    r: "maintenanceCosts",
    g: "adminCosts",
    m: "carVanTravelExpenses",
    t: "carVanTravelExpenses",
    a: "advertisingCosts",
    l: "professionalFees",
    b: "irrecoverableDebts",
    i: "interestOnBankOtherLoans",
    o: "otherExpenses",
  },
  taxi: {
    d: "carVanTravelExpenses",
    h: "carVanTravelExpenses",
    r: "carVanTravelExpenses",
    t: "carVanTravelExpenses",
    e: "wagesAndStaffCosts",
    p: "premisesRunningCosts",
    g: "adminCosts",
    a: "advertisingCosts",
    l: "professionalFees",
    i: "interestOnBankOtherLoans",
    b: "financeCharges",
    o: "otherExpenses",
  },
};
// The letters of a Basic Sole Trader book go by the chart that it is kept on.
const PURCHASE_CODES = { se: () => SE_PURCHASE_CODE_MAP, bst: bstPurchaseCodeMapOf, taxi: () => TAXI_PURCHASE_CODE_MAP };

const accountsOf = (chart, ...longCodes) => longCodes.map((longCode) => accountOfLongCode(chart, longCode));
const PRODUCT_SALES = ["sales-product-a", "sales-product-b", "sales-product-c", "other-income"];
const TURNOVER_ACCOUNTS = {
  se: accountsOf("se", ...PRODUCT_SALES),
  // A Basic Sole Trader book can be kept on the Taxi Driver chart, which names its first two sales accounts otherwise.
  bst: [
    ...accountsOf("bst", ...PRODUCT_SALES, "investment-grants-received", "bad-debts-written-off"),
    ...accountsOf("taxi", "fares", "other-business-income"),
  ],
  taxi: accountsOf("taxi", "fares"),
};
const BAD_DEBT_ACCOUNTS = { se: accountsOf("se", "bad-debts-written-off") };
// The code map puts loan interest with the professional fees, as the workbook does. The update files it as interest.
const LOAN_INTEREST_ACCOUNTS = { se: accountsOf("se", "interest-payable") };
// The Basic Sole Trader workbook has one column for bank charges and interest. The update has a field for each.
const BANK_CHARGE_ACCOUNTS = { bst: accountsOf("taxi", "bank-charges") };

/**
 * HMRC's field for an account of a sole trader's book, or undefined for an account that reaches no field of the summary.
 * @param {Object} book
 * @param {string} account - its long code, as every book has it once it is read
 * @returns {{group: "income"|"expenses", field: string}|undefined}
 */
export function summaryFieldOf(book, account) {
  const product = productOf(book);
  if (TURNOVER_ACCOUNTS[product].includes(account)) return { group: "income", field: "turnover" };
  if (BAD_DEBT_ACCOUNTS[product]?.includes(account)) return { group: "expenses", field: "irrecoverableDebts" };
  if (LOAN_INTEREST_ACCOUNTS[product]?.includes(account)) return { group: "expenses", field: "interestOnBankOtherLoans" };
  if (BANK_CHARGE_ACCOUNTS[product]?.includes(account)) return { group: "expenses", field: "financeCharges" };
  const field = EXPENSE_FIELDS[product][PURCHASE_CODES[product](book)[account]];
  return field && { group: "expenses", field };
}

const pence = (amount) => Math.round(Number(amount) * 100);

/**
 * What the book's journal lines of the year add to each field of HMRC's year-end summary. A figure is above nil when the
 * journals make the income or the expense larger, and below nil when they make it smaller, which is how HMRC takes an
 * adjustment. A book that sends one total of expenses adjusts that total.
 * @param {Object} book
 * @param {Array} lines
 * @returns {Promise<{taxYear: string, income: Object<string, number>, expenses: Object<string, number>, journals: number}>}
 */
export async function selfEmploymentAdjustmentsFromBook(book, lines) {
  const product = productOf(book);
  if (!EXPENSE_FIELDS[product]) throw new Error("The book is not a sole trader's book, so it holds no self-employment adjustments");
  const taxYear = (await loadTaxDataForBook(book)).tax_year.label;
  const totals = { income: {}, expenses: {} };
  const references = new Set();
  for (const line of lines) {
    if (!isInYearJournalLine(line) || !isPosted(line)) continue;
    const place = summaryFieldOf(book, String(line.accountMainID));
    if (!place) continue;
    const field =
      place.group === "expenses" && book.tax?.selfEmployment?.consolidatedExpenses === true ? "consolidatedExpenses" : place.field;
    const enlarges = line.debitCreditCode === (place.group === "income" ? "C" : "D");
    totals[place.group][field] = (totals[place.group][field] ?? 0) + (enlarges ? 1 : -1) * pence(line.amount);
    references.add(line.documentReference);
  }
  const inPounds = (group) =>
    Object.fromEntries(
      Object.entries(group)
        .filter(([, amount]) => amount !== 0)
        .map(([field, amount]) => [field, amount / 100]),
    );
  return { taxYear, income: inPounds(totals.income), expenses: inPounds(totals.expenses), journals: references.size };
}
