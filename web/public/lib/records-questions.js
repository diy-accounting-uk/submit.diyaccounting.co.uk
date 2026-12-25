// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/records-questions.js
// What a form says when the person's records leave something open, for the VAT return and the Income Tax quarterly update: a
// question asked before any figure fills, the lines that the form does not count, and the figures that are not the
// spreadsheet's own.

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

function element(tag, attributes = {}, text) {
  const node = document.createElement(tag);
  Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
  if (text !== undefined) node.textContent = text;
  return node;
}

const money = (amount) => new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(amount);

/**
 * Asks whether an entry on the side of a refund, which is no credit note and counts as a sale or a purchase, is a refund.
 * Nothing fills until the person answers.
 * @param {HTMLElement} container
 * @param {object} question
 * @param {{date: string, counterparty?: string, amount: number}[]} question.lines
 * @param {number} [question.count] - all the entries, when lines holds the first of them
 * @param {(isoDate: string) => string} question.dateText
 * @param {{none: () => void, refund: () => string}} answers - what each answer does; the text it gives back stands under the
 *   answers
 */
function askSideUnclear(container, { lines, count = lines.length, dateText }, answers) {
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
    ["none", siteText("vat.side-unclear-none", "No. Fill the form from my records as they are")],
    ["refund", isOne ? siteText("vat.side-unclear-refund-one", "Yes") : siteText("vat.side-unclear-refund", "Yes")],
  ];
  // The question says why each entry is here, so the list names the entries alone.
  const list = [linesList(lines, dateText), ...firstOf(lines, count)];
  ask(container, { intro: [element("p", { id: "recordsQuestionIntro" }, intro), ...list], legend, choices }, answers);
}

/**
 * One question with its answers. Each answer waits for the button, so an arrow key among the answers fills nothing.
 * @param {HTMLElement} container
 * @param {{intro: HTMLElement[], legend: string, choices: [string, string][], problem?: string}} question - the first node of
 *   intro has the id recordsQuestionIntro
 * @param {Object<string, () => string|void>} answers - by choice; the text that one gives back stands under the answers
 */
