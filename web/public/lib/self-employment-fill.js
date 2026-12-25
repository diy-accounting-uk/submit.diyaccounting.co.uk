// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/self-employment-fill.js
// Fills the self-employment forms from a DIYA-GL book or a spreadsheet that widgets/books-import.js read, and from the
// figures a DIYA-GL page or an assistant's link sent: the quarterly update and its amendment, the annual submission and
// the year-end adjustments. The fill goes to HMRC's own field names, so a figure that a later diya-gl library derives
// (one total of expenses, the part of an expense that cannot be claimed) fills its field with no change here.
//
// `page` holds the card's helpers: fieldValue, setField, figureText, figureCount, poundsText, namedList, withoutFinalStop
// refusal and loadBundle. `hooks` are the options the page mounted the card with. Each fill gives { message, fillSource }, and a
// quarterly one gives `notes` too: what the records leave out of the figures, and how the figures part from the spreadsheet's.

import "./records-fill-rules.js";
import { validBookFields } from "./book-store.js";
import { bookFillSource, keepHandedBook, keepReadBook } from "./vat-fill.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const dayText = (isoDate) => window.longDate.dayText(isoDate);

const isCumulative = (taxYear) => window.itsaSubmissionModel?.resolveItsaSubmissionModel(taxYear) === "cumulative";

function otherYear(page, fileName, taxYear, formTaxYear) {
  return page.refusal(
    siteText("itsa.books-other-year", "{file} is for {year}; this form is for {form}. Nothing filled.", {
      file: fileName,
      year: taxYear,
      form: formTaxYear,
    }),
  );
}

const businessOf = (book) => window.recordsFillRules.whoseBook(book).business || undefined;

// --- The quarterly update ------------------------------------------------------------------------

// Writes a figure above or below nil and answers 1, or clears the box and answers 0.
function fillBox(page, id, figure) {
  const isFigure = typeof figure === "number" && figure !== 0;
  page.setField(id, isFigure ? page.figureText(figure) : "");
  return isFigure ? 1 : 0;
}

// HMRC takes the itemised expenses or one total of them, and the part that cannot be claimed goes with the itemised ones.
function fillExpenses(page, { periodExpenses = {}, periodDisallowableExpenses = {} }) {
  const { EXPENSE_IDS, DISALLOWABLE_IDS, CONSOLIDATED_FIELD } = window.selfEmploymentExpenses;
  const oneTotal = typeof periodExpenses[CONSOLIDATED_FIELD] === "number";
  const expenses = oneTotal ? { [CONSOLIDATED_FIELD]: periodExpenses[CONSOLIDATED_FIELD] } : periodExpenses;
  const disallowable = oneTotal ? {} : periodDisallowableExpenses;
  let filled = 0;
  for (const id of EXPENSE_IDS) filled += fillBox(page, id, expenses[id]);
  for (const id of DISALLOWABLE_IDS) filled += fillBox(page, id, disallowable[id]);
  // A nil total is still the total: with the box blank the update would send itemised expenses.
  if (oneTotal && expenses[CONSOLIDATED_FIELD] === 0) page.setField(CONSOLIDATED_FIELD, "0");
  return filled;
}

function figuresWithNoField(page, { periodExpenses = {} }) {
  return Object.entries(periodExpenses)
    .filter(([name, value]) => !window.selfEmploymentExpenses.EXPENSE_IDS.includes(name) && typeof value === "number" && value !== 0)
    .map(([name, value]) => `${name} ${page.poundsText(value)}`);
}

function fillQuarter(page, figures, filledText) {
  // HMRC requires the turnover, so it shows 0 when the records have none. A nil figure is not counted.
  const income = [figures.periodIncome?.turnover ?? 0, figures.periodIncome?.other ?? 0];
  page.setField("turnover", page.figureText(income[0]));
  page.setField("otherIncome", page.figureText(income[1]));
  const count = income.filter((figure) => figure !== 0).length + fillExpenses(page, figures);
  const lacking = figuresWithNoField(page, figures);
  const lackingText = lacking.length
    ? ` ${siteText("itsa.books-no-field", "The form has no field for these figures from the book: {figures}.", { figures: page.namedList(lacking) })}`
    : "";
  return `${filledText(page.figureCount(count))}${lackingText}`;
}

const filledForPeriod = (file, periodEnd) => (figures) =>
  siteText("itsa.books-filled-quarter", "Filled {figures} from {file} for the period ending {end}. Check them, then submit.", {
    figures,
    file,
    end: dayText(periodEnd),
  });

