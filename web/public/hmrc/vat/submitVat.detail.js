// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/hmrc/vat/submitVat.detail.js
// What the VAT return form says about each box and about a failure: each box's note links to its
// section of VAT Notice 700/12; a box the workbook holds is followed by the "In DIY Accounting's
// spreadsheets" disclosure, which forms.css shows only after a fill from that spreadsheet; a failed
// return or Assist check shows the failure panel under the status messages.
// submitVat.page.js calls window.vatFilingFailure.

import { VAT_BOX_FIELDS, noticeUrl } from "../../lib/vat-fields.js";
import { addPicturedCells, parseSheetCells, sourceDisclosure } from "../../lib/field-detail.js";
import {
  classifyHmrcVatFailure,
  FAILURE_KINDS,
  hmrcErrorOf,
  hmrcFaultCause,
  isAlreadyFiled,
  isHmrcFault,
  isKnownNotFiled,
  isRefusedByHmrc,
  showFailureDetail,
  vrnNotHeldCause,
} from "../../lib/filing-failure.js";

function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

addPicturedCells(VAT_BOX_FIELDS.filter((field) => field.source).flatMap((field) => parseSheetCells(field.source.thisYear)));

function noticeLink(doc, box) {
  const link = doc.createElement("a");
  link.href = noticeUrl(box);
  link.target = "_blank";
  link.rel = "noopener";
  link.dataset.notice = String(box);
  link.textContent = siteText("vat.notice-link", "VAT Notice 700/12, box {box}", { box });
  return link;
}

/** Take the white space off the end of a note, where the page's markup ends a line. */
function trimNoteEnd(hint) {
  while (hint.lastChild?.nodeType === 3 && !hint.lastChild.data.trim()) hint.lastChild.remove();
  if (hint.lastChild?.nodeType === 3) hint.lastChild.data = hint.lastChild.data.trimEnd();
}

/** Add each box's notice link to its note, and, where the workbook holds the box, its spreadsheet disclosure after the note. */
export function addBoxDetail(doc) {
  const welsh = globalThis.siteLanguage?.chrome?.() === "cy";
  for (const field of VAT_BOX_FIELDS) {
    const hint = doc.getElementById(`${field.id}-hint`);
    if (!hint || hint.querySelector("a[data-notice]")) continue;
    trimNoteEnd(hint);
    const text = hint.textContent.trim();
    const inEnglish = welsh ? [" ", Object.assign(doc.createElement("span"), { className: "lang-mark", textContent: "(yn Saesneg)" })] : [];
    hint.append(text && !/[.!?]$/.test(text) ? ". " : " ", noticeLink(doc, field.box), ...inEnglish, ".");

    if (!field.source) continue;
    // The register entry without its box, so the disclosure reads this table's cell and no other.
    const details = sourceDisclosure(
      { id: field.id, source: field.source },
      { rows: [{ title: siteText("vat.source-first-quarter", "First quarter"), value: field.source.thisYear }] },
    );
    // The Self Employed and the Company workbook hold a box in the same cell; lib/vat-statement.js names the one that filled the form.
    details.querySelector(".field-source__cells dd").dataset.workbook = "";
    const later = doc.createElement("p");
    later.className = "field-source__note";
    later.textContent = siteText("vat.source-later-quarters", "Sheets VATQtr2 to VATQtr5 hold the same cell for the later quarters.");
    details.append(later);
    hint.after(details);
  }
}

function answersText() {
  return siteText("vat.failure-answers", "Your answers are still in this form and saved in this browser until you close the tab.");
}

/** Show the failure panel for a VAT return that did not go through, or an Assist check that failed. */
function showFailure(error, sent) {
  return showFailureDetail(document, { sent, answers: answersText(), failure: classifyHmrcVatFailure(error) });
}

// The status message for a return that HMRC may have: the panel below it says what to check first.
function notKnownStatus(error) {
  return {
    title: siteText("vat-submit.outcome-not-known", "Submit does not know yet whether HMRC has your VAT return"),
    cause: isHmrcFault(error) ? hmrcFaultCause() : siteText("vat-submit.outcome-not-known-cause", "HMRC's answer has not reached Submit."),
    next: { label: siteText("vat.failure-receipts", "See your receipts"), href: "/hmrc/receipt/receipts.html" },
  };
}

// The status message for a period that HMRC already has a return for. The panel below it links the receipts.
function alreadyFiledStatus() {
  return {
    title: siteText("vat-submit.already-filed", "HMRC already has a return for this period"),
    cause: siteText("vat-submit.already-filed-cause", "Nothing more was filed."),
    next: { label: siteText("vat-submit.already-filed-next", "See your VAT obligations"), href: "/hmrc/vat/vatObligations.html" },
  };
}

/**
 * The status message for a return whose failure does not say that nothing was filed, or null: HMRC already has a
 * return for the period, or it is not known whether HMRC has this one.
 */
function outcomeStatus(error) {
  if (isAlreadyFiled(error)) return alreadyFiledStatus();
  return isKnownNotFiled(error) ? null : notKnownStatus(error);
}

/**
 * The status message's cause and next step for a return that HMRC refused, or null for any other
 * failure: a sign-in to renew and HMRC being busy keep the message that every page shows for them.
 * The panel below the message says what HMRC did not accept.
 */
function refusalStatus(error) {
  if (!isRefusedByHmrc(error)) return null;
  const { kind, next } = classifyHmrcVatFailure(error);
  if (kind !== FAILURE_KINDS.businessError && kind !== FAILURE_KINDS.submitFault) return null;
  return {
    cause: siteText("widget.failure-hmrc-refused", "HMRC refused the request."),
    next: next ?? { label: siteText("widget.check-and-try-again", "Check the details and try again"), href: globalThis.location.pathname },
  };
}

/** What to read when HMRC refused a request because its sign-in does not hold the VAT number, or null for any other answer. */
function numberNotHeldCause(body, vrn) {
  return hmrcErrorOf(body?.responseBody)?.code === "CLIENT_OR_AGENT_NOT_AUTHORISED" ? vrnNotHeldCause(vrn) : null;
}

let isLeavingPage = false;
window.addEventListener("beforeunload", () => {
  isLeavingPage = true;
});

// A page that is left or reloaded drops its request, and HMRC can still have the return. The wait keeps the pending
// return for the page that comes back, which asks again. A person who stays reads the failure when it ends.
async function waitWhilePageIsLeft() {
  if (!isLeavingPage) return;
  await new Promise((resolve) => setTimeout(resolve, 5000));
  isLeavingPage = false;
}

window.vatFilingFailure = {
  show: showFailure,
  isAlreadyFiled,
  isKnownNotFiled,
  outcomeStatus,
  refusalStatus,
  numberNotHeldCause,
  waitWhilePageIsLeft,
};

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => addBoxDetail(document));
else addBoxDetail(document);
