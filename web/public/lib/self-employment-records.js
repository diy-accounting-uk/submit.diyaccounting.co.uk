// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/self-employment-records.js
// The records part of the self-employment quarterly update and of its amendment: the "Fill from your records" card, the
// read-only figures and where they came from. Figures for one period never go to HMRC under another: a change of the
// tax year or the period empties them, and a change back puts them there again.

import { showDifferences, showLeftOut, showQuestion } from "./records-questions.js";
import { recordsStatement } from "./records-statement.js";
import { mountExpenseBasis } from "./self-employment-expense-basis.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const byId = (id) => document.getElementById(id);
const dayText = (isoDate) => window.longDate.dayText(isoDate);
const PERIOD_FIELDS = ["taxYear", "periodStartDate", "periodEndDate", "periodId"];

function emptiedText({ wholeYear, taxYear, periodStart, periodEnd }) {
  const filled = wholeYear
    ? siteText("itsa.records-whole-year", "the whole of {year}", { year: taxYear })
    : siteText("widget.date-range", "{start} to {end}", { start: dayText(periodStart), end: dayText(periodEnd) });
  return siteText(
    "itsa.records-emptied",
    "The figures were for {filled}, and the form is now for another period, so they are blank. Load your records for this period.",
    { filled },
  );
}

/**
 * Mounts the card and the statement of a quarterly form.
 * @param {{periodEnd: () => string}} form - the period end the form names, or "" for none
 * @returns {{fillSource: () => object|null, requireFill: () => boolean, restore: (fillSource: object) => void, reset: () => void}}
 */
export function mountPeriodRecords({ periodEnd }) {
  const { EXPENSE_IDS, DISALLOWABLE_IDS } = window.selfEmploymentExpenses;
  const figures = ["turnover", "otherIncome", ...EXPENSE_IDS, ...DISALLOWABLE_IDS].map(byId);
  const statement = recordsStatement(byId("recordsFigures"), { dateText: dayText });
  const basis = mountExpenseBasis(byId("expenseBasis"), () => {
    statement.showFilled(fill);
    showNotes(notes);
  });
  const questionBox = byId("recordsQuestion");
  let fill = null;
  let notes = {};
  let emptied = null;
  let question = null;
  let isAnswering = false;
  // The card's drop zone is there once this function has mounted the card. The form works with no picture.
  const picture = import("./itsa-workbook-picture.js")
    .then(({ mountItsaWorkbookPicture }) => mountItsaWorkbookPicture(byId("booksImportDrop")))
    .catch((error) => {
      console.error("The workbook picture did not load", error);
      return null;
    });
  const putPictureAway = async (fillSource) => (await picture)?.figuresFilled(fillSource);
  const showPicture = async () => (await picture)?.figuresGone();

  function isForTheForm(fillSource) {
    if (byId("taxYear").value !== fillSource.taxYear) return false;
    if (fillSource.wholeYear) return !periodEnd();
    const start = byId("periodStartDate");
    return periodEnd() === fillSource.periodEnd && (!start || start.value === fillSource.periodStart);
  }

  // What the records leave open belongs to the expenses on the form: each by itself, or one total.
  function showNotes({ single = {}, total = {} } = {}) {
    const { leftOut = [], differences = [] } = basis.isTotal() ? total : single;
    showLeftOut(byId("recordsLeftOut"), leftOut, { dateText: dayText, isUpdate: true });
    showDifferences(byId("recordsDifferences"), differences);
  }

  function ask(asked, actions) {
    question = asked;
    showQuestion(questionBox, asked, actions, { dateText: dayText, isAnswering, setAnswering: (isOn) => (isAnswering = isOn) });
  }

  // The figures of the records before go while the person has a question to answer.
  function emptyForQuestion() {
    empty();
    emptied = null;
    window.handoffArrival?.clear();
    statement.showEmpty();
  }

  function empty() {
    figures.forEach((input) => (input.value = ""));
    fill = null;
    basis.show();
    showNotes();
    showPicture();
  }

  function periodChanged() {
    if (fill && !isForTheForm(fill)) {
      emptied = { fill, notes, values: figures.map((input) => input.value) };
      empty();
      window.handoffArrival?.clear();
      byId("booksImportStatus")?.replaceChildren();
      statement.showEmpty(emptiedText(emptied.fill));
    } else if (emptied && isForTheForm(emptied.fill)) {
      figures.forEach((input, index) => (input.value = emptied.values[index]));
      filled(emptied.fill, emptied.notes);
    }
  }

  function filled(fillSource, fillNotes = {}) {
    fill = fillSource;
    notes = fillNotes;
    emptied = null;
    putPictureAway(fillSource);
    basis.show(fillSource.expenses);
    statement.showFilled(fillSource);
    showNotes(fillNotes);
    // The question goes with its answer, so the focus goes to the line that says that the figures show.
    if (isAnswering) byId("recordsFigures").querySelector("[data-records-line]").focus({ preventScroll: true });
    // The error summary clears a line on its field's change event; a fill is the change for the choose button.
    byId("booksImportChoose")?.dispatchEvent(new Event("change"));
  }

  // The form empties before the card, which listens after it, fills again for the new period from a file it holds.
  for (const field of PERIOD_FIELDS.map(byId).filter(Boolean)) {
    field.addEventListener("input", periodChanged);
    field.addEventListener("change", periodChanged);
  }
  statement.showEmpty();
  window.booksImport.mount(byId("booksImport"), {
    kind: "itsa-quarterly",
    periodEnd,
    onRecordsFill: filled,
    onFillWaits: emptyForQuestion,
    onQuestion: ask,
    // Brings the line that says why onto the screen: it stands under the picture.
    onNothingFilled: () => picture,
  });

  return {
    fillSource: () => fill && { ...fill, choseTotal: basis.choseTotal() },
    /** Whether the form holds figures to send; when it holds none, says so at the top with a link to the card. */
    requireFill() {
      if (byId("turnover").value !== "") return true;
      if (question) {
        window.formErrors.showFormErrors([
          {
            input: questionBox.querySelector("input"),
            message: siteText("itsa.records-answer-first", "Answer the question about your records first"),
            passes: () => question === null,
          },
        ]);
        return false;
      }
      window.formErrors.showFormErrors([
        {
          input: byId("booksImportChoose") ?? byId("turnover"),
          message: siteText("itsa.records-fill-first", "Fill the figures from your records: choose your spreadsheet or your DIYA-GL book"),
          passes: () => byId("turnover").value !== "",
        },
      ]);
      return false;
    },
    /** Shows a fill whose figures are back in the fields. */
    restore(fillSource) {
      basis.choose(Boolean(fillSource.choseTotal));
      filled(fillSource);
    },
    reset() {
      empty();
      basis.reset();
      emptied = null;
      byId("booksImportStatus")?.replaceChildren();
      statement.showEmpty();
    },
  };
}