const filledForYear = (file, taxYear) => (figures) =>
  siteText(
    "itsa.books-filled-whole-year",
    "Filled {figures} from {file} for the whole of {year}, because the form has no period end date. For a quarter, enter the date and the figures change.",
    { figures, file, year: taxYear },
  );

// A book whose year is not the tax year answers some of the updates, or none, and says why for each of the others.
function refusalOfUnanswered(page, { reason }) {
  return page.refusal(`${page.withoutFinalStop(reason)}. ${siteText("widget.books-nothing-filled", "Nothing filled.")}`);
}

const ONE_TOTAL_REFUSED =
  /^Your records have turnover of (£[\d,]+), and HMRC takes one total of expenses only when turnover is under (£[\d,]+)\./;

// The library's reason for no total, or undefined for another error.
function reasonForNoTotal({ message }) {
  const [, turnover, limit] = ONE_TOTAL_REFUSED.exec(message) ?? [];
  if (!turnover) return undefined;
  return siteText(
    "itsa.se-one-total-refused",
    "Your records have turnover of {turnover}, and HMRC takes one total of expenses only when turnover is under {limit}.",
    { turnover, limit },
  );
}

const asksForOneTotal = (book) => book.tax?.selfEmployment?.consolidatedExpenses === true;

function deriveQuarters(bundle, { book, lines }, oneTotal, options = {}) {
  const selfEmployment = { ...book.tax?.selfEmployment, consolidatedExpenses: oneTotal };
  return bundle.deriveItsaQuarterlyUpdate({ ...book, tax: { ...book.tax, selfEmployment } }, lines, options);
}

const singleExpenses = ({ periodExpenses, periodDisallowableExpenses = {} }) => ({ periodExpenses, periodDisallowableExpenses });

/**
 * Both ways that HMRC takes the expenses of a period: each by itself with the part of it that is not allowable, and one
 * total of what is allowable. The library answers the period for each.
 * @returns {Promise<{expenses: {single: object, total?: number, givesTotal: boolean, noTotalReason?: string}, singlePeriod: object,
 *   totalPeriod?: object}>} givesTotal: the book asks for the total. noTotalReason: why HMRC takes none.
 */
async function expensesOf(bundle, source, period, quarterlyPeriodType) {
  const givesTotal = asksForOneTotal(source.book);
  const { periodEndDate } = period.periodDates;
  let other;
  try {
    const { periods } = await deriveQuarters(bundle, source, !givesTotal, { quarterlyPeriodType });
    other = periods.find(({ periodDates }) => periodDates.periodEndDate === periodEndDate);
  } catch (error) {
    const noTotalReason = reasonForNoTotal(error);
    if (!noTotalReason) throw error;
    return { expenses: { single: singleExpenses(period), givesTotal, noTotalReason }, singlePeriod: period };
  }
  const [singlePeriod, totalPeriod] = givesTotal ? [other, period] : [period, other];
  const total = totalPeriod.periodExpenses.consolidatedExpenses;
  return { expenses: { single: singleExpenses(singlePeriod), total, givesTotal }, singlePeriod, totalPeriod };
}

// A business that chose calendar quarters has periods that end on the last day of a month. The standard ones end on the 5th.
async function periodEndingOn(bundle, { book, lines }, derived, periodEnd, page) {
  const endsThen = ({ periodDates }) => periodDates.periodEndDate === periodEnd;
  for (const quarterlyPeriodType of ["standard", "calendar"]) {
    const { periods, notAnswered } =
      quarterlyPeriodType === "standard" ? derived : await bundle.deriveItsaQuarterlyUpdate(book, lines, { quarterlyPeriodType });
    const period = periods.find(endsThen);
    if (period) return { period, quarterlyPeriodType };
    const unanswered = notAnswered.find(endsThen);
    if (unanswered) throw refusalOfUnanswered(page, unanswered);
  }
  return {};
}

const INCOME_LABELS = {
  "periodIncome.turnover": () => siteText("itsa.result-turnover", "Turnover"),
  "periodIncome.other": () => siteText("itsa.result-other-income", "Other income"),
  "adjustments.outstandingBusinessIncome": () => siteText("itsa.field-outstanding-business-income", "Outstanding business income"),
};