export function ask(container, { intro, legend, choices, problem = "" }, answers) {
  const fieldset = element("fieldset", { "class": "records-question-answers", "aria-describedby": "recordsQuestionIntro" });
  fieldset.append(element("legend", {}, legend));
  choices.forEach(([value, text]) => {
    const label = element("label", { class: "records-question-choice" });
    label.append(element("input", { type: "radio", name: "recordsQuestionAnswer", value }), ` ${text}`);
    fieldset.append(label);
  });
  const problemLine = element("p", { id: "recordsQuestionProblem", role: "alert" }, problem);
  const button = element(
    "button",
    { type: "button", id: "recordsQuestionContinue", class: "secondary-button" },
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

/** What the form says when an entry is a refund. */
function refundText() {
  return siteText(
    "vat.side-unclear-record",
    "Enter each refund in your records as a credit note, then load your records again. Nothing filled.",
  );
}

/**
 * Shows the question that a fill waits for, or takes it away when question is null.
 * @param {HTMLElement} container
 * @param {object|null} question - of kind "side", or of a kind that askers has
 * @param {{answer: (given: object) => Promise<void>, chooseFile: () => void}} [actions] - what the books card does with an answer
 * @param {{dateText: (isoDate: string) => string, isAnswering: boolean, setAnswering: (isOn: boolean) => void}} page -
 *   isAnswering: this question follows the answer to another
 * @param {Object<string, (container: HTMLElement, question: object, answer: (given: object) => Promise<void>, actions: object) => void>} [askers]
 */
export function showQuestion(container, question, actions, { dateText, isAnswering, setAnswering }, askers = {}) {
  if (!question) {
    container.replaceChildren();
    container.hidden = true;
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
  if (question.kind === "side") {
    askSideUnclear(container, { ...question, dateText }, { none: () => void answer({ noneIsARefund: true }), refund: refundText });
  } else askers[question.kind](container, { ...question, dateText }, answer, actions);
  window.handoffArrival.bringIntoView(container);
  if (isAnswering || question.problem) container.querySelector("input").focus({ preventScroll: true });
}

function linesList(lines, dateText, reasonOf) {
  const list = element("ul");
  lines.forEach(({ date, counterparty, amount, reason }) => {
    const what = [dateText(date), counterparty, money(amount)].filter(Boolean).join(", ");
    list.append(element("li", {}, reasonOf ? `${what}: ${reasonOf(reason)}` : what));
  });
  return list;
}

// Says that a list holds the first of its lines, when a link carried no more.
function firstOf(lines, count) {
  if (count <= lines.length) return [];
  return [element("p", {}, siteText("vat.first-lines", "These are the first {shown} of {count}.", { shown: lines.length, count }))];
}

// The library gives each reason in English, so the forms say the ones that it has in the reader's language.
const LEFT_OUT_REASONS = [
  ["it has no VAT code", () => siteText("vat.left-out-no-code", "it has no VAT code. Add one, and the return counts it.")],
  [
    "it states VAT on a bank line",
    () =>
      siteText(
        "vat.left-out-bank-vat",
        "it states VAT on a bank line, and the boxes take sales and purchases alone. Enter the cost as a purchase, or the income as a sale, with that VAT.",
      ),
  ],
  [
    "it states VAT on a journal line",
    () =>
      siteText(
        "vat.left-out-journal-vat",
        "it states VAT on a journal line, and the boxes take sales and purchases alone. Enter it as a purchase when you claim the VAT, or as a sale when you owe it.",
      ),
  ],
  ["it is no supply for VAT", () => siteText("vat.left-out-no-supply", "its tax code says that it is no supply for VAT.")],
  ["its date is outside the book's year", () => siteText("itsa.left-out-other-year", "its date is outside the year of your records.")],
  ["its date is outside", () => siteText("itsa.left-out-other-days", "its date is outside the year that the update covers.")],
  ["no figure of the update reads its account", () => siteText("itsa.left-out-no-figure", "no figure of the update takes its account.")],
  [
    "it is other business income",
    () =>
      siteText("itsa.left-out-once-a-year", "it goes to HMRC once a year, in the annual submission, as “{field}”.", {
        field: siteText("itsa.field-outstanding-business-income", "Outstanding business income"),
      }),
  ],
];

const inReadersWords = (reasons, reason) => reasons.find(([start]) => reason.startsWith(start))?.[1]() ?? reason;

/**
 * Lists the lines of the records that the form does not count, each with its amount and the reason, or empties the list.
 * @param {HTMLElement} container
 * @param {{date: string, counterparty?: string, amount: number, reason: string}[]} leftOut
 * @param {{count?: number, dateText: (isoDate: string) => string, isUpdate?: boolean}} options - count: all the lines, when leftOut holds
 *   the first of them; isUpdate: the form is an Income Tax update, which has figures and no boxes
 */
export function showLeftOut(container, leftOut, { count = leftOut.length, dateText, isUpdate = false }) {
  container.hidden = leftOut.length === 0;
  if (leftOut.length === 0) {
    container.replaceChildren();
    return;
  }
  const list = linesList(leftOut, dateText, (reason) => inReadersWords(LEFT_OUT_REASONS, reason));
  container.replaceChildren(element("h4", {}, leftOutHeading(count, isUpdate)), list, ...firstOf(leftOut, count));
}

function leftOutHeading(count, isUpdate) {
  if (isUpdate) {
    return count === 1
      ? siteText("itsa.left-out-one", "1 line of your records is not in these figures")
      : siteText("itsa.left-out-heading", "{count} lines of your records are not in these figures", { count });
  }
  return count === 1
    ? siteText("vat.left-out-one", "1 line of your records is in no box")
    : siteText("vat.left-out-heading", "{count} lines of your records are in no box", { count });
}

const DIFFERENCE_REASONS = [
  [
    "interest or a charge paid back",
    () => siteText("itsa.difference-paid-back", "interest or a charge that was paid back is taken off here."),
  ],
  ["a charge on the cash account", () => siteText("itsa.difference-cash-charge", "a charge on the cash account is counted here.")],
  ["loan interest", () => siteText("itsa.difference-loan-interest", "it counts loan interest with professional fees.")],
  [
    "business entertainment, which the workbook counts whole",
    () => siteText("itsa.difference-entertainment-twice", "it takes advertising's part off business entertainment as well."),
  ],
  [
    "business entertainment",
    () => siteText("itsa.difference-entertainment", "it has no column for business entertainment. None of it can be claimed."),
  ],
  [
    "the share of the expense",
    () => siteText("itsa.difference-share", "it has no column for the part of an expense that cannot be claimed."),
  ],
  [
    "the workbook has one column for bank interest and bank charges",
    () => siteText("itsa.difference-one-bank-column", "it has one column for bank interest and bank charges. HMRC has a figure for each."),
  ],
  ["the workbook prints the year in whole pounds", () => siteText("itsa.difference-whole-pounds", "it has the year in whole pounds.")],
];

/**
 * Lists the figures that are not the spreadsheet's own, each with both amounts and why, or empties the list.
 * @param {HTMLElement} container
 * @param {{label: string, figure: number, workbookFigure: number, reasons: string[]}[]} differences
 */
export function showDifferences(container, differences) {
  container.hidden = differences.length === 0;
  if (differences.length === 0) {
    container.replaceChildren();
    return;
  }
  const list = element("ul");
  differences.forEach(({ label, figure, workbookFigure, reasons }) => {
    const amounts = siteText("itsa.difference-amounts", "{figure}: {here} here, {there} in your spreadsheet", {
      figure: label,
      here: money(figure),
      there: money(workbookFigure),
    });
    const why = reasons.map((reason) => inReadersWords(DIFFERENCE_REASONS, reason)).join(" ");
    list.append(element("li", {}, why ? `${amounts}: ${why}` : `${amounts}.`));
  });
  const heading =
    differences.length === 1
      ? siteText("itsa.difference-one", "1 figure is not your spreadsheet's")
      : siteText("itsa.difference-heading", "{count} figures are not your spreadsheet's", { count: differences.length });
  container.replaceChildren(element("h4", {}, heading), list);
}
