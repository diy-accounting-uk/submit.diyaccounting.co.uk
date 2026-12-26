// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/vat-whole-return.js
// Whether a VAT return worked out from a DIYA-GL book is the whole return, for lib/vat-fill.js. While something is open that
// only the person knows, the fill is refused with a `question` that the page asks (lib/vat-whole-period.js):
//   { kind: "days", notCovered, isSpreadsheet, period, problem? }   the days of the period that the records do not hold
//   { kind: "side", lines, count, period }           entries on the side of a refund that are no credit note
// The person's answers, for the period that they were asked about, are
//   { periodStart, periodEnd, nothingOnDays?: true, noneIsARefund?: true, other?: { fileName, fileSha256, derived, vatNumber } }
// where `other` is the second file, which holds the days that the first one does not.

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const DAY_MS = 24 * 60 * 60 * 1000;
const WHOLE_POUND_BOXES = ["totalValueSalesExVAT", "totalValuePurchasesExVAT", "totalValueGoodsSuppliedExVAT", "totalAcquisitionsExVAT"];

const daysIn = (ranges) => ranges.reduce((total, { from, to }) => total + (Date.parse(to) - Date.parse(from)) / DAY_MS + 1, 0);

function inBoth(first, second) {
  return first
    .flatMap((a) => second.map((b) => ({ from: a.from > b.from ? a.from : b.from, to: a.to < b.to ? a.to : b.to })))
    .filter(({ from, to }) => from <= to);
}

const heldFor = (ranges) => ranges.reduce((total, { lines }) => total + lines, 0);

function rangeText({ from, to }) {
  const { dayText } = globalThis.longDate;
  return from === to ? dayText(to) : siteText("widget.date-range", "{start} to {end}", { start: dayText(from), end: dayText(to) });
}

// Why the figures of the second file cannot join the first's, or "" when the two hold each day of the period once.
function whyNotTogether(first, second, fileName) {
  if (first.vatNumber && second.vatNumber && first.vatNumber !== second.vatNumber) {
    return siteText(
      "vat.second-file-other-number",
      "{file} is for VAT registration number {other}, and the first file is for {number}. Choose this business's file.",
      { file: fileName, other: second.vatNumber, number: first.vatNumber },
    );
  }
  const missing = inBoth(first.notCovered, second.notCovered);
  if (missing.length > 0) {
    return siteText("vat.second-file-same-days", "{file} does not hold {days} either. Choose the file that does.", {
      file: fileName,
      days: missing.map(rangeText).join("; "),
    });
  }
  const period = [{ from: first.periodStart, to: first.periodEnd }];
  const twice = daysIn(first.notCovered) + daysIn(second.notCovered) !== daysIn(period);
  if (twice || heldFor(first.notCovered) > 0 || heldFor(second.notCovered) > 0) {
    return siteText(
      "vat.second-file-counts-twice",
      "Both files hold entries for the same days, so a sale could count twice. Put this period's entries in one DIYA-GL book and load that.",
    );
  }
  if (first.scheme !== second.scheme) {
    return siteText(
      "vat.second-file-other-scheme",
      "Only one of the two files is on the VAT Flat Rate Scheme. Correct the other one first.",
    );
  }
  return "";
}

// The sum of two amounts of money is settled to a millionth, so that 0.1 and 0.4 of a pound make a half.
const settled = (amount) => Number(amount.toFixed(6));

// To the pound, with a half away from zero, as the engine rounds one file.
function toThePound(amount) {
  const size = Math.round(Math.abs(settled(amount)));
  return amount < 0 && size > 0 ? -size : size;
}

function exactFigure(whole, field) {
  const figure = whole.hmrcExact?.[field];
  if (!Number.isFinite(figure)) throw new Error(`The VAT return of one file has no exact figure for ${field}`);
  return figure;
}