// The form's label of a figure that the library names by HMRC's path.
function labelOf(path) {
  const { ITEMISED_FIELDS, DISALLOWABLE_FIELDS, CONSOLIDATED_FIELD } = window.selfEmploymentExpenses;
  const id = path.split(".").at(-1);
  if (id === CONSOLIDATED_FIELD) return siteText("itsa.current-total-expenses", "Total expenses");
  return INCOME_LABELS[path]?.() ?? [...ITEMISED_FIELDS, ...DISALLOWABLE_FIELDS].find((field) => field.id === id)?.label;
}

// A spreadsheet of the whole year in whole pounds parts from the update by pence in every figure, which says nothing.
const isMoreThanRounding = ({ figure, workbookFigure, causes }) =>
  Math.abs(figure - workbookFigure) >= 1 || causes.some(({ reason }) => !reason.startsWith("the workbook prints the year in whole pounds"));

// What the person said of a period, once they have said that no entry on the side of a refund is one. Until
// then the fill is refused with the question.
function settledPeriod(period, { answers, taxYear, fileName }, page) {
  const { periodStartDate: periodStart, periodEndDate: periodEnd } = period.periodDates;
  const { sideUnclear = [] } = period;
  const isForThis = answers?.taxYear === taxYear && answers.periodStart === periodStart && answers.periodEnd === periodEnd;
  if (sideUnclear.length > 0 && !(isForThis && answers.noneIsARefund)) {
    const text = siteText("itsa.books-answer-question", "Answer the question about {file} and the figures fill. Nothing filled yet.", {
      file: fileName,
    });
    const question = { kind: "side", lines: sideUnclear, count: sideUnclear.length, period: { taxYear, periodStart, periodEnd } };
    throw Object.assign(page.refusal(text), { question });
  }
  return sideUnclear.length > 0 ? { notRefunds: sideUnclear.length } : {};
}

// The lines that no figure of a period holds, and the figures that are not the spreadsheet's, in the form's words.
function notesOf({ leftOut = [], workbookDifferences = [] }, { lines, isSpreadsheet }) {
  const inFormWords = (sentence) => window.recordsFillRules.inFormWords(sentence, { lines, labelOf });
  const differences = isSpreadsheet ? workbookDifferences.filter(isMoreThanRounding) : [];
  return {
    leftOut: leftOut.map((line) => ({ ...line, reason: inFormWords(line.reason) })),
    differences: differences.map(({ field, figure, workbookFigure, causes }) => ({
      label: labelOf(field) ?? field,
      figure,
      workbookFigure,
      reasons: causes.map(({ reason }) => inFormWords(reason)),
    })),
  };
}

/**
 * Fills the quarterly update, or its amendment, for the period the form names. Records with an entry on the side of a refund
 * are refused with a question, until answers has the person's answer.
 */
export async function fillItsaQuarterly({ bundle, source, fileName, fileSha256, bookId, answers }, page, hooks) {
  let derived;
  try {
    derived = await bundle.deriveItsaQuarterlyUpdate(source.book, source.lines, {});
  } catch (error) {
    const reason = reasonForNoTotal(error);
    if (!reason) throw error;
    const change = siteText(
      "itsa.se-one-total-change-book",
      "Your DIYA-GL book asks for one total: change it to send each expense by itself, then load it again.",
    );
    throw page.refusal(`${reason} ${change} ${siteText("widget.books-nothing-filled", "Nothing filled.")}`);
  }
  const formTaxYear = page.fieldValue("taxYear");
  if (formTaxYear && formTaxYear !== derived.taxYear) throw otherYear(page, fileName, derived.taxYear, formTaxYear);
  const periodEnd = hooks.periodEnd ? hooks.periodEnd() : page.fieldValue("periodEndDate");
  if (derived.periods.length === 0) throw refusalOfUnanswered(page, derived.notAnswered[0]);
  const ends = derived.periods.map((period) => dayText(period.periodDates.periodEndDate)).join(", ");
  const wholeYear = !periodEnd && isCumulative(derived.taxYear);
  if (!periodEnd && !wholeYear) {
    throw page.refusal(
      siteText(
        "itsa.books-choose-period",
        "Enter the period end date and the figures fill from {file}. The periods of these records end on {ends}.",
        {
          file: fileName,
          ends,
        },
      ),
    );
  }
  // The whole year is the last update's total, so a book that does not answer the last update does not hold the year.
  const lastUpdate = derived.notAnswered.find(({ periodDates }) => periodDates.periodEndDate.endsWith("-04-05"));
  if (wholeYear && lastUpdate) throw refusalOfUnanswered(page, lastUpdate);
  const { period, quarterlyPeriodType } = wholeYear
    ? { period: derived.periods.at(-1), quarterlyPeriodType: "standard" }
    : await periodEndingOn(bundle, source, derived, periodEnd, page);
  if (!period) {
    throw page.refusal(
      siteText("itsa.books-no-period", "No period in {file} ends on {end}. Its periods end on {ends}. Nothing filled.", {
        file: fileName,
        end: dayText(periodEnd),
        ends,
      }),
    );
  }
  const { periodStartDate, periodEndDate } = period.periodDates;
  const dates = { periodStart: periodStartDate, periodEnd: periodEndDate };
  const origin = bookFillSource({ bundle, source, fileName, fileSha256 }, dates);
  const isSpreadsheet = origin.route === "spreadsheet";
  const about = { answers, taxYear: derived.taxYear, fileName, lines: source.lines, isSpreadsheet };
  const said = settledPeriod(period, about, page);
  const { expenses, singlePeriod, totalPeriod } = await expensesOf(bundle, source, period, quarterlyPeriodType);
  const keptBookId = await keepReadBook(bundle, source, bookId);
  if (!formTaxYear) page.setField("taxYear", derived.taxYear);
  // The start goes with the figures, so a start that the person typed for another period does not stay.
  if (!wholeYear) page.setField("periodStartDate", periodStartDate);
  const message = fillQuarter(
    page,
    period,
    wholeYear ? filledForYear(fileName, derived.taxYear) : filledForPeriod(fileName, periodEndDate),
  );
  return {
    message,
    fillSource: {
      ...origin,
      ...(keptBookId ? { bookId: keptBookId } : {}),
      taxYear: derived.taxYear,
      wholeYear,
      businessName: businessOf(source.book),
      sources: bundle.selfEmploymentSourcesFromBook(source.book, source.lines, dates),
      expenses,
      ...said,
    },
    notes: { single: notesOf(singlePeriod, about), ...(totalPeriod ? { total: notesOf(totalPeriod, about) } : {}) },
  };
}

