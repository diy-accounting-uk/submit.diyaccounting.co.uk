// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/vat-fill.js
// The VAT form's fill from records, for widgets/books-import.js: the nine boxes from a book the card
// read or from figures a DIYA-GL page or an assistant's link sent, and the record of the fill that
// the return carries (the route, the file, its SHA-256, the engine version, the period, and the DIYA-GL
// book's id and product). Each book read or received is kept in lib/book-store.js, so the fill links back to it.
// The page's own helpers come in as `page`: { boxes, fieldValue, setField, figureText, withoutFinalStop, refusal, loadBundle }.

import { holdsAnotherFile, notesOf, returnOfDerived, wholeReturn } from "./vat-whole-return.js";
import { BOOK_PRODUCTS, keepBook, newBookId, validBookFields } from "./book-store.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

// A month end that no DIYA-GL book has: the engine's refusal of it names the periods that the book has.
const PERIOD_PROBE_END = "1900-01-31";

// A workbook or a package zip is the person's spreadsheet; a DIYA-GL zip or a book as JSON is a DIYA-GL book.
const SPREADSHEET_SOURCE_KINDS = new Set(["workbook", "package-zip", "package-set"]);

export async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The SHA-256 of the one file read; none for a set of files read together. */
export async function sha256OfOne(files) {
  return files.length === 1 ? sha256Hex(await files[0].arrayBuffer()) : undefined;
}

function withoutEmptyFields(record) {
  return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined && value !== null && value !== ""));
}

// A book kept in this browser is a convenience for the link back to it: a browser that keeps nothing
// (storage turned off) still fills, with no book link.
async function keep(record) {
  try {
    await keepBook(record);
    return record.bookId;
  } catch (error) {
    console.warn("The DIYA-GL book could not be kept in this browser:", error);
    return undefined;
  }
}

// Keeps a book the card read under its saved id, or a new one, and answers the id it is kept under.
export async function keepReadBook(bundle, source, savedBookId) {
  if (!BOOK_PRODUCTS.includes(source.product)) return savedBookId;
  return keep({
    bookId: savedBookId ?? newBookId(),
    product: source.product,
    book: JSON.parse(bundle.writeBookJson(source.book, source.lines)),
    source: SPREADSHEET_SOURCE_KINDS.has(source.kind) ? "package" : "book-file",
  });
}

function coveredSentence(covered) {
  return covered ? " " + siteText("widget.books-covers", "This book covers {covered}.", { covered }) : "";
}

const dayText = (isoDate) => globalThis.longDate.dayText(isoDate);

const ENGLISH_MONTHS = "January February March April May June July August September October November December".split(" ");

// The day of the engine's English words, "30 June 2024", in the reader's language.
function dayOfWords(words) {
  const [day, month, year] = words.split(" ");
  return dayText(`${year}-${String(ENGLISH_MONTHS.indexOf(month) + 1).padStart(2, "0")}-${day.padStart(2, "0")}`);
}

const PERIODS_OF_BOOK = /Its VAT periods end on a month end from (\d+ \w+ \d+) to (\d+ \w+ \d+)\.$/;