/**
 * Shows the running total that HMRC holds, to compare with the records. The one figure that the person types, the tax
 * taken off their income, goes in its field, because an update without it would take it away from HMRC's total.
 * @param {HTMLElement} container
 * @param {{periodIncome?: object, periodExpenses?: object, periodDisallowableExpenses?: object}} total
 */
export function showCurrentTotal(container, { periodIncome = {}, periodExpenses = {}, periodDisallowableExpenses = {} }) {
  const { ITEMISED_FIELDS, DISALLOWABLE_FIELDS, CONSOLIDATED_FIELD } = window.selfEmploymentExpenses;
  const rows = [
    ["turnover", siteText("itsa.result-turnover", "Turnover"), periodIncome.turnover],
    ["other", siteText("itsa.result-other-income", "Other income"), periodIncome.other],
    ["taxTakenOffTradingIncome", siteText("itsa.current-total-tax", "Tax taken off trading income"), periodIncome.taxTakenOffTradingIncome],
    [CONSOLIDATED_FIELD, siteText("itsa.current-total-expenses", "Total expenses"), periodExpenses[CONSOLIDATED_FIELD]],
    ...ITEMISED_FIELDS.map(({ id, label }) => [id, label, periodExpenses[id]]),
    ...DISALLOWABLE_FIELDS.map(({ id, label }) => [id, label, periodDisallowableExpenses[id]]),
  ]
    .filter(([, , value]) => typeof value === "number")
    .map(([field, label, value]) => ({ field, label, value, kind: "money" }));
  window.HmrcFieldTable.mountFieldTable(container, rows, {
    caption: siteText("itsa.current-total-caption", "What HMRC has for this year"),
  });
  if (typeof periodIncome.taxTakenOffTradingIncome === "number") {
    byId("taxTakenOffTradingIncome").value = periodIncome.taxTakenOffTradingIncome;
  }
}
