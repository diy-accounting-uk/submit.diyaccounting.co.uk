// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/vat-statement.js
// The nine boxes of the VAT form as a statement of the person's records. Before a fill each box says
// "Fills from your records" and no box looks typeable; after one the boxes show the figures, box 5
// large with its pay-by date, one line that names where they came from, the cell of each box for a
// spreadsheet route, and the links back to the records. The quick entry links carry the period.
// HMRC's VAT Notice 700/22 para 3.2.1 does not permit typed figures, so the boxes never take typing.

import { vatFillSourceText } from "./vat-return-record.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

export const STATEMENT_BOXES = [
  "vatDueSales",
  "vatDueAcquisitions",
  "totalVatDue",
  "vatReclaimedCurrPeriod",
  "netVatDue",
  "totalValueSalesExVAT",
  "totalValuePurchasesExVAT",
  "totalValueGoodsSuppliedExVAT",
  "totalAcquisitionsExVAT",
];

const DIYA_GL_ORIGIN = "https://diya-gl.co.uk";
const SPREADSHEET_ROUTES = new Set(["spreadsheet", "own-spreadsheet"]);

function element(tag, attributes = {}, text) {
  const node = document.createElement(tag);
  Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
  if (text !== undefined) node.textContent = text;
  return node;
}

function figureCell(id) {
  return document.getElementById(id).closest("td");
}

function pounds(id) {
  return Number(String(document.getElementById(id).value).replace(/,/g, "")) || 0;
}

/**
 * The last day to pay HMRC for a VAT period: one calendar month and seven days after its end.
 * @param {string} periodEnd - YYYY-MM-DD
 * @returns {string} YYYY-MM-DD
 */
export function payByDate(periodEnd) {
  const end = new Date(`${periodEnd}T00:00:00Z`);
  const lastOfNextMonth = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 2, 0));
  lastOfNextMonth.setUTCDate(lastOfNextMonth.getUTCDate() + 7);
  return lastOfNextMonth.toISOString().slice(0, 10);
}

/**
 * The quick entry page on diya-gl.co.uk for the period: se.html for a sole trader, ltd.html for a company.
 * @param {"se"|"ltd"} product
 * @param {string} [periodStart]
 * @param {string} [periodEnd]
 */
export function quickEntryHref(product, periodStart, periodEnd) {
  const query = new URLSearchParams({ summary: "vat", ...(periodStart && periodEnd ? { from: periodStart, to: periodEnd } : {}) });
  return `${DIYA_GL_ORIGIN}/${product}.html?${query}`;
}

/** The DIYA-GL book a fill came from on diya-gl.co.uk, by its id when the fill carries one. */
export function bookHref(fillSource) {
  return fillSource?.bookId ? `${DIYA_GL_ORIGIN}/?${new URLSearchParams({ open: fillSource.bookId })}` : `${DIYA_GL_ORIGIN}/`;
}

/** The links back from a fill to the records: the spreadsheet first for a spreadsheet route, then the DIYA-GL book. */
export function recordsLinks(fillSource, { afterFiling = false } = {}) {
  const links = [];
  if (!afterFiling && SPREADSHEET_ROUTES.has(fillSource.route)) {
    links.push({
      id: "vatCorrectSpreadsheetLink",
      href: "#booksImport",
      text: siteText("vat.statement-correct-spreadsheet", "Correct it in your spreadsheet and load it again"),
    });
  }
  links.push({
    id: afterFiling ? "filedOpenBookLink" : "vatOpenFilledBookLink",
    href: bookHref(fillSource),
    text: siteText("vat.statement-open-book", "Open it in your DIYA-GL book"),
    external: true,
  });
  return links;
}

function linkList(links) {
  const list = element("ul", { class: "vat-records-links-list" });
  links.forEach((link) => {
    const anchor = element("a", { id: link.id, href: link.href, ...(link.external ? { rel: "noopener" } : {}) }, link.text);
    if (link.href === "#booksImport") {
      anchor.addEventListener("click", (event) => {
        event.preventDefault();
        document.getElementById("booksImport").scrollIntoView({ block: "start" });
        document.getElementById("booksImportChoose")?.focus();
      });
    }
    const item = element("li");
    item.append(anchor);
    list.append(item);
  });
  return list;
}