function sourceOfHandoff(handoff, { bookId, product }, period = {}) {
  return Object.fromEntries(
    Object.entries({
      route: handoff.route,
      fileName: handoff.sourceFileName,
      diyaGlVersion: handoff.packageVersion,
      bookId,
      product,
      taxYear: handoff.period.taxYear,
      ...period,
    }).filter(([, value]) => value !== undefined),
  );
}

// The period of a link as its own DIYA-GL book has it, or one with nothing open for a link that carries no book.
async function periodOfCarriedBook({ carried, period: { taxYear, ...periodDates } }, page) {
  const { book: document } = await validBookFields(carried);
  if (!document) return { period: { periodDates }, lines: [] };
  try {
    const bundle = await page.loadBundle();
    const { book, lines } = await bundle.readBookSource(new TextEncoder().encode(JSON.stringify(document)), "book.json");
    for (const quarterlyPeriodType of ["standard", "calendar"]) {
      const { periods } = await bundle.deriveItsaQuarterlyUpdate(book, lines, { taxYear, quarterlyPeriodType });
      const period = periods.find((candidate) => candidate.periodDates.periodEndDate === periodDates.periodEndDate);
      if (period) return { period: { ...period, periodDates }, lines };
    }
  } catch (error) {
    console.warn("The DIYA-GL book of the link could not be read for what it leaves out:", error);
  }
  return { period: { periodDates }, lines: [] };
}

/** Fills the quarterly update from the figures and the period of a link, with the question of fillItsaQuarterly. */
export async function applyQuarterlyHandoff(handoff, page, _hooks, answers) {
  const { taxYear, periodStartDate, periodEndDate } = handoff.period;
  const { period, lines } = await periodOfCarriedBook(handoff, page);
  page.setField("taxYear", taxYear);
  page.setField("periodStartDate", periodStartDate);
  page.setField("periodEndDate", periodEndDate);
  if (!isCumulative(taxYear)) page.setField("periodId", `${periodStartDate}_${periodEndDate}`);
  const about = { answers, taxYear, fileName: handoff.sourceFileName, lines, isSpreadsheet: false };
  const said = settledPeriod(period, about, page);
  const kept = await keepHandedBook(handoff.carried);
  return {
    message: fillQuarter(page, handoff.figures, filledForPeriod(handoff.sourceFileName, periodEndDate)),
    fillSource: sourceOfHandoff(handoff, kept, { periodStart: periodStartDate, periodEnd: periodEndDate, ...said }),
    notes: { single: notesOf(period, about) },
  };
}

// --- The annual submission -------------------------------------------------------------------------

