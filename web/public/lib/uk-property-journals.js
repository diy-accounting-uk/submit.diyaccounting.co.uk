// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/uk-property-journals.js
// The year-end adjustments of a UK property business, from the journal lines of its DIYA-GL book. HMRC
// asks that the records change before an adjustment is sent, so each adjustment is the sum of the
// year's journals on the accounts that feed one of HMRC's fields. The quarterly figures take no
// journal line (deriveUkPropertyPeriod reads the sales and the purchases), so none counts twice.

const PROPERTY_FIELD = "diya-gl:ukPropertyField";
const OPENING_BALANCE_PREFIX = "OB-";

// The names of the period summary that the Business Source Adjustable Summary calls something else.
const ADJUSTMENT_NAMES = { "income.periodAmount": "income.totalRentsReceived", "income.otherIncome": "income.otherPropertyIncome" };

export const ADJUSTMENT_FIELDS = [
  "income.totalRentsReceived",
  "income.premiumsOfLeaseGrant",
  "income.reversePremiums",
  "income.otherPropertyIncome",
  "expenses.consolidatedExpenses",
  "expenses.premisesRunningCosts",
  "expenses.repairsAndMaintenance",
  "expenses.financialCosts",
  "expenses.professionalFees",
  "expenses.costOfServices",
  "expenses.residentialFinancialCost",
  "expenses.other",
  "expenses.travelCosts",
];

// HMRC takes no adjustment of the residential finance costs from this tax year.
const RESIDENTIAL_COST = "expenses.residentialFinancialCost";
const FIRST_YEAR_WITHOUT_RESIDENTIAL_COST = "2026-27";

const isAdjustable = (name, taxYear) =>
  ADJUSTMENT_FIELDS.includes(name) && !(name === RESIDENTIAL_COST && taxYear >= FIRST_YEAR_WITHOUT_RESIDENTIAL_COST);

function propertyFieldsOf(book) {
  const accounts = Object.values(book.accounts ?? {}).flatMap((chart) => Object.entries(chart));
  return new Map(accounts.filter(([, account]) => account[PROPERTY_FIELD]).map(([id, account]) => [id, account[PROPERTY_FIELD]]));
}

const isPosted = (line) => (line.postingStatus ?? "posted") === "posted";
const isYearEndJournal = (line) =>
  line.sourceJournalID === "journal" && isPosted(line) && !String(line.documentReference ?? "").startsWith(OPENING_BALANCE_PREFIX);

// A credit adds to income and a debit adds to an expense.
function penceOf(field, { amount, debitCreditCode }) {
  const pence = Math.round(Number(amount) * 100);
  const adds = field.startsWith("income.") ? "C" : "D";
  return debitCreditCode === adds ? pence : -pence;
}

/**
 * @param {object} book
 * @param {object[]} lines
 * @param {{periodStart: string, periodEnd: string, taxYear: string}} period - both ends inclusive, as YYYY-MM-DD, and the
 *   tax year of the summary, as 2025-26
 * @returns {{adjustments: Object<string, number>, notAdjustable: string[]}} the adjustments by HMRC's dotted
 *   name, with the ones that come to nil left out, and the fields with a journal that the summary does not take
 */
export function adjustmentsFromJournals(book, lines, { periodStart, periodEnd, taxYear }) {
  const fields = propertyFieldsOf(book);
  const totals = new Map();
  const notAdjustable = new Set();
  for (const line of lines.filter(isYearEndJournal)) {
    const field = fields.get(String(line.accountMainID));
    const day = String(line.postingDate).slice(0, 10);
    if (!field || day < periodStart || day > periodEnd) continue;
    const name = ADJUSTMENT_NAMES[field] ?? field;
    if (isAdjustable(name, taxYear)) totals.set(name, (totals.get(name) ?? 0) + penceOf(field, line));
    else notAdjustable.add(field);
  }
  const changed = ADJUSTMENT_FIELDS.filter((name) => totals.get(name));
  return { adjustments: Object.fromEntries(changed.map((name) => [name, totals.get(name) / 100])), notAdjustable: [...notAdjustable] };
}
