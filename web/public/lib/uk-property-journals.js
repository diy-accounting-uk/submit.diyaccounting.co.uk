// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/uk-property-journals.js
// The year-end adjustments of a UK property business, from the journal lines of its DIYA-GL book. HMRC
// asks that the records change before an adjustment is sent, so each adjustment is the sum of the
// year's journals on the accounts that feed one of HMRC's fields. The quarterly and the annual
// derivations read the sales and the purchases and no journal line, so none counts twice; a journal on
// an account of the annual submission, such as private use, goes there.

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

function propertyFieldsOf(book) {
  const accounts = Object.values(book.accounts ?? {}).flatMap((chart) => Object.entries(chart));
  return new Map(accounts.filter(([, account]) => account[PROPERTY_FIELD]).map(([id, account]) => [id, account[PROPERTY_FIELD]]));
}

const isPosted = (line) => (line.postingStatus ?? "posted") === "posted";
const isYearEndJournal = (line) =>
  line.sourceJournalID === "journal" && isPosted(line) && !String(line.documentReference ?? "").startsWith(OPENING_BALANCE_PREFIX);

const UK_ANNUAL_FIELD = /^(adjustments|allowances)\./;
// HMRC takes no adjustment of the residential finance costs from this tax year.
const RESIDENTIAL_FINANCE = "expenses.residentialFinancialCost";
const FIRST_YEAR_WITHOUT_RESIDENTIAL_FINANCE = "2026-27";
const ONE_TOTAL = "expenses.consolidatedExpenses";

// A credit adds to income and to an adjustment, and a debit adds to an expense and to an allowance. A business that is
// VAT registered counts the amount net of the VAT that the line states, and one that is not counts the whole.
function penceOf(field, { amount, debitCreditCode, taxRate }, isVatRegistered) {
  const pence = Math.round((Number(amount) * 100) / (1 + (isVatRegistered && taxRate ? taxRate : 0)));
  const adds = field.startsWith("income.") || field.startsWith("adjustments.") ? "C" : "D";
  return debitCreditCode === adds ? pence : -pence;
}

// The year-end journals on property accounts in a period, each with its field and what it adds in pence.
function propertyJournals(book, lines, { periodStart, periodEnd }) {
  const fields = propertyFieldsOf(book);
  const isVatRegistered = book.entityInformation?.["diya-gl:vatRegistered"] === true;
  return lines
    .filter(isYearEndJournal)
    .map((line) => ({ line, field: fields.get(String(line.accountMainID)), day: String(line.postingDate).slice(0, 10) }))
    .filter(({ field, day }) => field && day >= periodStart && day <= periodEnd)
    .map(({ line, field, day }) => ({
      field,
      day,
      account: String(line.accountMainID),
      entryNumber: line.entryNumber,
      reference: line.documentReference,
      pence: penceOf(field, line, isVatRegistered),
    }));
}

function totalsOf(entries, nameOf) {
  const totals = new Map();
  entries.forEach((entry) => totals.set(nameOf(entry), (totals.get(nameOf(entry)) ?? 0) + entry.pence));
  return totals;
}

/**
 * @param {object} book
 * @param {object[]} lines
 * @param {{periodStart: string, periodEnd: string, taxYear: string}} period - both ends inclusive, as YYYY-MM-DD, and the
 *   tax year of the summary, as 2025-26
 * @param {{oneTotal?: boolean}} [held] - oneTotal: HMRC holds one total of expenses, so a change of a single
 *   expense changes the total. The residential finance costs stand beside it.
 * @returns {{adjustments: Object<string, number>, forAnnual: string[], notTaken: string[]}} the adjustments by
 *   HMRC's dotted name, with the ones that come to nil left out; the fields with a journal for the annual
 *   submission; and the fields with a journal that HMRC takes in neither
 */
export function adjustmentsFromJournals(book, lines, period, { oneTotal = false } = {}) {
  const nameOf = ({ field }) => {
    const isInTotal = oneTotal && field.startsWith("expenses.") && field !== RESIDENTIAL_FINANCE;
    return isInTotal ? ONE_TOTAL : (ADJUSTMENT_NAMES[field] ?? field);
  };
  const entries = propertyJournals(book, lines, period);
  const totals = totalsOf(entries, nameOf);
  const isTaken = (name) =>
    ADJUSTMENT_FIELDS.includes(name) && !(name === RESIDENTIAL_FINANCE && period.taxYear >= FIRST_YEAR_WITHOUT_RESIDENTIAL_FINANCE);
  const others = [...new Set(entries.filter((entry) => !isTaken(nameOf(entry))).map(({ field }) => field))];
  return {
    adjustments: Object.fromEntries(
      ADJUSTMENT_FIELDS.filter((name) => isTaken(name) && totals.get(name)).map((name) => [name, totals.get(name) / 100]),
    ),
    forAnnual: others.filter((field) => UK_ANNUAL_FIELD.test(field)),
    notTaken: others.filter((field) => !UK_ANNUAL_FIELD.test(field)),
  };
}

/** The journals of the year for the annual submission's adjustments and allowances, in the shape of a derivation's lines. */
export function annualJournalLines(book, lines, period) {
  return propertyJournals(book, lines, period)
    .filter(({ field }) => UK_ANNUAL_FIELD.test(field))
    .map(({ day, pence, ...line }) => ({ ...line, date: day, amount: pence / 100 }));
}
