// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/vat-statement.js
// The nine boxes of the VAT form as a statement of the person's records. Before a fill each box says
// "Fills from your records" and no box looks typeable; after one the boxes show the figures, box 5
// large with its pay-by date, one line that names where they came from, the cell of each box for a
// spreadsheet route, and the links back to the records. The two load cards close to a line that names
// the file, with a button that opens them again. The quick entry links carry the period.
// HMRC's VAT Notice 700/22 para 3.2.1 does not permit typed figures, so the boxes never take typing.

import { vatDaysOutsideText, vatFillSourceText, vatNotRefundsText } from "./vat-return-record.js";
import { showLeftOut } from "./records-questions.js";
import { vatBox, vatBoxFigure } from "./vat-box-labels.js";
import { readBook } from "./book-store.js";
import { keptBookAddress } from "./diya-gl-link.js";
import { readersSite, savedBookAddress } from "./diya-gl-site.js";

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

const SPREADSHEET_ROUTES = new Set(["spreadsheet", "own-spreadsheet"]);

// The workbook of each package that holds the VAT return, by the DIYA-GL product of the fill.
const VAT_WORKBOOKS = { se: "Vat.xlsx", ltd: "Vatreturns.xlsx" };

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
 * The quick entry page for the period: se.html for a sole trader, ltd.html for a company.
 * @param {"se"|"ltd"} product
 * @param {string} [periodStart]
 * @param {string} [periodEnd]
 */
export function quickEntryHref(product, periodStart, periodEnd) {
  const query = new URLSearchParams({ summary: "vat", ...(periodStart && periodEnd ? { from: periodStart, to: periodEnd } : {}) });
  return `${readersSite()}${product}.html?${query}`;
}

function downloadName(fileName) {
  const stem = String(fileName ?? "")
    .replace(/\.[^.]+$/, "")
    .replace(/\.diya-gl$/, "");
  return `${stem || "book"}.diya-gl.json`;
}

/**
 * What the DIYA-GL page is asked to open before filing, so the person can change the figures and come back
 * to this form: the quick entry for a fill from it, else the book, each with the form's period and
 * return=vat. After filing the book opens as it is, with no way back to a form already filed.
 * @param {object} fillSource
 * @param {{afterFiling?: boolean, periodStart?: string, periodEnd?: string}} [options]
 * @returns {Object<string, string>}
 */
export function returnParams(fillSource, { afterFiling = false, periodStart, periodEnd } = {}) {
  if (afterFiling) return {};
  const from = periodStart || fillSource.periodStart;
  const to = periodEnd || fillSource.periodEnd;
  const period = from && to ? { from, to } : {};
  if (fillSource.route === "summary-entry") return { summary: "vat", ...period, return: "vat" };
  return { return: "vat", ...period };
}

/**
 * The link back to the DIYA-GL book a fill came from, or null when the fill names none. A book kept in
 * this browser opens whole through "#book="; one over the link's cap is offered as a download; a book
 * this browser does not hold opens in the Accounting area by its id. Before filing the link says it is for
 * changing the figures and carries returnParams; after filing it opens the book.
 * @param {object} fillSource
 * @param {{afterFiling?: boolean, periodStart?: string, periodEnd?: string}} [options] - the form's period
 * @returns {Promise<{id: string, href: string, text: string, external?: boolean, download?: string}|null>}
 */
export async function bookLink(fillSource, { afterFiling = false, periodStart, periodEnd } = {}) {
  if (!fillSource?.bookId) return null;
  const id = afterFiling ? "filedOpenBookLink" : "vatOpenFilledBookLink";
  const openText = afterFiling
    ? siteText("vat.statement-open-book", "Open it in your DIYA-GL book")
    : siteText("vat.statement-change-book", "Change the figures in your DIYA-GL book");
  const params = returnParams(fillSource, { afterFiling, periodStart, periodEnd });
  const kept = await readBook(fillSource.bookId).catch(() => undefined);
  if (kept) {
    const href = await keptBookAddress(kept, { params });
    if (href) return { id, href, text: openText, external: true };
    const file = new Blob([`${JSON.stringify(kept.book, null, 2)}\n`], { type: "application/json" });
    const text = siteText("vat.statement-download-book", "Download the DIYA-GL book");
    return { id, href: URL.createObjectURL(file), text, download: downloadName(fillSource.fileName) };
  }
  if (!fillSource.product) return null;
  return { id, href: savedBookAddress(fillSource.product, fillSource.bookId, params), text: openText, external: true };
}

