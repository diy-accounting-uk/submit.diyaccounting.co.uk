// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/foreign-property-fill.js
// The foreign property fills of the books card (widgets/books-import.js, which imports this on the first
// file): the figures of a period, the year's allowances, and the year-end adjustments. Each fill keeps
// the book, so that the page links back to it, and answers the card's line. The page's hooks are
//   form: () => who and what the form names now
//   show: (result, fillSource) => string[] - shows the figures, and answers what else to say of them
//   labelOf: (field) => the page's label of HMRC's dotted name
//   offerNil: (result, fillSource) => void - lets the person confirm a period with no entry

import {
  BookRefused,
  EmptyBook,
  foreignAdjustmentsOfBook,
  foreignAnnualOfBook,
  foreignPeriodOfBook,
  taxYearDates,
} from "./foreign-property-book.js";
import { BookNotUsed, bookOfHandoff } from "./book-handoff.js";
import { bookFillSource, keepReadBook } from "./vat-fill.js";

// page-chrome.js gives the text in the chosen language; without it the English stands.
function siteText(id, english, values) {
  if (window.siteText) return window.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const nothingFilled = () => siteText("widget.books-nothing-filled", "Nothing filled.");

// Keeps the book for the link back to it, and answers the record of the fill.
async function recordOfFill(loadedFile, period) {
  const { bundle, source, bookId, route } = loadedFile;
  const keptId = await keepReadBook(bundle, source, bookId);
  const fillSource = bookFillSource(loadedFile, period, keptId);
  return { ...fillSource, ...(route ? { route } : {}), ...window.recordsFillRules.whoseBook(source.book) };
}

function refusal(error, card) {
  if (error instanceof EmptyBook) return card.refusal(error.message);
  if (error instanceof BookRefused) return card.refusal(`${error.message} ${nothingFilled()}`);
  return card.noAccounts(error);
}

const figureTotal = (entries) => entries.reduce((sum, { figures }) => sum + Object.keys(figures).length, 0);
const sameForm = (one, other) => JSON.stringify(one) === JSON.stringify(other);

function lineOf(text, notes, card) {
  return [text, ...notes.map((note) => `${card.upperFirst(card.withoutFinalStop(note))}.`)].join(" ");
}

export async function fillForeignPeriod(loadedFile, card) {
  const { bundle, source, fileName, hooks } = loadedFile;
  const form = hooks.form();
  if (form.notReady) throw card.refusal(form.notReady);
  if (!form.taxYear || !form.periodStart || !form.periodEnd) {
    throw card.refusal(
      siteText("itsa.fp-books-enter-dates", "Choose the tax year and enter the period's dates, and the figures fill from {file}.", {
        file: fileName,
      }),
    );
  }
  let result;
  try {
    result = await foreignPeriodOfBook({ bundle, book: source.book, lines: source.lines, fileName }, form, hooks.labelOf);
  } catch (error) {
    if (error instanceof EmptyBook && error.nilEntries.length > 0) {
      const fillSource = await recordOfFill(loadedFile, form);
      if (sameForm(form, hooks.form())) {
        hooks.offerNil({ entries: error.nilEntries, totalEntries: null, givesTotal: false }, fillSource);
      }
    }
    throw refusal(error, card);
  }
  const fillSource = await recordOfFill(loadedFile, form);
  // The form can change while the book is read: these figures are then for another period, and the card fills again.
  if (!sameForm(form, hooks.form())) throw card.refusal("");
  const notes = [...result.notes, ...hooks.show(result, fillSource)];
  const text = siteText(
    "itsa.books-filled-period",
    "Filled {figures} from {file} for the period {start} to {end}. Check them, then submit.",
    {
      figures: card.figureCount(figureTotal(result.entries)),
      file: fileName,
      start: card.dayText(form.periodStart),
      end: card.dayText(form.periodEnd),
    },
  );
  return lineOf(text, notes, card);
}

export async function fillForeignAnnual(loadedFile, card) {
  const { bundle, source, fileName, hooks } = loadedFile;
  const { taxYear } = hooks.form();
  let result;
  try {
    result = await foreignAnnualOfBook({ bundle, book: source.book, lines: source.lines, fileName }, { taxYear }, hooks.labelOf);
  } catch (error) {
    throw refusal(error, card);
  }
  const fillSource = await recordOfFill(loadedFile, taxYearDates(taxYear));
  const notes = [...result.notes, ...hooks.show(result, fillSource)];
  const values = { file: fileName, year: taxYear, figures: card.figureCount(figureTotal(result.entries)) };
  const text =
    result.entries.length > 0
      ? siteText("itsa.fp-books-filled-annual", "Filled {figures} from {file} for {year}. Check the form, then save.", values)
      : siteText("itsa.fp-books-annual-none", "{file} has no cost of replacing domestic items for {year}, so none goes to HMRC.", values);
  return lineOf(text, notes, card);
}

export async function fillForeignAdjustments(loadedFile, card) {
  const { bundle, source, fileName, hooks } = loadedFile;
  const form = hooks.form();
  let result;
  try {
    result = foreignAdjustmentsOfBook({ bundle, book: source.book, lines: source.lines, fileName }, form, hooks.labelOf);
  } catch (error) {
    throw refusal(error, card);
  }
  const fillSource = await recordOfFill(loadedFile, form);
  const notes = [...result.notes, ...hooks.show(result, fillSource)];
  const text = siteText(
    "itsa.uk-books-filled-adjustments",
    "Filled {figures} from the journals of {file} dated {start} to {end}. Check them, then submit.",
    {
      figures: card.figureCount(figureTotal(result.entries)),
      file: fileName,
      start: card.dayText(form.periodStart),
      end: card.dayText(form.periodEnd),
    },
  );
  return lineOf(text, notes, card);
}

/** The book of a link, once the form has the link's period. */
export async function bookOfForeignHandoff(handoff, hooks, card) {
  hooks.setPeriod(handoff.period);
  const bundle = await window.booksImport.loadBundle();
  return bookOfHandoff(bundle, handoff).catch((error) => {
    throw error instanceof BookNotUsed ? card.refusal(error.message) : error;
  });
}
