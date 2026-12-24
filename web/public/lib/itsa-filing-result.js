// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/itsa-filing-result.js
// The result an Income Tax filing page shows when HMRC accepts the filing: the filing-result panel with the
// person's National Insurance number and business, HMRC's references for the call and the stored receipt.

import { renderFilingResult } from "./filing-result-panel.js";
import { longDateText } from "./long-period.js";

const siteText = (id, english, values) =>
  window.siteText
    ? window.siteText(id, english, values)
    : english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));

/**
 * The total of a set of figures; a blank or non-numeric figure counts as nothing.
 * @param {object|undefined} figures
 * @returns {number}
 */
export function sumOf(figures) {
  return Object.values(figures || {}).reduce((total, value) => total + (Number(value) || 0), 0);
}

// Residential finance costs carried forward and brought forward belong to other years, so a period's
// expenses total leaves them out.
const OTHER_YEAR_EXPENSES = ["residentialFinancialCostsCarriedForward", "broughtFwdResidentialFinancialCost"];

/**
 * The rental income, other property income and expenses of a property filing, each summed over its
 * properties or countries. The keys are HMRC's UK property and foreign property names.
 * @param {{income?: object, expenses?: object}[]} sections
 * @returns {{label: string, amount: number}[]}
 */
export function propertyFigures(sections) {
  const filled = (sections || []).filter(Boolean);
  // A figure no section sends (an amendment sends only the fields filled in) gets no row.
  const total = (pick) => {
    const sent = filled.map(pick).filter((value) => value !== undefined && value !== null);
    return sent.length ? sent.reduce((sum, value) => sum + (Number(value) || 0), 0) : undefined;
  };
  const periodExpenses = ({ expenses = {} }) => {
    const entries = Object.entries(expenses).filter(([key]) => !OTHER_YEAR_EXPENSES.includes(key));
    return entries.length ? sumOf(Object.fromEntries(entries)) : undefined;
  };
  return [
    {
      label: siteText("itsa.result-rental-income", "Rental income"),
      amount: total(({ income = {} }) => income.periodAmount ?? income.rentAmount ?? income.rentIncome?.rentAmount),
    },
    {
      label: siteText("itsa.result-other-property-income", "Other property income"),
      amount: total(({ income = {} }) => income.otherIncome ?? income.otherPropertyIncome),
    },
    { label: siteText("itsa.result-expenses", "Expenses"), amount: total(periodExpenses) },
  ].filter((figure) => figure.amount !== undefined);
}

/**
 * The stored receipt's link from a page under hmrc/, or "" when no receipt was stored.
 * @param {string|undefined} receiptId
 * @returns {string}
 */
export function receiptHrefOf(receiptId) {
  return receiptId ? "../receipt/receipts.html?receipt=" + encodeURIComponent(receiptId + ".json") : "";
}

// HMRC has the tax return when the person makes the final declaration, by 31 January after the tax year. An annual
// submission and a year-end adjustment go to HMRC before it, so their results say what the person still does.
function taxReturnNote(document, taxYear) {
  const startYear = Number(/^(\d{4})-\d{2}$/.exec(String(taxYear ?? ""))?.[1]);
  if (!startYear) return [];
  const note = document.createElement("p");
  note.className = "filing-result-tax-return";
  const link = document.createElement("a");
  link.href = "finalDeclaration.html";
  link.textContent = siteText("itsa.result-go-to-final-declaration", "Go to the final declaration");
  note.append(
    siteText(
      "itsa.result-part-of-tax-return",
      "This is one part of your tax return for {year}. HMRC has the return when you make your final declaration, due by {date}.",
      { year: taxYear, date: longDateText(`${startYear + 2}-01-31`) },
    ),
    " ",
    link,
  );
  return [note];
}

/**
 * Draws HMRC's acceptance of an Income Tax filing into the page's result container.
 * @param {HTMLElement} container - the page's result container
 * @param {{heading: string, filed?: string, filing?: {nino?: string, businessId?: string, taxYear?: string,
 *   periodStart?: string, periodEnd?: string}, result?: {correlationId?: string, receiptId?: string, receiptMissing?: boolean},
 *   figures?: {label: string, amount: number}[], idReference?: {label: string, value?: string}, partOfTaxReturn?: boolean}} details -
 *   partOfTaxReturn: the final declaration still follows this filing
 * @returns {HTMLElement} the panel
 */
export function renderItsaFilingResult(
  container,
  { heading, filed, filing = {}, result = {}, figures = [], idReference, partOfTaxReturn = false },
) {
  const panel = renderFilingResult(container, {
    heading,
    filed,
    period: { start: filing.periodStart, end: filing.periodEnd },
    taxYear: filing.taxYear,
    business: [
      { label: siteText("itsa.result-nino", "National Insurance number"), value: filing.nino },
      { label: siteText("itsa.result-business-id", "Business ID"), value: filing.businessId },
    ],
    figures,
    references: [
      ...(idReference ? [{ by: "HMRC", label: idReference.label, value: idReference.value }] : []),
      { by: "HMRC", value: result?.correlationId },
    ],
    receiptHref: receiptHrefOf(result?.receiptId),
    receiptMissing: result?.receiptMissing === true,
  });
  if (partOfTaxReturn) panel.append(...taxReturnNote(container.ownerDocument, filing.taxYear));
  return panel;
}
