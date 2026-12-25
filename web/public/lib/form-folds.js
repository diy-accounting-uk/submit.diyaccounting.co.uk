// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/form-folds.js
// The parts of the company forms that most companies leave empty, each closed under its name and how many of its boxes
// hold an answer. A fold opens itself when that count grows (a value typed, a file or saved answers filling it), and
// while one of its boxes shows a problem, and closes again when its answers are taken out. A fold that the reader closed
// stays closed until it has a new answer.

import { parsePounds } from "./pounds.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

function element(tag, attributes, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

/**
 * A closed fold. Its summary reads "<title>, All 0" to a screen reader; one named as a heading keeps its title as that
 * heading, so heading navigation still finds it.
 * @param {string} id
 * @param {string|HTMLElement} title - the text, or the page's own heading
 * @param {Node[]} children
 * @param {{heading?: string, words?: boolean}} options - words for a fold of texts, which says "Nothing given" for "All 0"
 */
export function fold(id, title, children, { heading, words = false } = {}) {
  const titleNode = typeof title === "string" ? element(heading ?? "span", {}, title) : title;
  titleNode.classList.add("form-fold__title");
  const details = element(
    "details",
    { id, "class": "form-fold", "data-fold": words ? "words" : "" },
    element(
      "summary",
      {},
      titleNode,
      element("span", { class: "visually-hidden" }, ","),
      " ",
      element("span", { class: "form-fold__count" }),
    ),
    ...children,
  );
  return details;
}

// An answer other than the box's start: a figure other than 0 however it is written ("0.00", "£0"),
// text other than its start, or a choice or tick changed.
function answered(control) {
  if (control.disabled) return false;
  if (control.type === "radio" || control.type === "checkbox") return control.checked !== control.defaultChecked;
  const value = control.value.trim();
  if (value === "" || value === control.defaultValue) return false;
  if (control.tagName === "SELECT") return value !== control.options[0]?.value;
  const amount = parsePounds(value);
  return amount === null || amount !== 0;
}

/**
 * Says on each fold how many of its boxes hold an answer, and opens those that have a new one or a problem.
 * @param {HTMLElement} root
 * @param {(control: HTMLElement) => boolean} showsProblem
 */
export function updateFolds(root, showsProblem = (control) => control.getAttribute("aria-invalid") === "true") {
  for (const details of root.querySelectorAll("details[data-fold]")) {
    const controls = [...details.querySelectorAll("input, select, textarea")];
    if (controls.some(showsProblem)) details.open = true;
    const count = new Set(
      controls
        .filter((control) => !control.closest("[hidden]") && answered(control))
        .map((control) => control.dataset.errorTarget ?? control.id),
    ).size;
    const none = details.dataset.fold === "words" ? siteText("ch.fold-nothing", "Nothing given") : siteText("ch.ct.fold-none", "All 0");
    let countText = none;
    if (count === 1) countText = siteText("ch.ct.fold-one", "1 answered");
    if (count > 1) countText = siteText("ch.ct.fold-many", "{count} answered", { count });
    details.querySelector(".form-fold__count").textContent = countText;
    if (count > Number(details.dataset.count ?? 0)) {
      if (!details.open) details.dataset.opened = "by-an-answer";
      details.open = true;
    } else if (count === 0 && details.dataset.opened && !details.contains(document.activeElement)) {
      delete details.dataset.opened;
      details.open = false;
    }
    details.dataset.count = String(count);
  }
}

// What stands under a heading, up to the next heading of its level, the line that totals them all or the end of its part.
function partUnder(heading) {
  const ends = (node) => !node || node.nodeName === heading.nodeName || node.id?.endsWith("Totals");
  const nodes = [];
  for (let next = heading.nextSibling; !ends(next); next = next.nextSibling) nodes.push(next);
  return nodes;
}

function foldUnder(heading, id, options) {
  const nodes = partUnder(heading);
  const place = document.createComment(id);
  heading.before(place);
  place.replaceWith(fold(id, heading, nodes, options));
}

/** Folds the notes of an accounts form that most companies have nothing to say in, and keeps their counts. */
export function foldAccountsNotes(form) {
  const headingOf = (selector) => form.querySelector(selector)?.closest(".form-section").querySelector("h3");
  for (const [id, selector] of [
    ["foldDirectorsAdvances", ".directors-advance-row"],
    ["foldCommitments", "#commitmentsSection > p"],
  ]) {
    foldUnder(headingOf(selector), id, { words: true });
  }
  const otherNotes = form.querySelector("#securedDebtsGroup");
  if (otherNotes) {
    const nodes = [];
    for (let next = otherNotes; next; next = next.nextSibling) nodes.push(next);
    const place = document.createComment("more notes");
    otherNotes.before(place);
    const title = siteText("ch.small.fold-more-notes", "Secured debts, exceptional items, later events and related parties");
    place.replaceWith(fold("foldMoreNotes", title, nodes, { words: true }));
  }
  form.querySelectorAll("#fixedAssetNoteFields > h4").forEach((heading, index) => foldUnder(heading, `foldAssetClass${index + 1}`));
  const update = () => updateFolds(form);
  for (const event of ["input", "change", "click"]) form.addEventListener(event, update);
  update();
  return update;
}