// Boxes 6 to 9 are whole pounds, so the exact figures add up and the sum is rounded: two rounded figures can be a pound out.
function together(first, second) {
  const hmrcExact = Object.fromEntries(
    WHOLE_POUND_BOXES.map((field) => [field, settled(exactFigure(first, field) + exactFigure(second, field))]),
  );
  const hmrc = Object.fromEntries(
    Object.entries(first.hmrc).map(([field, value]) => [
      field,
      WHOLE_POUND_BOXES.includes(field) ? toThePound(hmrcExact[field]) : Math.round((value + second.hmrc[field]) * 100) / 100,
    ]),
  );
  return {
    ...first,
    hmrc,
    hmrcExact,
    notCovered: [],
    sideUnclear: [...first.sideUnclear, ...second.sideUnclear],
    sideUnclearCount: first.sideUnclearCount + second.sideUnclearCount,
    leftOut: [...first.leftOut, ...second.leftOut],
    leftOutCount: first.leftOutCount + second.leftOutCount,
    isNil: first.isNil && second.isNil,
  };
}

/** A return that the engine worked out from a book's lines, in the form that wholeReturn takes. */
export function returnOfDerived(derived, vatNumber) {
  const { hmrc, hmrcExact, periodStart, periodEnd, notCovered, sideUnclear, leftOut, scheme, lines } = derived;
  return {
    hmrc,
    hmrcExact,
    periodStart,
    periodEnd,
    notCovered,
    sideUnclear,
    sideUnclearCount: sideUnclear.length,
    leftOut,
    leftOutCount: leftOut.length,
    scheme,
    vatNumber,
    isNil: Object.values(lines).every((boxLines) => boxLines.length === 0),
  };
}

/** Whether the figures of a link hold lines of another file, which the DIYA-GL book that came with the link does not. */
export const holdsAnotherFile = (notCovered) => notCovered.some(({ linesFromAnotherBook }) => linesFromAnotherBook !== undefined);

// What the fill's source keeps of the days outside the book's year: nothing happened on them, the book's own lines for them
// are all there were, or the lines for them came from another file.
function saidOfDays(notCovered) {
  const said = { nothingOn: [], allHeldOn: [], otherFileOn: [] };
  notCovered.forEach(({ from, to, lines, linesFromAnotherBook }) => {
    if (linesFromAnotherBook !== undefined) said.otherFileOn.push({ from, to, lines: linesFromAnotherBook });
    else if (lines > 0) said.allHeldOn.push({ from, to, lines });
    else said.nothingOn.push({ from, to });
  });
  return Object.fromEntries(Object.entries(said).filter(([, days]) => days.length > 0));
}

/**
 * The whole return, once every question is answered.
 * @param {object} first - what returnOfDerived answers, or the same of a link
 * @param {object} [given] - the person's answers, which count for their own period only
 * @param {string} fileName
 * @param {{refusal: (text: string) => Error}} page
 * @returns {object} the return, with `said`: what the fill's source keeps of the answers
 * @throws {Error} the page's refusal, with the `question` that is open
 */
export function wholeReturn(first, given, fileName, page) {
  const { periodStart, periodEnd } = first;
  const answers = given?.periodStart === periodStart && given?.periodEnd === periodEnd ? given : {};
  const period = { periodStart, periodEnd };
  const text = siteText("vat.books-answer-question", "Answer the question about {file} and the boxes fill. Nothing filled yet.", {
    file: fileName,
  });
  const asks = (question) => Object.assign(page.refusal(text), { question: { ...question, period } });

  let whole = first;
  const said = {};
  if (first.notCovered.length > 0) {
    const daysQuestion = { kind: "days", notCovered: first.notCovered, isSpreadsheet: Boolean(first.isSpreadsheet) };
    if (answers.other) {
      const problem = whyNotTogether(first, answers.other.derived, answers.other.fileName);
      if (problem) throw asks({ ...daysQuestion, problem });
      whole = together(first, answers.other.derived);
      said.otherFileName = answers.other.fileName;
      said.otherFileSha256 = answers.other.fileSha256;
    } else if (answers.nothingOnDays || first.notCovered.every(({ confirmed }) => confirmed)) {
      Object.assign(said, saidOfDays(first.notCovered));
    } else {
      throw asks(daysQuestion);
    }
  }
  if (whole.sideUnclearCount > 0) {
    if (!answers.noneIsARefund) throw asks({ kind: "side", lines: whole.sideUnclear, count: whole.sideUnclearCount });
    said.notRefunds = whole.sideUnclearCount;
  }
  return { ...whole, said };
}

/** What the form shows of the return beside its boxes. */
export function notesOf({ scheme, leftOut, leftOutCount }) {
  return { scheme, leftOut, leftOutCount };
}