function payByLine(periodEnd, dateText) {
  const net = Math.round((pounds("totalVatDue") - pounds("vatReclaimedCurrPeriod")) * 100) / 100;
  if (net > 0 && periodEnd) return siteText("vat.statement-pay-by", "Pay HMRC by {date}", { date: dateText(payByDate(periodEnd)) });
  if (net < 0) return siteText("vat.statement-repay", "HMRC repays this to you");
  return siteText("vat.statement-nothing-due", "Nothing to pay or reclaim");
}

/**
 * Shows the boxes before a fill: each says "Fills from your records", with no field showing.
 */
export function showEmpty() {
  const section = document.getElementById("vatBoxes");
  section.classList.add("vat-boxes--empty");
  section.classList.remove("vat-boxes--filled");
  delete section.dataset.fillRoute;
  STATEMENT_BOXES.forEach((id) => {
    const cell = figureCell(id);
    cell.querySelector(".vat-box-cell")?.remove();
    if (!cell.querySelector(".vat-box-pending")) {
      cell.append(element("span", { class: "vat-box-pending" }, siteText("vat.statement-pending", "Fills from your records")));
    }
  });
  document.getElementById("vatPayBy")?.remove();
  const detail = document.getElementById("vatFillSourceDetail");
  detail.replaceChildren();
  detail.hidden = true;
}

/**
 * Shows the boxes after a fill, as a statement.
 * @param {object} fillSource - the fill record books-import.js keeps
 * @param {Object<string, string>} cells - the cell each box came from, by field id, where a spreadsheet route knows it
 * @param {{periodEnd: string, dateText: (isoDate: string) => string}} page
 */
export function showFilled(fillSource, cells, { periodEnd, dateText }) {
  const section = document.getElementById("vatBoxes");
  section.classList.remove("vat-boxes--empty");
  section.classList.add("vat-boxes--filled");
  // forms.css shows the "In DIY Accounting's spreadsheets" disclosures for the spreadsheet route only.
  section.dataset.fillRoute = fillSource.route;
  const showsCells = SPREADSHEET_ROUTES.has(fillSource.route);
  STATEMENT_BOXES.forEach((id) => {
    const cell = figureCell(id);
    cell.querySelector(".vat-box-pending")?.remove();
    cell.querySelector(".vat-box-cell")?.remove();
    if (showsCells && cells[id])
      cell.append(element("span", { class: "vat-box-cell" }, siteText("vat.statement-cell", "Cell {cell}", { cell: cells[id] })));
  });
  document.getElementById("vatPayBy")?.remove();
  figureCell("netVatDue").append(
    element("p", { id: "vatPayBy", class: "vat-pay-by" }, payByLine(fillSource.periodEnd ?? periodEnd, dateText)),
  );

  const detail = document.getElementById("vatFillSourceDetail");
  detail.replaceChildren(
    element("p", { id: "vatFillSourceLine", class: "vat-source-line" }, vatFillSourceText(fillSource, dateText)),
    linkList(recordsLinks(fillSource)),
  );
  detail.hidden = false;
}

/** Points the quick entry links at the period the form names. */
export function showPeriod(periodStart, periodEnd) {
  document.getElementById("vatQuickEntryLink").href = quickEntryHref("se", periodStart, periodEnd);
  document.getElementById("vatQuickEntryCompanyLink").href = quickEntryHref("ltd", periodStart, periodEnd);
}

/** The confirmation's links to the records the return was filed from. */
export function showFiledRecords(fillSource) {
  const nav = document.getElementById("filedRecordsLinks");
  if (!fillSource || fillSource.route === "typed") {
    nav.replaceChildren();
    nav.hidden = true;
    return;
  }
  nav.replaceChildren(
    element("p", { class: "vat-records-heading" }, siteText("vat.statement-records-heading", "Your records for this return")),
    linkList(recordsLinks(fillSource, { afterFiling: true })),
  );
  nav.hidden = false;
}
