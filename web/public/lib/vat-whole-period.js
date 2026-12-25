// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/vat-whole-period.js
// What the VAT form asks when a DIYA-GL book does not hold every day of the period: the question about the days outside the
// book's year, asked before any box fills. The other question and the list of lines in no box are in lib/records-questions.js.

import { ask, showQuestion } from "./records-questions.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const DAY_MS = 24 * 60 * 60 * 1000;

function dayAfter(isoDate, days) {
  return new Date(Date.parse(isoDate) + days * DAY_MS).toISOString().slice(0, 10);
}

function element(tag, attributes = {}, text) {
  const node = document.createElement(tag);
  Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
  if (text !== undefined) node.textContent = text;
  return node;
}

// Which end of the period is outside the year of the records, in one sentence for each.
function yearSentences({ notCovered, period: { periodStart, periodEnd }, isSpreadsheet }, dateText) {
  return notCovered.map(({ from, to }) => {
    if (to === periodEnd && from !== periodStart) {
      const values = { end: dateText(periodEnd), last: dateText(dayAfter(from, -1)) };
      return isSpreadsheet
        ? siteText("vat.not-covered-sheet-end", "This VAT period runs to {end}, and this spreadsheet ends on {last}.", values)
        : siteText("vat.not-covered-end", "This VAT period runs to {end}, and this DIYA-GL book ends on {last}.", values);
    }
    const values = { start: dateText(periodStart), first: dateText(dayAfter(to, 1)) };
    return isSpreadsheet
      ? siteText("vat.not-covered-sheet-start", "This VAT period starts on {start}, and this spreadsheet starts on {first}.", values)
      : siteText("vat.not-covered-start", "This VAT period starts on {start}, and this DIYA-GL book starts on {first}.", values);
  });
}

// "1 to 30 April 2026": the days of one month name it once, and of one year the year.
function shortRange({ from, to }, dateText) {
  if (from === to) return dateText(to);
  const day = from.slice(0, 7) === to.slice(0, 7) ? String(Number(from.slice(8))) : globalThis.longDate.dayText(from, { withYear: false });
  const start = from.slice(0, 4) === to.slice(0, 4) ? day : dateText(from);
  return siteText("widget.date-range", "{start} to {end}", { start, end: dateText(to) });
}

function heldSentence(count, days) {
  return count === 1
    ? siteText("vat.not-covered-one-line", "It holds only 1 line for {days}.", { days })
    : siteText("vat.not-covered-lines", "It holds only {count} lines for {days}.", { count, days });
}

/**
 * Asks about the days of the period that the book does not hold. Nothing fills until the person answers.
 * @param {HTMLElement} container
 * @param {object} question
 * @param {{from: string, to: string, lines: number}[]} question.notCovered
 * @param {{periodStart: string, periodEnd: string}} question.period
 * @param {(isoDate: string) => string} question.dateText
 * @param {boolean} [question.isSpreadsheet] - the person loaded a spreadsheet and may never have made a DIYA-GL book
 * @param {string} [question.problem] - why the answer before did not do
 * @param {{nothing: () => void, otherFile: () => void, notRecorded: () => string}} answers - what each answer does; the text it
 *   gives back stands under the answers
 */
export function askNotCovered(container, { notCovered, period, isSpreadsheet = false, dateText, problem }, answers) {
  const days = notCovered.map((range) => shortRange(range, dateText)).join("; ");
  const held = notCovered.reduce((total, { lines }) => total + lines, 0);
  const intro = [...yearSentences({ notCovered, period, isSpreadsheet }, dateText), ...(held > 0 ? [heldSentence(held, days)] : [])].join(
    " ",
  );
  const legend =
    held > 0
      ? siteText("vat.not-covered-ask-else", "Did the business sell or buy anything else on those days?")
      : siteText("vat.not-covered-ask", "Did the business sell or buy anything from {days}?", { days });
  const choices = [
    [
      "nothing",
      isSpreadsheet
        ? siteText("vat.not-covered-sheet-no", "No. Fill the boxes from this spreadsheet")
        : siteText("vat.not-covered-no", "No. Fill the boxes from this DIYA-GL book"),
    ],
    ["otherFile", siteText("vat.not-covered-other-file", "Yes, and it is in another DIYA-GL book or spreadsheet")],
    ["notRecorded", siteText("vat.not-covered-not-recorded", "Yes, and it is not recorded yet")],
  ];
  ask(container, { intro: [element("p", { id: "recordsQuestionIntro" }, intro)], legend, choices, problem }, answers);
}

/** What the form says when the missing days are not recorded yet. */
function notRecordedText() {
  return siteText("vat.not-covered-record-first", "Record those days first, then load your records again. Nothing filled.");
}

/**
 * Shows the question that a VAT fill waits for (lib/vat-whole-return.js), or takes it away when question is null. The
 * parameters are those of showQuestion.
 */
export function showVatQuestion(container, question, actions, page) {
  const days = (box, asked, answer, { chooseFile }) =>
    askNotCovered(box, asked, { nothing: () => void answer({ nothingOnDays: true }), otherFile: chooseFile, notRecorded: notRecordedText });
  showQuestion(container, question, actions, page, { days });
}
