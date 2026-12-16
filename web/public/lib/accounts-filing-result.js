// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/accounts-filing-result.js
// The accepted accounts in the shared result panel: the company, the period the accounts cover,
// the figures filed and Companies House's submission number. The page keeps its own link to the
// filed copy below the panel.

import { renderFilingResult } from "./filing-result-panel.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

/**
 * Draws accepted accounts into the page's result container.
 * @param {HTMLElement} container - the page's #filingResult
 * @param {object} accepted
 * @param {string} accepted.heading - Companies House's decision, such as "Companies House accepted the accounts."
 * @param {string} accepted.filed - the kind of accounts, such as "Micro-entity accounts"
 * @param {{companyName: string, companyNumber: string, periodStart: string, periodEnd: string}} accepted.accounts - as sent
 * @param {{label: string, amount: number}[]} accepted.figures - the current year's figures as sent
 * @param {{submissionNumber: string}} accepted.outcome - Companies House's answer
 * @returns {HTMLElement} the panel
 */
export function showAccountsAccepted(container, { heading, filed, accounts, figures, outcome }) {
  container.replaceChildren();
  container.className = "outcome outcome--ok";
  return renderFilingResult(container, {
    heading,
    filed,
    period: { start: accounts.periodStart, end: accounts.periodEnd },
    business: [
      { label: siteText("ch.form.result-company-name", "Company name"), value: accounts.companyName },
      { label: siteText("ch.form.result-company-number", "Company number"), value: accounts.companyNumber },
    ],
    figures,
    references: [
      {
        by: "Companies House",
        label: siteText("ch.form.result-submission-number", "Companies House submission number"),
        value: outcome.submissionNumber,
      },
    ],
  });
}
