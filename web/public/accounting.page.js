// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/accounting.page.js
// /accounting/: every DIYA-GL book the signed-in person can reach, one row for each book id. The rows
// join the account (GET /api/v1/diya-gl), the books Submit keeps in this browser (lib/book-store.js) and
// the books the DIYA-GL pages keep in it, read through those pages' own /accounting/autosave.js. This
// script never opens their database: opened before they made it, it would have no store and they would
// never make one. Opening, downloading and starting a book are links to the DIYA-GL pages, which
// answer every other address under /accounting/.

import { BOOK_PRODUCTS, listBooks } from "./lib/book-store.js";
import { browserCopySentence } from "./lib/receipt-book.js";
import { fetchWithIdToken } from "./lib/services/api-client.js";
import { normaliseCompanyNumber } from "./lib/services/companies-house-service.js";

const DIYA_GL_STORE_SCRIPT = "/accounting/autosave.js";
const DIYA_GL_STORE_WAIT_MS = 5000;
const COMPANY_NUMBER = /^[A-Z0-9]{8}$/;

// page-chrome.js gives the text in the reader's language; without it the English stands.
const siteText = (id, english, values) =>
  window.siteText
    ? window.siteText(id, english, values)
    : english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));

const byId = (id) => document.getElementById(id);

// The page's own select names each type of business, and its table heads name each column.
const productName = (product) => byId("newBookProduct").querySelector(`option[value="${CSS.escape(product ?? "")}"]`)?.textContent ?? "";

const isoDay = (value) => (/^\d{4}-\d{2}-\d{2}/.test(value ?? "") ? value.slice(0, 10) : "");

/** The address of a DIYA-GL page under /accounting/. */
export function accountingHref(product, parameters) {
  return `/accounting/${encodeURIComponent(product)}.html?${new URLSearchParams(parameters)}`;
}

function accountCopy(book) {
  return {
    bookId: book.bookId,
    product: book.product,
    name: book.title,
    company: book.companyName,
    periodStart: isoDay(book.periodCoveredStart),
    periodEnd: isoDay(book.periodCoveredEnd),
    savedAt: book.updatedAt,
    account: { savedFrom: book.savedFrom, keptUntil: book.retention === "sandbox" ? book.expiresAt : null },
  };
}

// The name a browser copy holds is the business's own; label is for a book that states none.
function browserCopy({ bookId, product, savedAt, label, document }) {
  const company = document?.entityInformation?.organizationIdentifier;
  return {
    bookId,
    product,
    name: company ? "" : label,
    company,
    periodStart: isoDay(document?.documentInfo?.periodCoveredStart),
    periodEnd: isoDay(document?.documentInfo?.periodCoveredEnd),
    savedAt,
    browser: true,
  };
}

/**
 * One row for each book id, latest save first. A field comes from the copy saved last that holds it.
 * @param {object[]} copies
 * @returns {object[]}
 */
export function rowsOf(copies) {
  const latestFirst = [...copies].sort((a, b) => (Date.parse(b.savedAt) || 0) - (Date.parse(a.savedAt) || 0));
  const rows = new Map();
  for (const copy of latestFirst) {
    const row = rows.get(copy.bookId) ?? {};
    for (const [field, value] of Object.entries(copy)) if (!row[field]) row[field] = value;
    rows.set(copy.bookId, row);
  }
  return [...rows.values()];
}

async function accountBooks() {
  const response = await fetchWithIdToken("/api/v1/diya-gl");
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { entitlement, books } = await response.json();
  return { needsResidentPro: Boolean(entitlement?.refusal), copies: books.map(accountCopy) };
}

async function submitStoreBooks() {
  const records = await listBooks();
  return records.map(({ bookId, product, book, receivedAt }) =>
    browserCopy({ bookId, product, savedAt: receivedAt, document: book?.book }),
  );
}

// Rejects when the script does not load, or gives no store, in the time a reader waits for a page.
function diyaGlStore() {
  return new Promise((resolve, reject) => {
    const unread = () => reject(new Error(`${DIYA_GL_STORE_SCRIPT} did not load`));
    const script = document.createElement("script");
    script.src = DIYA_GL_STORE_SCRIPT;
    script.onload = () => (window.DiyaGlAutosave ? resolve(window.DiyaGlAutosave) : unread());
    script.onerror = unread;
    setTimeout(unread, DIYA_GL_STORE_WAIT_MS);
    document.head.append(script);
  });
}

