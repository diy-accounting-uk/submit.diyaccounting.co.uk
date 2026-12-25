// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/review-change.js
// The Change link of a review: beside each answer of a filing that is ready to send, the link that
// opens the form again at the question that gave the answer.

// page-chrome.js gives the text in the reader's language; without it the English stands.
const siteText = (id, english) => (globalThis.siteText ? globalThis.siteText(id, english) : english);

/**
 * @param {string} fieldId - the form's field that the link opens
 * @param {string} label - what the link changes, read out after "Change" and not shown
 * @param {string} [href]
 * @returns {HTMLAnchorElement}
 */
export function changeLink(fieldId, label, href = `#${fieldId}`) {
  const link = document.createElement("a");
  link.href = href;
  link.className = "review-change";
  link.dataset.field = fieldId;
  const hidden = document.createElement("span");
  hidden.className = "visually-hidden";
  hidden.textContent = ` ${label}`;
  link.append(siteText("ch.ct.change", "Change"), hidden);
  return link;
}

/** The field a click on a review asks to change, or undefined for a click elsewhere. */
export function fieldToChange(event) {
  const link = event.target.closest?.("a.review-change");
  if (!link) return undefined;
  event.preventDefault();
  return link.dataset.field;
}

/** Opens every closed section around a field. */
export function openFoldsAround(node) {
  for (let fold = node?.closest("details"); fold; fold = fold.parentElement?.closest("details")) fold.open = true;
}

/** Puts focus on a form's field, in the middle of the window, with the sections around it open. */
export function focusField(node) {
  openFoldsAround(node);
  node?.focus();
  node?.scrollIntoView?.({ block: "center" });
}