/**
 * Fills the annual submission. A figure that the records do not give leaves its field blank, so the form never keeps an
 * earlier figure that the person cannot type over.
 * @param {{taxYear: string, allowances: object, adjustments: object}} figures
 */
export function applyAnnualFigures(figures, fileName, page, hooks) {
  const formTaxYear = hooks.taxYear();
  if (formTaxYear && figures.taxYear !== formTaxYear) throw otherYear(page, fileName, figures.taxYear, formTaxYear);
  const allowances = page.withoutNilFigures(figures.allowances ?? {});
  const adjustments = page.withoutNilFigures(figures.adjustments ?? {});
  const hasFigures = Object.keys(allowances).length + Object.keys(adjustments).length > 0;
  if (!hasFigures && !hooks.holdsRecordsFigures?.()) {
    throw page.refusal(
      siteText("itsa.books-no-annual", "{file} gives no allowances and no adjustments above nil for {year}. Nothing filled.", {
        file: fileName,
        year: figures.taxYear,
      }),
    );
  }
  const { imported, unmapped } = hooks.fill({ ...figures, allowances, adjustments });
  if (!hasFigures) {
    return siteText(
      "itsa.books-annual-cleared",
      "{file} gives no allowances and no adjustments above nil for {year}, so the figures that HMRC held from your records are now blank.",
      { file: fileName, year: figures.taxYear },
    );
  }
  const left = unmapped.length ? ` ${siteText("itsa.books-annual-left", "Some fields were not on this form.")}` : "";
  return `${siteText("itsa.books-filled-annual", "Filled {figures} from {file} for {year}.", {
    figures: page.figureCount(imported),
    file: fileName,
    year: figures.taxYear,
  })}${left}`;
}

export async function fillItsaAnnual({ bundle, source, fileName, fileSha256, bookId }, page, hooks) {
  const derived = await bundle.deriveItsaAnnualSubmission(source.book, source.lines, {});
  const message = applyAnnualFigures(derived, fileName, page, hooks);
  const keptBookId = await keepReadBook(bundle, source, bookId);
  return {
    message,
    fillSource: {
      ...bookFillSource({ bundle, source, fileName, fileSha256 }, {}, keptBookId),
      taxYear: derived.taxYear,
      businessName: businessOf(source.book),
    },
  };
}

/** Fills the annual submission from a file of figures that an assistant wrote. */
export function applyAnnualFile({ figures, fileName }, page, hooks) {
  return {
    message: applyAnnualFigures(figures, fileName, page, hooks),
    fillSource: { route: "diya-gl-book", fileName, taxYear: figures.taxYear },
  };
}

export async function applyAnnualHandoff(handoff, page, hooks) {
  const message = applyAnnualFigures({ taxYear: handoff.period.taxYear, ...handoff.figures }, handoff.sourceFileName, page, hooks);
  return { message, fillSource: sourceOfHandoff(handoff, await keepHandedBook(handoff.carried)) };
}

// --- The year-end adjustments ------------------------------------------------------------------------

/** Fills the adjustments to HMRC's year-end summary from the journal lines of the year. */
export async function fillItsaAdjustments({ bundle, source, fileName, fileSha256, bookId }, page, hooks) {
  let derived;
  try {
    derived = await bundle.selfEmploymentAdjustmentsFromBook(source.book, source.lines);
  } catch (error) {
    throw page.refusal(`${page.withoutFinalStop(error.message)}. ${siteText("widget.books-nothing-filled", "Nothing filled.")}`);
  }
  if (derived.taxYear !== hooks.taxYear()) throw otherYear(page, fileName, derived.taxYear, hooks.taxYear());
  const count = hooks.fill(derived);
  if (count === 0) {
    throw page.refusal(
      siteText(
        "itsa.books-no-journals",
        "{file} has no journal that changes the income or the expenses of {year}, so there is nothing to fill. If HMRC's summary is right, press “Nothing to adjust”. If not, enter the change as a journal in your DIYA-GL book and load it again.",
        { file: fileName, year: derived.taxYear },
      ),
    );
  }
  const keptBookId = await keepReadBook(bundle, source, bookId);
  return {
    message: siteText("itsa.books-filled-adjustments", "Filled {figures} from the journals of {year} in {file}. Check them, then submit.", {
      figures: page.figureCount(count),
      file: fileName,
      year: derived.taxYear,
    }),
    fillSource: {
      ...bookFillSource({ bundle, source, fileName, fileSha256 }, {}, keptBookId),
      taxYear: derived.taxYear,
      businessName: businessOf(source.book),
    },
  };
}
