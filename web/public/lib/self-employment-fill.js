// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/self-employment-fill.js
// Fills the self-employment forms from a DIYA-GL book or a spreadsheet that widgets/books-import.js read, and from the
// figures a DIYA-GL page or an assistant's link sent: the quarterly update and its amendment, the annual submission and
// the year-end adjustments. The fill goes to HMRC's own field names, so a figure that a later diya-gl library derives
// (one total of expenses, the part of an expense that cannot be claimed) fills its field with no change here.
//
// `page` holds the card's helpers: fieldValue, setField, figureText, figureCount, poundsText, namedList, withoutFinalStop
// and refusal. `hooks` are the options the page mounted the card with. Each fill gives { message, fillSource }.

import "./records-fill-rules.js";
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

// A business that chose calendar quarters has periods that end on the last day of a month. The standard ones end on the 5th.
async function periodEndingOn(bundle, { book, lines }, derived, periodEnd, page) {
  const endsThen = ({ periodDates }) => periodDates.periodEndDate === periodEnd;
  for (const quarterlyPeriodType of ["standard", "calendar"]) {
    const { periods, notAnswered } =
      quarterlyPeriodType === "standard" ? derived : await bundle.deriveItsaQuarterlyUpdate(book, lines, { quarterlyPeriodType });
    const period = periods.find(endsThen);
    if (period) return period;
    const unanswered = notAnswered.find(endsThen);
    if (unanswered) throw refusalOfUnanswered(page, unanswered);
  }
  return undefined;
}

/** Fills the quarterly update, or its amendment, for the period the form names. */
export async function fillItsaQuarterly({ bundle, source, fileName, fileSha256, bookId }, page, hooks) {
  const derived = await bundle.deriveItsaQuarterlyUpdate(source.book, source.lines, {});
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
  const period = wholeYear ? derived.periods.at(-1) : await periodEndingOn(bundle, source, derived, periodEnd, page);
  if (!period) {
    throw page.refusal(
      siteText("itsa.books-no-period", "No period in {file} ends on {end}. Its periods end on {ends}. Nothing filled.", {
        file: fileName,
        end: dayText(periodEnd),
        ends,
      }),
    );
  }
  const keptBookId = await keepReadBook(bundle, source, bookId);
  const { periodStartDate, periodEndDate } = period.periodDates;
  if (!formTaxYear) page.setField("taxYear", derived.taxYear);
  // The start goes with the figures, so a start that the person typed for another period does not stay.
  if (!wholeYear) page.setField("periodStartDate", periodStartDate);
  const message = fillQuarter(
    page,
    period,
    wholeYear ? filledForYear(fileName, derived.taxYear) : filledForPeriod(fileName, periodEndDate),
  );
  const dates = { periodStart: periodStartDate, periodEnd: periodEndDate };
  return {
    message,
    fillSource: {
      ...bookFillSource({ bundle, source, fileName, fileSha256 }, dates, keptBookId),
      taxYear: derived.taxYear,
      wholeYear,
      businessName: businessOf(source.book),
      sources: bundle.selfEmploymentSourcesFromBook(source.book, source.lines, dates),
    },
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

/** Fills the quarterly update from the figures and the period of a link. */
export async function applyQuarterlyHandoff(handoff, page) {
  const { taxYear, periodStartDate, periodEndDate } = handoff.period;
  const kept = await keepHandedBook(handoff.carried);
  page.setField("taxYear", taxYear);
  page.setField("periodStartDate", periodStartDate);
  page.setField("periodEndDate", periodEndDate);
  if (!isCumulative(taxYear)) page.setField("periodId", `${periodStartDate}_${periodEndDate}`);
  return {
    message: fillQuarter(page, handoff.figures, filledForPeriod(handoff.sourceFileName, periodEndDate)),
    fillSource: sourceOfHandoff(handoff, kept, { periodStart: periodStartDate, periodEnd: periodEndDate }),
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