/** The links back from a fill to the records: the spreadsheet first for a spreadsheet route, then the DIYA-GL book. */
export function recordsLinks(fillSource, { afterFiling = false, book = null } = {}) {
  const links = [];
  if (!afterFiling && SPREADSHEET_ROUTES.has(fillSource.route)) {
    links.push({
      id: "vatCorrectSpreadsheetLink",
      href: "#booksImport",
      text: siteText("vat.statement-correct-spreadsheet", "Correct it in your spreadsheet and load it again"),
    });
  }
  if (book) links.push(book);
  return links;
}

function loadedText({ route, fileName }) {
  if (route === "summary-entry" || !fileName) {
    return siteText("vat.statement-loaded-totals", "The boxes are filled from the quarter's totals you entered.");
  }
  return siteText("vat.statement-loaded-file", "The boxes are filled from {file}.", { file: fileName });
}

function setRoutesOpen(open) {
  document.getElementById("vatRoutes").hidden = !open;
  document.getElementById("vatChangeSourceButton").setAttribute("aria-expanded", String(open));
}

/**
 * Closes the two load cards to one line that names the file, and keeps the reader's place when it was in a card.
 * The cards stay open while one of them says why a file or a link filled nothing.
 */
function closeRoutes(fillSource) {
  const button = document.getElementById("vatChangeSourceButton");
  const readerWasInACard = document.getElementById("vatRoutes").contains(document.activeElement);
  document.getElementById("vatLoadedLine").textContent = loadedText(fillSource);
  button.hidden = false;
  button.onclick = () => setRoutesOpen(document.getElementById("vatRoutes").hidden);
  const cardSaysWhyNothingFilled = Boolean(document.querySelector("#vatRoutes [data-nothing-filled]"));
  setRoutesOpen(cardSaysWhyNothingFilled);
  if (!readerWasInACard || cardSaysWhyNothingFilled) return;
  button.focus({ preventScroll: true });
  window.handoffArrival.bringIntoView(button);
}

/** Opens the two load cards, so the reader can load again or read why a file filled nothing. */
export function openRoutes() {
  setRoutesOpen(true);
}

