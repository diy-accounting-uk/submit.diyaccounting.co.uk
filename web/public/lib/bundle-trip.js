// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/bundle-trip.js
// A company's form kept in this tab while the person goes to the Bundles page for a bundle that files it, so that
// they come back to the form as they left it, through the sign-in and Stripe. The draft stays in session
// storage: it goes in no address and to no server. It holds the form's own answers and the company's number, and
// never the authentication code or the presenter's details, which stand outside the form.

const DRAFT_KEY = "bundleTripForm";
const ROW_LISTS = [
  // Advances to directors come first: each new one brings its own list of guarantees.
  { lists: "#directorsAdvanceRows", rows: ".directors-advance-row", add: () => document.getElementById("addDirectorsAdvance") },
  { lists: ".repeated-rows", rows: ".repeated-row", add: (list) => document.querySelector(`[data-add-row-to="${list.id}"]`) },
  {
    lists: ".directors-guarantee-items",
    rows: ".directors-guarantee-item",
    add: (list) => list.closest(".directors-guarantee").querySelector(".directors-guarantee-add"),
  },
  {
    lists: ".commitment-items",
    rows: ".commitment-item",
    add: (list) => list.closest(".commitment-kind").querySelector(".commitment-add"),
  },
];

const formOf = () => document.getElementById("accountsForm");

function signedInAs() {
  try {
    return JSON.parse(localStorage.getItem("userInfo"))?.sub ?? null;
  } catch {
    return null;
  }
}

// The controls that hold an answer. A row that the person added has the ids of the first row with an ending, so its
// controls are named by their place among those of the same id.
function answersOf(form) {
  const seen = new Map();
  return Array.from(form.elements)
    .filter((control) => control.id && /^(?:INPUT|SELECT|TEXTAREA)$/.test(control.tagName) && control.type !== "file")
    .map((control) => {
      const id = control.id.replace(/(?:-[rgc]?\d+)+$/, "");
      const place = seen.get(id) ?? 0;
      seen.set(id, place + 1);
      return { name: `${id}#${place}`, control };
    });
}

// Where a prior-year figure came from, and the figure that came: the form tells a typed figure from a filled one by them.
const PRIOR_YEAR_MARKS = ["priorYearSource", "priorYearFigure"];

// The statements that the person makes to Companies House. Each is made for the filing that it goes with, so a form
// that comes back asks for them again.
const isStatement = (control) => control.id.startsWith("statement");

const isChoice = (control) => control.type === "checkbox" || control.type === "radio";

const rowCounts = () =>
  ROW_LISTS.map(({ lists, rows }) => Array.from(document.querySelectorAll(lists), (list) => list.querySelectorAll(rows).length));

// What the accounts forms keep: their rows and every answer.
function accountsForm() {
  const answers = answersOf(formOf()).map(({ name, control }) => [
    name,
    isChoice(control) ? control.checked : control.value,
    ...PRIOR_YEAR_MARKS.map((mark) => control.dataset[mark] ?? null),
  ]);
  return { rows: rowCounts(), answers };
}

function keepDraft(companyNumber, held) {
  sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ ...held, page: pageName(), person: signedInAs(), companyNumber }));
}

// The Welsh copy of a form is the same form.
const pageName = () => window.location.pathname.split("/").at(-1);

/**
 * The draft kept for this form and this person, or null.
 * @returns {{companyNumber: string}|null} the company's number and what the page kept of its form
 */
export function keptDraft() {
  try {
    const draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY));
    return draft?.page === pageName() && draft.person === signedInAs() ? draft : null;
  } catch {
    return null;
  }
}

export function dropDraft() {
  sessionStorage.removeItem(DRAFT_KEY);
}

/**
 * Keeps the form when the person follows a link to the Bundles page that carries the way back.
 * @param {() => (string|null)} companyNumber - the company of the form, or null while there is nothing to keep
 * @param {() => object} [heldByForm] - what the page needs to fill its form again; the accounts forms give their answers
 */
export function keepOnTheWayToBundles(companyNumber, heldByForm = accountsForm) {
  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href]");
    if (!link) return;
    const { pathname, searchParams } = new URL(link.href, window.location.href);
    if (!/\/bundles\.html$/.test(pathname) || !searchParams.has("next")) return;
    const number = companyNumber();
    if (number) keepDraft(number, heldByForm());
  });
}

/**
 * Opens the form that this person left for the Bundles page: puts its company in the lookup and looks it up. The
 * page restores the answers once the lookup has shown the form. A link that brings a new book takes the draft's place.
 * @param {() => void} lookUp
 */
export function resumeDraft(lookUp) {
  if (sessionStorage.getItem("booksHandoff")) dropDraft();
  const draft = keptDraft();
  if (!draft) return;
  document.getElementById("companyNumber").value = draft.companyNumber;
  if (window.__submitReady__) lookUp();
  else document.addEventListener("submit-ready", lookUp, { once: true });
}

// page-chrome.js gives the text in the reader's language; without it the English stands.
const siteText = (id, english) => (globalThis.siteText ? globalThis.siteText(id, english) : english);

/**
 * Says above the statements why they are to be ticked again, and with each of them for a screen reader.
 * @param {HTMLFormElement} form
 */
export function askForStatementsAgain(form) {
  document.getElementById("statementsAgain")?.remove();
  const statements = Array.from(form.elements).filter((control) => control.type === "checkbox" && isStatement(control));
  const note = Object.assign(document.createElement("p"), {
    id: "statementsAgain",
    className: "hint statements-again",
    textContent: siteText(
      "ch.accounts.statements-again",
      "Tick each statement again. You make them for this filing, so they do not come back with your other answers.",
    ),
  });
  statements[0].closest(".form-group").before(note);
  for (const statement of statements) statement.setAttribute("aria-describedby", note.id);
  const forget = () => {
    note.remove();
    for (const statement of statements) statement.removeAttribute("aria-describedby");
  };
  form.addEventListener("reset", forget, { once: true });
}

function addKeptRows(counts) {
  ROW_LISTS.forEach(({ lists, rows, add }, kind) => {
    document.querySelectorAll(lists).forEach((list, place) => {
      const missing = (counts[kind]?.[place] ?? 0) - list.querySelectorAll(rows).length;
      for (let added = 0; added < missing; added += 1) add(list).click();
    });
  });
}

/**
 * Puts a kept draft back in an accounts form, but for the statements, and drops it. The choices go first, because each
 * opens or closes a part of the form.
 * @param {{rows: number[][], answers: Array}} draft
 */
export function restoreDraft(draft) {
  const form = formOf();
  addKeptRows(draft.rows);
  const kept = new Map(draft.answers.map(([name, value, ...marks]) => [name, { value, marks }]));
  const controls = answersOf(form).filter(({ name, control }) => kept.has(name) && !isStatement(control));
  for (const { name, control } of controls) {
    const { value } = kept.get(name);
    if (!isChoice(control) || control.checked === value) continue;
    control.checked = value;
    if (control.type === "checkbox" || value) control.dispatchEvent(new Event("change", { bubbles: true }));
  }
  for (const { name, control } of controls) {
    if (isChoice(control)) continue;
    const { value, marks } = kept.get(name);
    control.value = value;
    control.dispatchEvent(new Event("input", { bubbles: true }));
    PRIOR_YEAR_MARKS.forEach((mark, index) => {
      if (marks[index] === null) delete control.dataset[mark];
      else control.dataset[mark] = marks[index];
    });
  }
  askForStatementsAgain(form);
  dropDraft();
}
