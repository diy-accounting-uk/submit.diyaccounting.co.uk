// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/vat-whole-period.js
// What the VAT form says when a DIYA-GL book does not say enough for the whole return: the questions asked before any box fills,
// about the days of the period outside the book's year and about entries on the side of a refund, and the list of the lines
// that no box holds.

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

/** Removes the question, when a file, a period or a page change makes it another one's. */
export function clearQuestion(container) {
  container.replaceChildren();
  container.hidden = true;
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
  ask(container, { intro: [element("p", { id: "vatQuestionIntro" }, intro)], legend, choices, problem }, answers);
}

/**
 * Asks whether an entry on the side of a refund, which is no credit note and counts as a sale or a purchase, is a refund.
 * Nothing fills until the person answers.
 * @param {HTMLElement} container
 * @param {object} question
 * @param {{date: string, counterparty?: string, amount: number}[]} question.lines
 * @param {number} [question.count] - all the entries, when lines holds the first of them
 * @param {(isoDate: string) => string} question.dateText
 * @param {{none: () => void, refund: () => string}} answers - as askNotCovered's
 */
export function askSideUnclear(container, { lines, count = lines.length, dateText }, answers) {
  const isOne = count === 1;
  const intro = isOne
    ? siteText(
        "vat.side-unclear-intro-one",
        "Your records count this entry as a sale or a purchase, but it is entered on the side of a refund.",
      )
    : siteText(
        "vat.side-unclear-intro",
        "Your records count these entries as sales or purchases, but they are entered on the side of a refund.",
      );
  const legend = isOne
    ? siteText("vat.side-unclear-ask-one", "Is this entry a refund?")
    : siteText("vat.side-unclear-ask", "Is any of these entries a refund?");
  const choices = [
    ["none", siteText("vat.side-unclear-none", "No. Fill the boxes from my records as they are")],
    ["refund", isOne ? siteText("vat.side-unclear-refund-one", "Yes") : siteText("vat.side-unclear-refund", "Yes")],
  ];
  // The question says why each entry is here, so the list names the entries alone.
  const list = [linesList(lines, dateText), ...firstOf(lines, count)];
  ask(container, { intro: [element("p", { id: "vatQuestionIntro" }, intro), ...list], legend, choices }, answers);
}

// One question with its answers. Each answer waits for the button, so an arrow key among the answers fills nothing.
function ask(container, { intro, legend, choices, problem = "" }, answers) {
  const fieldset = element("fieldset", { "class": "vat-question-answers", "aria-describedby": "vatQuestionIntro" });
  fieldset.append(element("legend", {}, legend));
  choices.forEach(([value, text]) => {
    const label = element("label", { class: "vat-question-choice" });
    label.append(element("input", { type: "radio", name: "vatQuestionAnswer", value }), ` ${text}`);
    fieldset.append(label);
  });
  const problemLine = element("p", { id: "vatQuestionProblem", role: "alert" }, problem);
  const button = element(
    "button",
    { type: "button", id: "vatQuestionContinue", class: "secondary-button" },
    siteText("vat.question-continue", "Continue"),
  );
  button.addEventListener("click", () => {
    const chosen = fieldset.querySelector("input:checked")?.value;
    if (!chosen) {
      problemLine.textContent = siteText("vat.question-choose", "Choose an answer.");
      fieldset.querySelector("input").focus();
      return;
    }
    problemLine.textContent = answers[chosen]() ?? "";
  });
  container.replaceChildren(...intro, fieldset, problemLine, button);
  container.hidden = false;
}

/** What the form says when the missing days are not recorded yet. */
function notRecordedText() {
  return siteText("vat.not-covered-record-first", "Record those days first, then load your records again. Nothing filled.");
}

/** What the form says when an entry is a refund. */
function refundText() {
  return siteText(
    "vat.side-unclear-record",
    "Enter each refund in your records as a credit note, then load your records again. Nothing filled.",
  );
}

// The library gives each reason in English, so the form says the two that it has in the reader's language.
function leftOutReason(reason) {
  if (reason.startsWith("it has no VAT code")) {
    return siteText("vat.left-out-no-code", "it has no VAT code. Add one, and the return counts it.");
  }
  if (reason.startsWith("it is no supply for VAT"))
    return siteText("vat.left-out-no-supply", "its tax code says that it is no supply for VAT.");
  return reason;
}

function linesList(lines, dateText, reasonOf) {
  const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
  const list = element("ul");
  lines.forEach(({ date, counterparty, amount, reason }) => {
    const what = [dateText(date), counterparty, money.format(amount)].filter(Boolean).join(", ");
    list.append(element("li", {}, reasonOf ? `${what}: ${reasonOf(reason)}` : what));
  });
  return list;
}

// Says that a list holds the first of its lines, when a link carried no more.
function firstOf(lines, count) {
  if (count <= lines.length) return [];
  return [element("p", {}, siteText("vat.first-lines", "These are the first {shown} of {count}.", { shown: lines.length, count }))];
}

/**
 * Lists the lines of the book that no box holds, each with its amount and the reason, or empties the list.
 * @param {HTMLElement} container
 * @param {{date: string, counterparty?: string, amount: number, reason: string}[]} leftOut
 * @param {{count?: number, dateText: (isoDate: string) => string}} options - count: all the lines, when leftOut holds the first of them
 */
export function showLeftOut(container, leftOut, { count = leftOut.length, dateText }) {
  container.hidden = leftOut.length === 0;
  if (leftOut.length === 0) {
    container.replaceChildren();
    return;
  }
  const heading =
    count === 1
      ? siteText("vat.left-out-one", "1 line of your records is in no box")
      : siteText("vat.left-out-heading", "{count} lines of your records are in no box", { count });
  container.replaceChildren(element("h4", {}, heading), linesList(leftOut, dateText, leftOutReason), ...firstOf(leftOut, count));
}

/**
 * Shows the question that a fill waits for (lib/vat-whole-return.js), or takes it away when question is null.
 * @param {HTMLElement} container
 * @param {object|null} question
 * @param {{answer: (given: object) => Promise<void>, chooseFile: () => void}} [actions] - what the books card does with an answer
 * @param {{dateText: (isoDate: string) => string, isAnswering: boolean, setAnswering: (isOn: boolean) => void}} page -
 *   isAnswering: this question follows the answer to another
 */
export function showVatQuestion(container, question, actions, { dateText, isAnswering, setAnswering }) {
  if (!question) {
    clearQuestion(container);
    return;
  }
  const answer = async (given) => {
    setAnswering(true);
    try {
      await actions.answer(given);
    } finally {
      setAnswering(false);
    }
  };
  if (question.kind === "days") {
    const answers = { nothing: () => void answer({ nothingOnDays: true }), otherFile: actions.chooseFile, notRecorded: notRecordedText };
    askNotCovered(container, { ...question, dateText }, answers);
  } else {
    askSideUnclear(container, { ...question, dateText }, { none: () => void answer({ noneIsARefund: true }), refund: refundText });
  }
  window.handoffArrival.bringIntoView(container);
  if (isAnswering || question.problem) container.querySelector("input").focus({ preventScroll: true });
}