// The list names no period start, so each book's own record gives its period.
async function diyaGlStoreBooks() {
  const store = await diyaGlStore();
  const summaries = await store.listBooks();
  return Promise.all(
    summaries.map(async ({ bookId, product, name, savedAt }) => {
      const record = await store.loadBook(bookId);
      return browserCopy({ bookId, product, savedAt, label: name, document: record?.book });
    }),
  );
}

function bookName(row) {
  return row.name || row.company || siteText("accounting.no-name", "DIYA-GL book with no name");
}

function detailLine(text) {
  const line = document.createElement("span");
  line.className = "accounting-detail";
  for (const part of text.split(/(diya-gl\.co\.uk)/)) {
    const words = document.createElement("span");
    if (part === "diya-gl.co.uk") words.className = "accounting-address";
    words.textContent = part;
    line.append(words);
  }
  return line;
}

function nameCell(row) {
  const name = document.createElement("strong");
  name.textContent = bookName(row);
  const company = bookName(row).includes(row.company) ? "" : row.company;
  return [name, ...[company, productName(row.product)].filter(Boolean).map(detailLine)];
}

// A date stays on one line.
const dateText = (value) => HmrcDisplayFormat.formatDate(value).replaceAll(" ", "\u00a0");

function periodText(start, end) {
  if (start && end) return siteText("widget.date-range", "{start} to {end}", { start: dateText(start), end: dateText(end) });
  if (end) return siteText("accounting.year-to", "Year to {date}", { date: dateText(end) });
  return "";
}

function savedFromText(savedFrom) {
  switch (savedFrom) {
    case "books":
      return siteText("accounting.saved-from-diya-gl", "Saved on diya-gl.co.uk");
    case "mcp":
      return siteText("accounting.saved-from-assistant", "Saved by your assistant");
    case "submit":
      return siteText("accounting.saved-from-submit", "Saved on DIY Accounting Submit");
    default:
      return "";
  }
}

function placesCell(row) {
  const places = document.createElement("ul");
  places.className = "accounting-places";
  if (row.account) {
    const place = document.createElement("li");
    place.append(siteText("accounting.place-account", "Your account"));
    const details = [
      savedFromText(row.account.savedFrom),
      row.account.keptUntil ? siteText("accounting.kept-until", "Kept until {date}", { date: dateText(row.account.keptUntil) }) : "",
    ];
    place.append(...details.filter(Boolean).map(detailLine));
    places.append(place);
  }
  if (row.browser) {
    const place = document.createElement("li");
    place.textContent = siteText("accounting.place-browser", "This browser");
    places.append(place);
  }
  return [places];
}

function actionsCell(row) {
  // Only a DIYA-GL page for the book's type can open it.
  if (!BOOK_PRODUCTS.includes(row.product)) return [];
  const { bookId, product } = row;
  const actions = [
    [siteText("accounting.open", "Open"), { open: bookId }],
    [siteText("accounting.download-spreadsheet", "Download as spreadsheet"), { open: bookId, download: "package" }],
    [siteText("accounting.download-book", "Download DIYA-GL book"), { open: bookId, download: "book" }],
  ];
  const list = document.createElement("ul");
  list.className = "accounting-actions";
  for (const [text, parameters] of actions) {
    const link = document.createElement("a");
    link.href = accountingHref(product, parameters);
    link.textContent = text;
    link.setAttribute("aria-label", `${text}: ${bookName(row)}`);
    const item = document.createElement("li");
    item.append(link);
    list.append(item);
  }
  return [list];
}

function rowElement(row) {
  const headings = byId("booksTable").querySelectorAll("thead th");
  const cells = [
    nameCell(row),
    [periodText(row.periodStart, row.periodEnd)],
    placesCell(row),
    [row.savedAt ? dateText(row.savedAt) : ""],
    actionsCell(row),
  ];
  const element = document.createElement("tr");
  element.dataset.bookId = row.bookId;
  cells.forEach((content, column) => {
    const cell = document.createElement("td");
    cell.dataset.label = headings[column].textContent;
    const value = document.createElement("div");
    value.append(...content);
    cell.append(value);
    element.append(cell);
  });
  return element;
}

