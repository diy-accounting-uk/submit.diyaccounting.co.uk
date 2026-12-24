// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/filled-fields.js
// What a company form held before a file filled it, for widgets/books-import.js: when a later file is refused, the
// form goes back to that, so that no figure of the earlier file is left to send. A figure that the page put in
// itself, such as last year's filed accounts, or that the person typed before the file, comes back.

const FIELDS = "input, select, textarea";

// The state of each field that a file changed, as it was before the first file; and the file that filled last.
const before = new Map();
let notesBefore = null;
let filledFrom = null;

const isChoice = (field) => field.type === "checkbox" || field.type === "radio";

function stateOf(field) {
  if (field.tagName === "P") return { text: field.textContent, hidden: field.hidden };
  const { priorYearSource, priorYearFigure } = field.dataset;
  return { value: field.value, checked: field.checked, priorYearSource, priorYearFigure };
}

// A field that a fill added, such as another row of a list, was not there before.
function startOf(field) {
  if (field.tagName === "SELECT") return { value: field.options[0]?.value ?? "" };
  return { value: field.defaultValue, checked: field.defaultChecked };
}

// The lines that name the source of last year's figures (lib/prior-year-column.js).
function notesOf() {
  const lines = Array.from(document.querySelectorAll(".prior-year-source"), (line) => ({ line, next: line.nextSibling }));
  const note = document.getElementById("priorYearNote");
  return { lines, note, parts: note ? Array.from(note.childNodes) : [], hidden: note?.hidden };
}

/**
 * Runs a fill and remembers what the fields it changes held before the first file.
 * @param {string} fileName
 * @param {() => Promise<T>} fill
 * @returns {Promise<T>}
 * @template T
 */
export async function recordFill(fileName, fill) {
  const states = new Map(Array.from(document.querySelectorAll(FIELDS), (field) => [field, stateOf(field)]));
  const notes = notesOf();
  const remember = (field) => {
    if (!before.has(field)) before.set(field, states.get(field) ?? startOf(field));
  };
  // A fill sets a field and sends its events; the person's own typing sends trusted ones.
  const noteEvent = ({ isTrusted, target }) => {
    if (isTrusted || !target.matches?.(FIELDS)) return;
    if (target.type === "radio") document.getElementsByName(target.name).forEach(remember);
    else remember(target);
  };
  const noteEntries = ({ detail }) => {
    for (const [id] of detail.entries) {
      const element = document.getElementById(id);
      if (element?.tagName !== "P") continue;
      states.set(element, stateOf(element));
      remember(element);
    }
  };
  document.addEventListener("input", noteEvent, true);
  document.addEventListener("change", noteEvent, true);
  document.addEventListener("entriesapplying", noteEntries, true);
  try {
    const answer = await fill();
    filledFrom = fileName;
    return answer;
  } finally {
    document.removeEventListener("input", noteEvent, true);
    document.removeEventListener("change", noteEvent, true);
    document.removeEventListener("entriesapplying", noteEntries, true);
    if (before.size > 0) notesBefore ??= notes;
  }
}

function putBack(field, state) {
  if (field.tagName === "P") {
    field.textContent = state.text;
    field.hidden = state.hidden;
    return;
  }
  if (isChoice(field)) field.checked = Boolean(state.checked);
  else field.value = state.value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
  for (const name of ["priorYearSource", "priorYearFigure"]) {
    if (state[name] === undefined) delete field.dataset[name];
    else field.dataset[name] = state[name];
  }
}

function putNotesBack({ lines, note, parts, hidden }) {
  document.querySelectorAll(".prior-year-source").forEach((line) => line.remove());
  lines.forEach(({ line, next }) => next?.before(line));
  if (!note) return;
  note.replaceChildren(...parts);
  note.hidden = hidden;
}

/**
 * Puts the form back as it was before any file filled it.
 * @returns {string|null} the name of the file whose figures are gone, or null when no file had filled the form
 */
export function takeOutFill() {
  const file = filledFrom;
  const states = Array.from(before);
  // A choice shows or hides its section and can empty it, so the choices go back before the figures.
  for (const [field, state] of states.filter(([field]) => isChoice(field))) putBack(field, state);
  for (const [field, state] of states.filter(([field]) => !isChoice(field))) putBack(field, state);
  if (notesBefore) putNotesBack(notesBefore);
  forgetFill();
  return file;
}

/** For a form that starts again for another company. */
export function forgetFill() {
  before.clear();
  notesBefore = null;
  filledFrom = null;
}
