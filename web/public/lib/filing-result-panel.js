// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/filing-result-panel.js
// The panel a filing page shows once HMRC or Companies House has accepted a filing: what was filed, the
// period with its dates in words, the business, the figures sent, the reference and who gave it, and the
// stored receipt. It draws in the VAT receipt's classes. A field the page does not pass is left out.

import { longDateText } from "./long-period.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TAX_YEAR = /^(\d{4})-(\d{2})$/;

function present(value) {
  return value !== undefined && value !== null && String(value).trim() !== "";
}

/** "2025-26" as "6 April 2025 to 5 April 2026"; anything else is not a tax year. */
export function taxYearText(taxYear) {
  const match = TAX_YEAR.exec(String(taxYear ?? ""));
  if (!match) return "";
  const startYear = Number(match[1]);
  return siteText("widget.result-tax-year-span", "{start} to {end}", {
    start: longDateText(`${startYear}-04-06`),
    end: longDateText(`${startYear + 1}-04-05`),
  });
}

/** The period in words: a start and an end date, or the end date alone, or nothing. */
export function periodText({ start, end } = {}) {
  const hasStart = ISO_DATE.test(String(start ?? ""));
  const hasEnd = ISO_DATE.test(String(end ?? ""));
  if (hasStart && hasEnd)
    return siteText("widget.result-period-span", "{start} to {end}", { start: longDateText(start), end: longDateText(end) });
  if (hasEnd) return siteText("widget.result-period-to", "Up to {end}", { end: longDateText(end) });
  return "";
}

/** An amount in pounds and pence, or "" for a value that is not a number. */
export function amountText(amount) {
  if (amount === null || amount === undefined || amount === "" || typeof amount === "boolean") return "";
  const value = Number(amount);
  if (!Number.isFinite(value)) return "";
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(value);
}

/** The label of a reference names who gave it. */
export function referenceLabel(reference) {
  if (present(reference.label)) return reference.label;
  return reference.by === "Companies House"
    ? siteText("widget.result-reference-companies-house", "Companies House reference")
    : siteText("widget.result-reference-hmrc", "HMRC reference");
}

function row(document, label, value, { figure = false } = {}) {
  const item = document.createElement("div");
  item.className = "receipt-item";
  const name = document.createElement("span");
  const strong = document.createElement("strong");
  strong.textContent = label;
  name.append(strong);
  const text = document.createElement("span");
  if (figure) text.className = "receipt-figure";
  text.textContent = value;
  item.append(name, text);
  return item;
}

function tickIcon(document) {
  const svgNs = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNs, "svg");
  for (const [name, value] of Object.entries({
    "class": "icon-inline",
    "viewBox": "0 0 24 24",
    "width": "24",
    "height": "24",
    "fill": "none",
    "stroke": "currentColor",
    "stroke-width": "2",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  })) {
    svg.setAttribute(name, value);
  }
  const circle = document.createElementNS(svgNs, "circle");
  circle.setAttribute("cx", "12");
  circle.setAttribute("cy", "12");
  circle.setAttribute("r", "10");
  const path = document.createElementNS(svgNs, "path");
  path.setAttribute("d", "M8 12.5l3 3 5-6");
  svg.append(circle, path);
  return svg;
}

/**
 * The rows of the panel, in order, each { label, value, figure? }; a field without a value has no row.
 * @param {object} result - see renderFilingResult
 */
export function resultRows({ filed, period, taxYear, business = [], figures = [], references = [] } = {}) {
  const rows = [];
  if (present(filed)) rows.push({ label: siteText("widget.result-filed", "Filed"), value: filed });
  const periodWords = periodText(period);
  if (periodWords) rows.push({ label: siteText("widget.result-period", "Period"), value: periodWords });
  const yearWords = taxYearText(taxYear);
  if (yearWords) rows.push({ label: siteText("widget.result-tax-year", "Tax year"), value: yearWords });
  business.filter((entry) => present(entry?.value)).forEach((entry) => rows.push({ label: entry.label, value: String(entry.value) }));
  references
    .filter((reference) => present(reference?.value))
    .forEach((reference) => rows.push({ label: referenceLabel(reference), value: String(reference.value) }));
  const figureRows = figures
    .map((entry) => ({ label: entry.label, value: amountText(entry.amount), figure: true }))
    .filter((entry) => entry.value);
  return { rows, figureRows };
}

/** The rows of resultRows as one list: each label, with its value beside it. */
export function detailsList(document, rows) {
  const details = document.createElement("div");
  details.className = "receipt-details";
  rows.forEach((entry) => details.append(row(document, entry.label, entry.value, { figure: entry.figure })));
  return details;
}

/**
 * Draws the accepted filing into the page's result container, shows it and moves focus to its heading.
 * @param {HTMLElement} container - the page's result container; its buttons (File another) stay below the panel
 * @param {{heading: string, filed?: string, period?: {start?: string, end?: string}, taxYear?: string,
 *   business?: {label: string, value: string}[], figures?: {label: string, amount: number}[],
 *   references?: {by: "HMRC"|"Companies House", label?: string, value: string}[], receiptHref?: string, receiptMissing?: boolean}} result - receiptMissing: accepted, with no receipt stored
 * @returns {HTMLElement} the panel
 */
export function renderFilingResult(container, result) {
  const document = container.ownerDocument;
  container.querySelector(".filing-result")?.remove();
  const panel = document.createElement("div");
  panel.className = "filing-result";

  const heading = document.createElement("h3");
  heading.tabIndex = -1;
  const headingText = document.createElement("span");
  headingText.textContent = result.heading;
  heading.append(tickIcon(document), headingText);
  panel.append(heading);

  const { rows, figureRows } = resultRows(result);
  for (const group of [rows, figureRows]) {
    if (group.length > 0) panel.append(detailsList(document, group));
  }

  if (result.receiptMissing) {
    const note = document.createElement("p");
    note.className = "filing-result-note";
    note.textContent = (result.references ?? []).some((reference) => present(reference?.value))
      ? siteText(
          "widget.result-receipt-missing",
          "HMRC has this filing, but Submit could not store the receipt. Print this page or write down the reference.",
        )
      : siteText(
          "widget.result-receipt-missing-no-reference",
          "HMRC has this filing, but its reference did not reach Submit, so there is no receipt.",
        );
    heading.after(note);
  }

  if (present(result.receiptHref)) {
    const nav = document.createElement("nav");
    nav.className = "next-steps";
    nav.setAttribute("aria-label", siteText("widget.result-next-steps", "What to do next"));
    const link = document.createElement("a");
    link.href = result.receiptHref;
    link.className = "filing-result-receipt";
    link.textContent = siteText("widget.result-see-receipt", "See the receipt");
    nav.append(link);
    panel.append(nav);
  }

  container.classList.add("receipt");
  container.prepend(panel);
  container.hidden = false;
  container.style.display = "block";
  heading.focus();
  return panel;
}