async function showBooks() {
  byId("booksStatus").textContent = siteText("accounting.loading", "Finding your DIYA-GL books…");
  const [account, submitStore, diyaGl] = await Promise.allSettled([accountBooks(), submitStoreBooks(), diyaGlStoreBooks()]);
  byId("booksStatus").textContent = "";

  const unread = [account, submitStore, diyaGl].filter(({ status }) => status === "rejected");
  for (const { reason } of unread) console.error("Accounting: DIYA-GL books not read:", reason);
  byId("accountUnread").hidden = account.status === "fulfilled";
  byId("browserUnread").hidden = submitStore.status === "fulfilled" && diyaGl.status === "fulfilled";

  const rows = rowsOf([...(account.value?.copies ?? []), ...(submitStore.value ?? []), ...(diyaGl.value ?? [])]);
  byId("booksTable")
    .querySelector("tbody")
    .replaceChildren(...rows.map(rowElement));
  byId("booksTable").hidden = rows.length === 0;
  byId("noBooks").hidden = rows.length > 0 || unread.length > 0;
  byId("residentProLine").hidden = !account.value?.needsResidentPro;
  byId("browserCopyNote").textContent = browserCopySentence();
  byId("browserCopyNote").hidden = !rows.some((row) => row.browser && !row.account);
}

/**
 * The year end a type of business most often has, on or after today: 5 April for a sole trader,
 * 31 March for a company.
 * @param {string} product
 * @param {Date} today
 * @returns {string} YYYY-MM-DD
 */
export function usualYearEnd(product, today) {
  const monthAndDay = product === "ltd" ? "03-31" : "04-05";
  const day = [today.getFullYear(), today.getMonth() + 1, today.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
  const thisYear = `${today.getFullYear()}-${monthAndDay}`;
  return thisYear >= day ? thisYear : `${today.getFullYear() + 1}-${monthAndDay}`;
}

// The DIYA-GL pages take the same twelve months from a year end.
function yearStart(yearEnd) {
  const [year, month, day] = yearEnd.split("-").map(Number);
  return new Date(Date.UTC(year - 1, month - 1, day + 1)).toISOString().slice(0, 10);
}

function prepareNewBook() {
  const product = byId("newBookProduct");
  const yearEnd = byId("newBookYearEnd");
  const company = byId("newBookCompany");
  let yearEndChosen = false;

  const showPeriod = () => {
    byId("newBookPeriod").textContent = yearEnd.value
      ? siteText("accounting.new-period", "The book covers {period}.", {
          period: periodText(yearStart(yearEnd.value), yearEnd.value),
        })
      : "";
  };
  const showProduct = () => {
    byId("newBookCompanyGroup").hidden = product.value !== "ltd";
    if (!yearEndChosen) yearEnd.value = usualYearEnd(product.value, new Date());
    showPeriod();
  };
  product.addEventListener("change", showProduct);
  yearEnd.addEventListener("input", () => {
    yearEndChosen = true;
    showPeriod();
  });

  byId("newBookForm").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!window.formErrors.requireFields(["newBookYearEnd"])) return;
    const parameters = { new: "1", yearEnd: yearEnd.value };
    if (product.value === "ltd" && company.value.trim()) {
      const isCompanyNumber = () => company.value.trim() === "" || COMPANY_NUMBER.test(normaliseCompanyNumber(company.value));
      if (!isCompanyNumber()) {
        const message = siteText("accounting.company-number-form", "The company number must be 8 characters, like 01234567 or SC123456");
        window.formErrors.showFormErrors([{ input: company, message, passes: isCompanyNumber }]);
        return;
      }
      parameters.company = normaliseCompanyNumber(company.value);
    }
    window.location.assign(accountingHref(product.value, parameters));
  });
  showProduct();
}

function signedIn() {
  try {
    return Boolean(localStorage.getItem("cognitoIdToken"));
  } catch {
    return false;
  }
}

if (typeof document !== "undefined" && byId("booksTable") && signedIn()) {
  prepareNewBook();
  showBooks();
}
