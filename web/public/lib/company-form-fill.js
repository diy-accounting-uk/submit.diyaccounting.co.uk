// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/company-form-fill.js
// Loads a file into a company form, and takes it out again. Each field that a file fills is remembered with what it held
// before and the value the file gave it. A new file first puts back what the last one changed and the person left alone,
// then fills its own, and what the person gave stays or goes by the field's kind in company-form-fields.js. A file that is
// refused puts back everything that the last one changed, so that none of its figures is left to send.

import { kindOfField, startOfField } from "./company-form-fields.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const MOST_NAMED = 12;
// The loan questions start at No, so No is no answer to keep.
const LOAN_ANSWERED_NO = /^(loansMade|releasedBeforeEnd|repaidSince)(Ap2)?No$/;
const isChoice = (input) => input.type === "checkbox" || input.type === "radio";
const fieldsOf = () =>
  Array.from((document.getElementById("formView") ?? document).querySelectorAll("input[id], select[id], textarea[id]"));
const valueOf = (input) => (isChoice(input) ? String(input.checked) : input.value.replaceAll(",", "").trim());

// What the last file changed: each field with the state it had before, and the value the file gave it.
const filledFields = new Map();
let priorNotesBefore = null;
let filledFrom = null;
const isFromFile = (input) => filledFields.has(input) && filledFields.get(input).fileValue === valueOf(input);

function stateOf(field) {
  if (field.tagName === "P") return { text: field.textContent, hidden: field.hidden };
  const { priorYearSource, priorYearFigure } = field.dataset;
  return { value: isChoice(field) ? String(field.checked) : field.value, priorYearSource, priorYearFigure };
}

// Whether a field holds no answer: empty, unticked, nil, or as the form draws it.
function isNil(form, input) {
  if (isChoice(input)) return !input.checked || LOAN_ANSWERED_NO.test(input.id);
  const value = valueOf(input);
  return value === "" || value === startOfField(form, input) || (input.tagName === "INPUT" && Number(value) === 0);
}

// The page fills some fields after others, such as an advance's usual terms, with no event, and takes an event as an answer
// of the person's. A field filled with no event goes back with none.
const setByPage = new WeakSet();