const FLAT_RATE_WITHOUT_PERCENTAGE = /^The book declares (.+) on the VAT Flat Rate Scheme but states no flat rate percentage \(/;
const FLAT_RATE_UNSAID =
  /^The records of (.+) give a flat rate percentage \(.+\) and do not say whether the business is on the VAT Flat Rate Scheme \(/;

// The engine refuses in English, so the page says each refusal again in the reader's language.
const ENGINE_REFUSALS = [
  [
    /^This DIYA-GL book has no VAT period that ends on (\d+ \w+ \d+)\. Its VAT periods end on a month end from (\d+ \w+ \d+) to (\d+ \w+ \d+)\.$/,
    (end, first, last) =>
      siteText(
        "vat.books-no-such-period",
        "This DIYA-GL book has no VAT period that ends on {end}. Its VAT periods end on a month end from {first} to {last}",
        { end: dayOfWords(end), first: dayOfWords(first), last: dayOfWords(last) },
      ),
  ],
  [
    /^DIYA-GL works out VAT periods that end on the last day of a month, and (\d+ \w+ \d+) is not one\. The month ends next to it are (\d+ \w+ \d+) and (\d+ \w+ \d+)\.$/,
    (end, before, after) =>
      siteText(
        "vat.books-not-a-month-end",
        "DIYA-GL works out VAT periods that end on the last day of a month, and {end} is not one. The month ends next to it are {before} and {after}",
        { end: dayOfWords(end), before: dayOfWords(before), after: dayOfWords(after) },
      ),
  ],
  [
    /^The period ending (\S+) is before the book's accounting year; the earliest quarter this book answers ends (\S+)$/,
    (end, earliest) =>
      siteText(
        "vat.books-period-too-early",
        "The period ending {end} is before the book's accounting year; the earliest quarter this book answers ends {earliest}",
        { end: dayText(end), earliest: dayText(earliest) },
      ),
  ],
  [
    /^A VAT period starts on or before the day it ends, and (\d+ \w+ \d+) to (\d+ \w+ \d+) is not one\. The quarter that ends on \d+ \w+ \d+ starts on (\d+ \w+ \d+)\.$/,
    (start, end, quarterStart) =>
      siteText(
        "vat.books-starts-after-end",
        "A VAT period starts on or before the day it ends, and {start} to {end} is not one. The quarter that ends on {end} starts on {quarter}",
        { start: dayOfWords(start), end: dayOfWords(end), quarter: dayOfWords(quarterStart) },
      ),
  ],
  [
    /^This DIYA-GL book's months start on (\d+ \w+ \d+), so the VAT period from (\d+ \w+ \d+) to (\d+ \w+ \d+) is not one that it can answer\. The quarter that ends on \d+ \w+ \d+ starts on (\d+ \w+ \d+)\.$/,
    (opens, start, end, quarterStart) =>
      siteText(
        "vat.books-starts-before-book",
        "This DIYA-GL book's months start on {opens}, so the VAT period from {start} to {end} is not one that it can answer. The quarter that ends on {end} starts on {quarter}",
        { opens: dayOfWords(opens), start: dayOfWords(start), end: dayOfWords(end), quarter: dayOfWords(quarterStart) },
      ),
  ],
  [
    FLAT_RATE_WITHOUT_PERCENTAGE,
    (business) =>
      business === "the business"
        ? siteText(
            "vat.books-no-flat-rate",
            "The book says that the business is on the VAT Flat Rate Scheme and gives no flat rate percentage, so its VAT return cannot be worked out",
          )
        : siteText(
            "vat.books-named-no-flat-rate",
            "The book says that {business} is on the VAT Flat Rate Scheme and gives no flat rate percentage, so its VAT return cannot be worked out",
            { business },
          ),
  ],
  [
    FLAT_RATE_UNSAID,
    () =>
      siteText(
        "vat.books-flat-rate-unsaid",
        "The book gives a flat rate percentage and does not say whether the business is on the VAT Flat Rate Scheme, so its VAT return cannot be worked out",
      ),
  ],
  [
    /^The book does not declare (.+) VAT registered \(/,
    (business) =>
      business === "the business"
        ? siteText("vat.books-not-registered", "The book does not say that the business is VAT registered, so it carries no VAT return")
        : siteText(
            "vat.books-named-not-registered",
            "The book does not say that {business} is VAT registered, so it carries no VAT return",
            {
              business,
            },
          ),
  ],
  [
    /; a VAT return is derived only for a Self Employed or a Company book$/,
    () => siteText("vat.books-wrong-product", "A VAT return comes only from a Self Employed or a Company book, and this book is neither"),
  ],
];

function refusalText(engineMessage) {
  for (const [pattern, text] of ENGINE_REFUSALS) {
    const match = pattern.exec(engineMessage);
    if (match) return text(...match.slice(1));
  }
  return engineMessage;
}

// The periods a company book answers, read from the package's own refusal for an end date
// the book does not carry. Empty when the book cannot say, for example because it is not VAT
// registered.
async function vatPeriodsCovered(bundle, book, lines) {
  try {
    await bundle.deriveVatReturn(book, lines, { periodEnd: PERIOD_PROBE_END });
  } catch (error) {
    const match = PERIODS_OF_BOOK.exec(error.message);
    return match
      ? siteText("vat.books-periods-ending", "VAT periods that end on a month end from {first} to {last}", {
          first: dayOfWords(match[1]),
          last: dayOfWords(match[2]),
        })
      : "";
  }
  return "";
}

function filledMessage(file, start, end) {
  return siteText("vat.books-filled", "Filled the nine boxes from {file} for the period {start} to {end}. Check them, then submit.", {
    file,
    start: dayText(start),
    end: dayText(end),
  });
}

// The entries of the quarter dated before a VAT period that starts inside it, as a first one can. They are in no box, and a
// start typed wrong would leave them out unseen.
async function beforeStartText(bundle, { book, lines }, { periodStart, periodEnd, ...derived }) {
  const [year, month] = periodEnd.split("-").map(Number);
  if (periodStart === new Date(Date.UTC(year, month - 3, 1)).toISOString().slice(0, 10)) return "";
  const entriesOf = (answer) => new Set(Object.values(answer.lines).flatMap((boxLines) => boxLines.map(({ entryNumber }) => entryNumber)));
  const counted = entriesOf(derived);
  const count = [...entriesOf(await bundle.deriveVatReturn(book, lines, { periodEnd }))].filter((entry) => !counted.has(entry)).length;
  if (count === 0) return "";
  const start = dayText(periodStart);
  return count === 1
    ? siteText(
        "vat.before-start-one",
        "1 entry dated before {start} is in no box, because the VAT period starts then. If HMRC's period starts earlier, change the start date and the boxes fill again.",
        { start },
      )
    : siteText(
        "vat.before-start-many",
        "{count} entries dated before {start} are in no box, because the VAT period starts then. If HMRC's period starts earlier, change the start date and the boxes fill again.",
        { count, start },
      );
}

/**
 * The records of a file for the VAT form. Spreadsheets on the VAT Flat Rate Scheme come back with no book to derive from:
 * fillVat refuses them, with the workbook that holds the person's own figures.
 */
export async function readVatSource(bundle, bytes, fileName) {
  const flatRate = await bundle.flatRateWorkbookOf(bytes);
  return flatRate ? { flatRate } : bundle.readBookSource(bytes, fileName);
}

const VAT_NUMBER = /^\d{9}$/;

/** The 9 digits of the VAT registration number a DIYA-GL book gives, or undefined when it gives none. */
function vatNumberOf(book) {
  const digits = String(book?.entityInformation?.["diya-gl:vatNumber"] ?? "")
    .replace(/\s/g, "")
    .replace(/^GB/i, "");
  return VAT_NUMBER.test(digits) ? digits : undefined;
}

const businessNameOf = (book) => String(book?.entityInformation?.organizationIdentifier ?? "").trim();

// The number of these records goes in an empty field, or in place of the number that the records before them put there. A
// number that the person typed stays, and the page says when it is not the book's.
function fillVatNumber(vatNumber, page) {
  const input = vatNumber && document.getElementById("vatNumber");
  if (!input) return;
  const held = page.fieldValue("vatNumber");
  if (held && held !== input.dataset.filledNumber) return;
  input.dataset.filledNumber = vatNumber;
  if (held !== vatNumber) page.setField("vatNumber", vatNumber);
}

// The DIYA-GL product name of the person's spreadsheet, or undefined for a DIYA-GL book. The refused records of the VAT Flat
// Rate Scheme have no book, and their VAT workbook's name is the product's.
function spreadsheetProductOf({ flatRate, kind, book }) {
  if (flatRate) return flatRate.workbook === "Vatreturns.xlsx" ? "Company" : "SelfEmployed";
  return SPREADSHEET_SOURCE_KINDS.has(kind) ? book.entityInformation?.["diya-gl:product"] : undefined;
}

/** Where a fill from a book came from: the route, the file, its SHA-256, the engine version, the period and the book kept. */
export function bookFillSource({ bundle, source, fileName, fileSha256 }, { periodStart, periodEnd } = {}, bookId) {
  return withoutEmptyFields({
    route: SPREADSHEET_SOURCE_KINDS.has(source.kind) ? "spreadsheet" : "diya-gl-book",
    fileName,
    fileSha256,
    diyaGlVersion: bundle.stampBook(source.book).documentInfo?.["diya-gl:engineVersion"],
    periodStart,
    periodEnd,
    bookId,
    product: BOOK_PRODUCTS.includes(source.product) ? source.product : undefined,
  });
}

/** Keeps the book a hand-off carries, and answers its fields that are valid with the id it is kept under. */
export async function keepHandedBook(carried) {
  const { bookId, product, book } = await validBookFields(carried);
  const keptBookId = book && product ? await keep({ bookId: bookId ?? newBookId(), product, book, source: "handoff" }) : bookId;
  return { bookId: keptBookId, product, book };
}

/**
 * Fills the boxes from a book the card read, for the period end on the form. A book with nothing in the period fills only
 * when nilDeclaredFor is that period: until the person says that there was nothing, the refusal's nilPeriod names it. A book
 * that does not say enough for the whole return is refused with a question, until answers has the person's answer.
 * @returns {Promise<{message: string, fillSource: object, product?: string, vatNumber?: string, notes: object}>} product: the
 *   book's DIYA-GL product name; vatNumber: the VAT registration number a DIYA-GL book gives; notes: what stands beside the
 *   boxes, and numberIsFor, whose records they are when these give no VAT registration number
 */
export async function fillVat({ bundle, source, fileName, fileSha256, bookId, nilDeclaredFor, answers }, page) {
  const periodEnd = page.fieldValue("periodEnd");
  const periodStart = page.fieldValue("periodStart");
  const { flatRate } = source;
  const spreadsheetProduct = spreadsheetProductOf(source);
  // The page shows the picture of the spreadsheet that the message is about.
  const refusal = (message) => Object.assign(page.refusal(message), { spreadsheetProduct });
  if (flatRate) throw refusal(bundle.flatRateRefusal(flatRate, periodEnd));
  if (!periodEnd) {
    const covered = await vatPeriodsCovered(bundle, source.book, source.lines);
    throw refusal(
      siteText("vat.books-choose-period", "Choose the VAT period first and the boxes fill from {file}.", { file: fileName }) +
        coveredSentence(covered),
    );
  }
  let derived;
  try {
    derived = await bundle.deriveVatReturn(source.book, source.lines, { periodEnd, ...(periodStart ? { periodStart } : {}) });
  } catch (error) {
    const covered = PERIODS_OF_BOOK.test(error.message) ? "" : await vatPeriodsCovered(bundle, source.book, source.lines);
    throw refusal(
      `${page.withoutFinalStop(refusalText(error.message))}. ${siteText("widget.books-nothing-filled", "Nothing filled.")}${coveredSentence(covered)}`,
    );
  }
  const period = { periodStart: derived.periodStart, periodEnd: derived.periodEnd };
  const bookNumber = vatNumberOf(source.book);
  const isSpreadsheet = SPREADSHEET_SOURCE_KINDS.has(source.kind);
  const whole = wholeReturn({ ...returnOfDerived(derived, bookNumber), isSpreadsheet }, answers, fileName, { refusal });
  if (whole.isNil && !(nilDeclaredFor?.periodStart === period.periodStart && nilDeclaredFor?.periodEnd === period.periodEnd)) {
    const text = siteText(
      "vat.books-nothing-in-period",
      "{file} has no sales or purchases for the period {start} to {end}. Nothing filled. If these are not your records for that period, load the ones that are. If you had nothing to declare, say so below and the nine boxes fill with nil.",
      { file: fileName, start: dayText(period.periodStart), end: dayText(period.periodEnd) },
    );
    throw Object.assign(refusal(text), { nilPeriod: period });
  }
  const beforeStart = await beforeStartText(bundle, source, derived);
  const keptBookId = await keepReadBook(bundle, source, bookId);
  // The period can change while the book is read: these figures are then another period's, and the card fills again.
  if (page.fieldValue("periodEnd") !== periodEnd || page.fieldValue("periodStart") !== periodStart) throw page.refusal("");
  // The period goes in before the boxes: a period that is not the last fill's empties them.
  if (!periodStart) page.setField("periodStart", derived.periodStart);
  page.boxes.forEach((id) => page.setField(id, page.figureText(whole.hmrc[id])));
  fillVatNumber(bookNumber, page);
  const fillSource = withoutEmptyFields({
    ...bookFillSource({ bundle, source, fileName, fileSha256 }, derived, keptBookId),
    ...whole.said,
  });
  const product = source.book.entityInformation?.["diya-gl:product"];
  return {
    message: [filledMessage(fileName, derived.periodStart, derived.periodEnd), beforeStart].filter(Boolean).join(" "),
    fillSource,
    product,
    vatNumber: SPREADSHEET_SOURCE_KINDS.has(source.kind) ? undefined : bookNumber,
    notes: { ...notesOf(whole), numberIsFor: isSpreadsheet || bookNumber ? undefined : businessNameOf(source.book) || fileName },
  };
}

// A figure in pounds and pence that came through a link is the same when it is within half a penny.
const SAME_FIGURE = 0.005;

/**
 * The second file of a return, which holds the days that the first one does not, as one of the person's answers.
 * @param {{bundle: object, source: object, fileName: string, fileSha256?: string}} file
 * @param {{periodStart: string, periodEnd: string}} period - the return's
 */
export async function otherFileAnswer({ bundle, source, fileName, fileSha256 }, period, page) {
  if (source.flatRate) throw page.refusal(bundle.flatRateRefusal(source.flatRate, period.periodEnd));
  try {
    const derived = await bundle.deriveVatReturn(source.book, source.lines, period);
    return { fileName, fileSha256, derived: returnOfDerived(derived, vatNumberOf(source.book)) };
  } catch (error) {
    throw page.refusal(`${page.withoutFinalStop(refusalText(error.message))}.`);
  }
}

// The return that the DIYA-GL book of a link gives for the link's period, or null when the book gives none for it. Figures at
// the standard rates are wrong for a book on the VAT Flat Rate Scheme, so a book that leaves the scheme or its percentage out refuses the link.
async function returnOfCarriedBook(bundle, document, { periodStart, periodEnd }, page) {
  try {
    const bytes = new TextEncoder().encode(JSON.stringify(document));
    const { book, lines } = await bundle.readBookSource(bytes, "book.json");
    return returnOfDerived(await bundle.deriveVatReturn(book, lines, { periodStart, periodEnd }), vatNumberOf(book));
  } catch (error) {
    if ([FLAT_RATE_WITHOUT_PERCENTAGE, FLAT_RATE_UNSAID].some((refusal) => refusal.test(error.message))) {
      throw page.refusal(`${refusalText(error.message)}. ${siteText("widget.books-nothing-filled", "Nothing filled.")}`);
    }
    console.warn("The link's figures could not be checked against its DIYA-GL book:", error);
    return null;
  }
}

/**
 * Fills the boxes, the period and the VAT registration number from what a DIYA-GL page or an assistant's link sent, and
 * keeps the book the hand-off carries. The boxes come from that book where it gives them, and from the link where its figures
 * hold another file too.
 * A return that is not whole is refused with a question, as fillVat does it.
 * @returns {Promise<{message: string, fillSource: object, vatNumber?: string, notes: object, figures: object, linkCheck?: {unchecked: boolean, differs: {field: string, link: number, book: number}[]}}>}
 *   figures: what went in the boxes; linkCheck: how the link's figures compare with the book's, when a book came
 */
export async function applyVatHandoff(handoff, page, answers) {
  const { bookId, product, book } = await validBookFields(handoff.carried);
  const { period, hmrcExact, notCovered, sideUnclear, sideUnclearCount, leftOut, leftOutCount, scheme } = handoff;
  let sent = { hmrc: handoff.figures, hmrcExact, ...period, notCovered, sideUnclear, sideUnclearCount, leftOut, leftOutCount, scheme };
  let linkCheck;
  if (book) {
    const bundle = await page.loadBundle();
    const worked = await returnOfCarriedBook(bundle, book, handoff.period, page);
    if (holdsAnotherFile(notCovered)) {
      // The book lacks the other file's lines, so the link's figures stand, and the book says only what is unclear in itself.
      if (worked && sideUnclearCount === 0) sent = { ...sent, sideUnclear: worked.sideUnclear, sideUnclearCount: worked.sideUnclearCount };
      if (worked && leftOutCount === 0) sent = { ...sent, leftOut: worked.leftOut, leftOutCount: worked.leftOutCount };
    } else if (!worked) {
      linkCheck = { unchecked: true, differs: [] };
    } else {
      linkCheck = { unchecked: false, differs: [] };
      linkCheck.differs = page.boxes
        .map((field) => ({ field, link: handoff.figures[field], book: worked.hmrc[field] }))
        .filter((box) => Math.abs(box.link - box.book) >= SAME_FIGURE);
      const saidOn = (days) => notCovered.some(({ from, to, confirmed }) => confirmed && from === days.from && to === days.to);
      sent = { ...worked, notCovered: worked.notCovered.map((days) => ({ ...days, confirmed: saidOn(days) })) };
    }
  }
  page.setField("periodStart", period.periodStart);
  page.setField("periodEnd", period.periodEnd);
  const whole = wholeReturn(sent, answers, handoff.sourceFileName, page);
  const figures = Object.fromEntries(page.boxes.map((field) => [field, whole.hmrc[field]]));
  const keptBookId = book && product ? await keep({ bookId: bookId ?? newBookId(), product, book, source: "handoff" }) : bookId;
  page.boxes.forEach((id) => page.setField(id, page.figureText(figures[id])));
  const vatNumber = vatNumberOf(book?.book);
  const notes = { ...notesOf(whole), numberIsFor: vatNumber ? undefined : businessNameOf(book?.book) || handoff.sourceFileName };
  fillVatNumber(vatNumber, page);
  const fillSource = withoutEmptyFields({
    route: handoff.route,
    fileName: handoff.sourceFileName,
    diyaGlVersion: handoff.packageVersion,
    periodStart: handoff.period.periodStart,
    periodEnd: handoff.period.periodEnd,
    // No lines came with the figures, so they may go in a return for dates near their own, and the form says so.
    figuresOnly: book ? undefined : true,
    bookId: keptBookId,
    product,
    ...whole.said,
  });
  const message = filledMessage(handoff.sourceFileName, handoff.period.periodStart, handoff.period.periodEnd);
  return { message, fillSource, vatNumber, figures, linkCheck, notes };
}