function linkList(links) {
  const list = element("ul", { class: "vat-records-links-list" });
  links.forEach((link) => {
    const attributes = { id: link.id, href: link.href, ...(link.external ? { rel: "noopener" } : {}) };
    const anchor = element("a", { ...attributes, ...(link.download ? { download: link.download } : {}) }, link.text);
    if (link.href === "#booksImport") {
      anchor.addEventListener("click", (event) => {
        event.preventDefault();
        openRoutes();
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
  if (net > 0) return siteText("vat.statement-pay", "You pay this to HMRC");
  if (net < 0) return siteText("vat.statement-repay", "HMRC repays this to you");
  return siteText("vat.statement-nothing-due", "Nothing to pay or reclaim");
}

/** Names the workbook in each box's spreadsheet disclosure, or leaves its file row out when the fill does not say which it is. */
function nameWorkbook({ product, fileName }) {
  const workbook = VAT_WORKBOOKS[product] ?? Object.values(VAT_WORKBOOKS).find((name) => name === fileName);
  document.querySelectorAll("#vatBoxes [data-workbook]").forEach((file) => {
    file.textContent = workbook ?? "";
    file.hidden = !workbook;
    file.previousElementSibling.hidden = !workbook;
  });
}

// The pay-by line of the fill on show, drawn again when the form's period changes; null while the form is empty.
let drawPayBy = null;
// Off while the form cannot be submitted: a person pays only what a return asks for.
let isPayByOff = false;

// Counts the fills and empties drawn, so a book link that arrives late lands only on its own fill.
let fillsShown = 0;

/**
 * Shows the boxes before a fill: each says "Fills from your records", with no field showing.
 */
export function showEmpty() {
  fillsShown += 1;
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
  drawPayBy = null;
  document.getElementById("vatPayBy")?.remove();
  document.getElementById("vatLoadedLine").textContent = "";
  showSchemeNotes("typed");
  showLeftOut(document.getElementById("vatLeftOut"), [], { dateText: String });
  document.getElementById("vatChangeSourceButton").hidden = true;
  openRoutes();
  const detail = document.getElementById("vatFillSourceDetail");
  detail.replaceChildren();
  detail.hidden = true;
}

/** Says beside the boxes that their figures' dates are not the return's, or nothing when text is empty. */
export function showPeriodNote(text) {
  const note = document.getElementById("vatPeriodNote");
  if (note.textContent !== text) note.textContent = text;
}

// The routes whose boxes the engine works out from records that may not say that the business is on the VAT Flat Rate
// Scheme. A spreadsheet package is one: a package written from a DIYA-GL book has only what the book said of the scheme.
const WORKED_OUT_ROUTES = new Set(["diya-gl-book", "summary-entry", "mcp-link", "spreadsheet"]);

// The line that a business on the VAT Flat Rate Scheme needs beside boxes that were worked out, or nothing for boxes read
// from cells of the person's own.
function ratesNoteText(route, scheme) {
  if (!WORKED_OUT_ROUTES.has(route)) return "";
  return scheme === "flat-rate"
    ? siteText(
        "vat.flat-rate-followed",
        "These boxes follow the VAT Flat Rate Scheme, at the percentage in your DIYA-GL book. Check that it is the percentage for this period before you send them.",
      )
    : siteText(
        "vat.flat-rate-form-note",
        "These boxes are worked out at the standard, reduced and zero rates of VAT. If your business is on the VAT Flat Rate Scheme, do not send them: your VAT workbook has the nine boxes. Choose “Change the source”, open “Your own spreadsheet?” and load Vat.xlsx, or Vatreturns.xlsx for a company. Choose the sheet of your quarter, from VATQtr1 to VATQtr5, and G9 as the cell that holds box 1.",
      );
}

// The boxes count by date, and only the person knows whether that date is the invoice's or the payment's.
function paymentDatesText(route) {
  return WORKED_OUT_ROUTES.has(route)
    ? siteText(
        "vat.payment-dates-note",
        "These boxes count each sale and purchase on the date that your records give it. On the VAT Cash Accounting Scheme, that must be the day it was paid. If your records hold invoice dates, do not send these boxes.",
      )
    : "";
}

function showSchemeNotes(route, scheme) {
  const notes = { vatRatesNote: ratesNoteText(route, scheme), vatPaymentDatesNote: paymentDatesText(route) };
  Object.entries(notes).forEach(([id, text]) => {
    const note = document.getElementById(id);
    if (note.textContent !== text) note.textContent = text;
  });
  const schemes = document.getElementById("vatSchemes");
  schemes.hidden = !Object.values(notes).some(Boolean);
  // A business that its own records put on a scheme reads the scheme's words with no press.
  schemes.open = scheme === "flat-rate";
}

/** Shows the boxes empty after a change of period, with the line that names the period they were filled for and the form's. */
export function showEmptied(message) {
  showEmpty();
  document.getElementById("vatLoadedLine").textContent = message;
}

/**
 * Shows the boxes after a fill, as a statement.
 * @param {object} fillSource - the fill record books-import.js keeps
 * @param {Object<string, string>} cells - the cell each box came from, by field id, where a spreadsheet route knows it
 * @param {{periodStart?: string, periodEnd: string, dateText: (isoDate: string) => string, scheme?: string, leftOut?: object[], leftOutCount?: number}} page -
 *   scheme, leftOut and leftOutCount: what the VAT return worked out from a DIYA-GL book says of itself
 */
export async function showFilled(fillSource, cells, { periodStart, periodEnd, dateText, scheme, leftOut = [], leftOutCount }) {
  showSchemeNotes(fillSource.route, scheme);
  showLeftOut(document.getElementById("vatLeftOut"), leftOut, { count: leftOutCount, dateText });
  fillsShown += 1;
  const thisFill = fillsShown;
  const section = document.getElementById("vatBoxes");
  section.classList.remove("vat-boxes--empty");
  section.classList.add("vat-boxes--filled");
  // forms.css shows the "In DIY Accounting's spreadsheets" disclosures for the spreadsheet route only.
  section.dataset.fillRoute = fillSource.route;
  closeRoutes(fillSource);
  // The boxes show their figures with commas; whatever reads a box takes the commas out.
  STATEMENT_BOXES.forEach((id) => {
    const input = document.getElementById(id);
    if (input.value !== "") input.value = vatBoxFigure(vatBox(id).box, pounds(id));
  });
  const showsCells = SPREADSHEET_ROUTES.has(fillSource.route);
  STATEMENT_BOXES.forEach((id) => {
    const cell = figureCell(id);
    cell.querySelector(".vat-box-pending")?.remove();
    cell.querySelector(".vat-box-cell")?.remove();
    if (showsCells && cells[id])
      cell.append(element("span", { class: "vat-box-cell" }, siteText("vat.statement-cell", "Cell {cell}", { cell: cells[id] })));
  });
  nameWorkbook(fillSource);
  drawPayBy = (formPeriodEnd) => {
    document.getElementById("vatPayBy")?.remove();
    if (isPayByOff) return;
    const line = payByLine(fillSource.periodEnd ?? formPeriodEnd, dateText);
    figureCell("netVatDue").append(element("p", { id: "vatPayBy", class: "vat-pay-by" }, line));
  };
  drawPayBy(periodEnd);

  const detail = document.getElementById("vatFillSourceDetail");
  detail.replaceChildren(
    element("p", { id: "vatFillSourceLine", class: "vat-source-line" }, vatFillSourceText(fillSource, dateText)),
    ...answerLines(fillSource, dateText),
    linkList(recordsLinks(fillSource)),
  );
  detail.hidden = false;
  // The book link waits for the book store; a later fill or an emptied form drops it.
  const book = await bookLink(fillSource, { periodStart, periodEnd });
  if (!book || thisFill !== fillsShown) return;
  detail.querySelector(".vat-records-links-list").replaceWith(linkList(recordsLinks(fillSource, { book })));
}

function answerLines(fillSource, dateText) {
  const lines = { vatDaysOutsideLine: vatDaysOutsideText(fillSource, dateText), vatNotRefundsLine: vatNotRefundsText(fillSource) };
  return Object.entries(lines)
    .filter(([, text]) => text)
    .map(([id, text]) => element("p", { id, class: "vat-source-line" }, text));
}

/** Points the quick entry links at the reader's site and the period the form names, and dates the pay-by line from it. */
export function showPeriod(periodStart, periodEnd) {
  drawPayBy?.(periodEnd);
  document.getElementById("vatQuickEntryLink").href = quickEntryHref("se", periodStart, periodEnd);
  document.getElementById("vatQuickEntryCompanyLink").href = quickEntryHref("ltd", periodStart, periodEnd);
}

/** Takes the pay-by line away while the form cannot be submitted, and puts it back after. */
export function setPayByOff(isOff, periodEnd) {
  isPayByOff = isOff;
  drawPayBy?.(periodEnd);
}

/** The confirmation's links to the records the return was filed from. */
export async function showFiledRecords(fillSource) {
  const nav = document.getElementById("filedRecordsLinks");
  const links = fillSource ? recordsLinks(fillSource, { afterFiling: true, book: await bookLink(fillSource, { afterFiling: true }) }) : [];
  if (links.length === 0) {
    nav.replaceChildren();
    nav.hidden = true;
    return;
  }
  nav.replaceChildren(
    element("p", { class: "vat-records-heading" }, siteText("vat.statement-records-heading", "Your records for this return")),
    linkList(links),
  );
  nav.hidden = false;
}