function put(input, value) {
  if (isChoice(input)) input.checked = value === "true";
  else input.value = value;
  if (setByPage.has(input)) return;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

const startState = (form, input) => ({ value: isChoice(input) ? String(input.defaultChecked) : startOfField(form, input) });

function putBack(field, state) {
  if (field.tagName === "P") {
    field.textContent = state.text;
    field.hidden = state.hidden;
    return;
  }
  put(field, state.value);
  for (const name of ["priorYearSource", "priorYearFigure"]) {
    if (state[name] === undefined) delete field.dataset[name];
    else field.dataset[name] = state[name];
  }
}

// The lines that name the source of last year's figures (lib/prior-year-column.js).
function priorNotes() {
  const lines = Array.from(document.querySelectorAll(".prior-year-source"), (line) => ({ line, next: line.nextSibling }));
  const note = document.getElementById("priorYearNote");
  return { lines, note, parts: note ? Array.from(note.childNodes) : [], hidden: note?.hidden };
}

function putPriorNotesBack({ lines, note, parts, hidden }) {
  document.querySelectorAll(".prior-year-source").forEach((line) => line.remove());
  lines.forEach(({ line, next }) => next?.before(line));
  if (!note) return;
  note.replaceChildren(...parts);
  note.hidden = hidden;
}

// Puts the fields back as they were before the last file. A choice shows or hides its section and can empty it, so the
// choices go back before the figures.
function putFieldsBack(fields) {
  const inPage = fields.filter((field) => field.isConnected);
  for (const field of [...inPage.filter(isChoice), ...inPage.filter((field) => !isChoice(field))]) {
    putBack(field, filledFields.get(field).before);
  }
  if (priorNotesBefore && inPage.some((field) => /prior/i.test(field.id))) putPriorNotesBack(priorNotesBefore);
}

/** Forgets the last file, for a form that starts again. */
export function forgetFill() {
  filledFields.clear();
  priorNotesBefore = null;
  filledFrom = null;
}

/**
 * Puts the form back as it was before the last file filled it.
 * @returns {string|null} the name of the file whose figures are gone, or null when no file had filled the form
 */
export function takeOutFill() {
  const file = filledFrom;
  putFieldsBack(Array.from(filledFields.keys()));
  removeEmptyRows();
  forgetFill();
  return file;
}

const inFirstLoan = (id) => /^loan(Name|Amount)1$/.test(id);

// Whether the first loan is one that a file gave and the person left as it was. The answers that the person then gave
// about it, its repayments among them, belong to it.
function loanIsFromFile(form, fields) {
  const first = fields.filter(({ id }) => form === "ct600" && inFirstLoan(id));
  return first.length === 2 && first.every((input) => !isNil(form, input) && isFromFile(input));
}

// A list row that a file added has nothing in it once the file's values are out.
function removeEmptyRows() {
  for (const row of document.querySelectorAll("#securedDebtRows .repeated-row")) {
    const empty = Array.from(row.querySelectorAll("[data-row-field]")).every((box) => box.tagName === "SELECT" || valueOf(box) === "");
    if (empty) row.querySelector(".repeated-row-remove")?.click();
  }
}

// Takes out what the last file put on the form and nobody changed. What the person changed since is their own.
function dropEarlierFile(form, fields) {
  const wholeLoan = loanIsFromFile(form, fields);
  const ofLoan = fields.filter((input) => kindOfField(form, input.id) === "loan");
  putFieldsBack(
    Array.from(filledFields.keys()).filter((field) => field.tagName === "P" || isFromFile(field) || (wholeLoan && ofLoan.includes(field))),
  );
  if (wholeLoan) for (const input of ofLoan) if (!filledFields.has(input) && !isNil(form, input)) putBack(input, startState(form, input));
  removeEmptyRows();
  forgetFill();
}

// Runs the fill and answers the fields it put a value in: every one that heard a change, or changed without one.
async function fieldsFilledBy(apply) {
  const filled = new Set();
  const before = new Map(fieldsOf().map((input) => [input, valueOf(input)]));
  const hear = ({ target }) => filled.add(target);
  const hearText = ({ detail }) => {
    for (const [id] of detail.entries) {
      const text = document.getElementById(id);
      if (text?.tagName === "P") filledFields.set(text, { before: stateOf(text) });
    }
  };
  document.addEventListener("input", hear, true);
  document.addEventListener("change", hear, true);
  document.addEventListener("entriesapplying", hearText, true);
  let result;
  try {
    result = await apply();
  } finally {
    document.removeEventListener("input", hear, true);
    document.removeEventListener("change", hear, true);
    document.removeEventListener("entriesapplying", hearText, true);
  }
  for (const input of fieldsOf()) {
    if (filled.has(input)) setByPage.delete(input);
    else if (before.has(input) && before.get(input) !== valueOf(input)) {
      setByPage.add(input);
      filled.add(input);
    }
  }
  return { result, filled };
}

function nameOf(input) {
  const label = document.querySelector(`label[for="${input.id}"]`);
  return (label?.dataset.plainLabel ?? label?.textContent ?? input.id).replace(/\s+/g, " ").trim();
}

// The names of the fields that stayed. The card asks about the dormant box in a sentence of its own. The prior-year columns and the loans are many fields, so each has one name.
function namesOf(form, kept) {
  const kinds = new Set(kept.map((input) => kindOfField(form, input.id)));
  const single = kept.filter(
    (input) => input.id !== "dormant" && !["prior", "loan"].includes(kindOfField(form, input.id)) && !input.closest("[hidden]"),
  );
  return [
    ...new Set(single.map(nameOf)),
    ...(kinds.has("prior") && form === "ct600" ? [siteText("ch.books-kept-prior", "the prior year's figures")] : []),
    ...(kinds.has("loan") ? [siteText("ch.books-kept-loans", "the loans to participators")] : []),
  ];
}

function keptSentence(form, kept, fileName) {
  const names = namesOf(form, kept);
  if (names.length === 0) return "";
  const shown = names.slice(0, MOST_NAMED).join("; ");
  const fields =
    names.length > MOST_NAMED
      ? siteText("ch.books-kept-more", "{shown}; and {count} more", { shown, count: names.length - MOST_NAMED })
      : shown;
  return siteText(
    "ch.books-kept",
    "{file} does not give these, so they stay as they were: {fields}. Check that they are right for this period.",
    { file: fileName, fields },
  );
}

/** The card's sentence for a book that states the number, which sets the limits of the tax rates; "" for one that does not. */
export function associatedCompaniesText({ associatedCompanies }) {
  if (associatedCompanies === undefined) return "";
  return siteText(
    "ch.books-ct-associated",
    "Number of associated companies: {count}, from the DIYA-GL book. Change it in the form if it is not the number for this period.",
    { count: associatedCompanies },
  );
}

// What a load does with each kind of field that the person answered, or that nothing filled. Each answers whether the
// field goes back to its answer, starts again, stays under its name on the card, takes back the answer that it had with
// the last file, or is left as the file made it.
const keepWhatWasGiven = ({ given, silent }) => (given && silent ? "keep" : "leave");
const AFTER_LOAD = {
  book: ({ filled, nil, wholeBook }) => (wholeBook && !filled && !nil ? "start" : "leave"),
  stated: keepWhatWasGiven,
  prior: ({ given, silent, givesPrior }) => (given && silent && !givesPrior ? "keep" : "leave"),
  words: ({ given }) => (given ? "back" : "leave"),
  figure: keepWhatWasGiven,
  loan({ given, loan }) {
    if (loan === "same") return "answer";
    return given && loan === "none" ? "keep" : "leave";
  },
};

// "same" for a loan that the earlier file gave too, so the answers about it hold; "none" when neither file gives one.
function loanOfLoad(form, fields, { answered, earlierLoan, filled }) {
  const first = fields.filter(({ id }) => inFirstLoan(id));
  const givesLoan = first.some((input) => filled.has(input) && !isNil(form, input));
  if (givesLoan) return earlierLoan && first.every((input) => answered.get(input) === valueOf(input)) ? "same" : "new";
  return earlierLoan ? "gone" : "none";
}

/**
 * Loads a file into a company form.
 * @param {"ct600"|"micro-entity-accounts"|"small-company-accounts"} form
 * @param {{fileName: string, wholeBook: boolean, addsToLast?: boolean}} file - wholeBook for a DIYA-GL book, whose silence
 *   on a figure that every book gives is nil; false for a document or a file of figures, which can leave out a part of the
 *   form. addsToLast for a second part of the file loaded last.
 * @param {() => any} apply - puts the file's values in their fields
 * @returns {Promise<{result: any, keptSentence: string}>} what apply answers, and the card's sentence for what stayed, or ""
 */
export async function loadIntoForm(form, { fileName, wholeBook, addsToLast = false }, apply) {
  const earlierLoan = loanIsFromFile(form, fieldsOf());
  const answered = new Map(fieldsOf().map((input) => [input, valueOf(input)]));
  if (!addsToLast) dropEarlierFile(form, fieldsOf());
  const before = new Map(fieldsOf().map((input) => [input, { state: stateOf(input), given: !isNil(form, input) && !isFromFile(input) }]));
  priorNotesBefore ??= priorNotes();
  const { result, filled } = await fieldsFilledBy(apply);
  filledFrom = fileName;

  const fields = fieldsOf();
  const kindOf = (input) => kindOfField(form, input.id);
  const givesPrior = fields.some((input) => kindOf(input) === "prior" && filled.has(input) && !isNil(form, input));
  const loan = loanOfLoad(form, fields, { answered, earlierLoan, filled });
  const kept = [];
  for (const input of fields) {
    const nil = isNil(form, input);
    const state = { given: before.get(input)?.given === true, filled: filled.has(input), nil, silent: !filled.has(input) || nil };
    const outcome = AFTER_LOAD[kindOf(input)]?.({ ...state, wholeBook, givesPrior, loan }) ?? "leave";
    if (outcome === "start") {
      put(input, startState(form, input).value);
      filled.add(input);
    }
    if (outcome === "keep") kept.push(input);
    if (outcome === "keep" || outcome === "back") {
      if (filled.has(input)) putBack(input, before.get(input).state);
      filled.delete(input);
    }
    // The person's answers about a loan that this file gives again.
    if (outcome === "answer" && !filled.has(input) && answered.get(input) !== valueOf(input)) put(input, answered.get(input));
  }
  for (const input of filled) {
    if (!input.isConnected || kindOf(input) === undefined) continue;
    const first = filledFields.get(input)?.before ?? before.get(input)?.state ?? startState(form, input);
    filledFields.set(input, { before: first, fileValue: valueOf(input) });
  }
  return { result, keptSentence: wholeBook ? keptSentence(form, kept, fileName) : "" };
}
