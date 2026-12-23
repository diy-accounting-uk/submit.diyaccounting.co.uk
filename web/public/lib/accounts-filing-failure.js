// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/accounts-filing-failure.js
// What a failed preview or filing of the micro-entity, dormant, small company or revised accounts
// left behind, in the failure panel of filing-failure.js: what reached Companies House, where the
// answers are, and the kind of failure with its next step.

import { classifyFilingFailure, FAILURE_KINDS, isKnownNotFiled, showFailureDetail } from "./filing-failure.js";

function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

export const ACCOUNTS_FAILURE_STAGES = { preview: "preview", filing: "filing" };

/**
 * What a failure at a stage sent: the preview sends nothing; a filing that Companies House or Submit
 * refused was not filed; after any other failure of a filing, Submit does not know.
 * @param {"preview"|"filing"} stage
 * @param {object} error - the client's error for the answer
 * @returns {string}
 */
export function accountsSentText(stage, error) {
  if (stage === ACCOUNTS_FAILURE_STAGES.preview) {
    return siteText(
      "ch.accounts.failure-sent-preview",
      "Nothing was sent to Companies House. The preview is built before anything is sent.",
    );
  }
  if (!isKnownNotFiled(error)) {
    return siteText(
      "ch.accounts.outcome-not-known",
      "Submit does not know yet whether Companies House has the accounts. Check your filings before you send them again.",
    );
  }
  return siteText("ch.accounts.failure-sent-not-filed", "Companies House did not take the accounts, and nothing was filed.");
}

/**
 * The status line for accounts that did not go through, in the page's language.
 * @param {object} error - the client's error for the answer
 * @returns {string}
 */
export function accountsFailedText(error) {
  return isKnownNotFiled(error)
    ? siteText("ch.accounts.file-failed", "Failed to file the accounts with Companies House.")
    : siteText("ch.accounts.outcome-not-known-status", "Submit does not know yet whether Companies House has the accounts.");
}

/**
 * The status line for a filing refused because the account has no token left, in the page's language.
 * @returns {string}
 */
export function noTokensText() {
  return siteText(
    "ch.accounts.no-tokens",
    "No tokens remaining. Your token allowance has been used, so nothing was sent to Companies House. Tokens refresh at the start of the next period. Visit the Bundles page for more options.",
  );
}

/**
 * Show the panel for a failed preview or filing of the accounts, in place of an earlier one.
 * @param {Document} doc
 * @param {object} error - the client's error for the answer
 * @param {"preview"|"filing"} stage
 */
export function showAccountsFailure(doc, error, stage) {
  const failure = classifyFilingFailure(error, { service: "companiesHouse" });
  const panel = showFailureDetail(doc, {
    sent: accountsSentText(stage, error),
    answers: siteText("ct.failure-answers-in-form", "Your answers are still in this form."),
    failure,
  });
  const message = String(error?.message ?? "").trim();
  if (message && failure.kind !== FAILURE_KINDS.blocked && !failure.errors?.includes(message))
    panel.querySelector(".failure-detail__close").before(technicalDetail(doc, message));
  return panel;
}

// The message the request layer gave, as it came, in a closed disclosure: the status line says what
// happened in the page's language, and this keeps the words to quote when asking for help.
function technicalDetail(doc, message) {
  const details = doc.createElement("details");
  details.dataset.part = "technical";
  const summary = doc.createElement("summary");
  summary.textContent = siteText("ch.accounts.failure-technical", "Technical detail");
  const text = doc.createElement("p");
  text.textContent = message;
  details.append(summary, text);
  return details;
}

/** Remove the panel of an earlier failure, when the person tries again. */
export function clearAccountsFailure(doc) {
  doc.getElementById("failureDetail")?.remove();
}
