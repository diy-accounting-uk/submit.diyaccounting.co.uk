// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/accounting.page.js
// /accounting/: every DIYA-GL book the signed-in person can reach, one row for each book id. The rows
// join the account (GET /api/v1/diya-gl), the books Submit keeps in this browser (lib/book-store.js) and
// the books the DIYA-GL pages keep in it, read through those pages' own /accounting/autosave.js. This
// script never opens their database: opened before they made it, it would have no store and they would
// never make one. Opening, downloading and starting a book are links to the DIYA-GL pages, which
// answer every other address under /accounting/. A book deletes from the places the person chooses, the
// account first: a book that the account refuses to delete stays in the browser too. A file is read here,
// in the browser, and opens as a new book of Submit's store.

import { BOOK_PRODUCTS, deleteBook, listBooks, newBookId, readBookFile, saveBook } from "./lib/book-store.js";
import { browserCopySentence } from "./lib/receipt-book.js";
import { fetchWithIdToken } from "./lib/services/api-client.js";
import { normaliseCompanyNumber } from "./lib/services/companies-house-service.js";

const DIYA_GL_STORE_SCRIPT = "/accounting/autosave.js";
const DIYA_GL_STORE_WAIT_MS = 5000;
const COMPANY_NUMBER = /^[A-Z0-9]{8}$/;
const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const URGENT_MS = 7 * DAY_MS;
const SPREADSHEET_KINDS = new Set(["workbook", "package-zip", "package-set"]);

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
  pagesStore = store;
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

/**
 * The days, hours, minutes and seconds until a time, none below zero.
 * @param {number} milliseconds
 * @returns {{days: number, hours: number, minutes: number, seconds: number}}
 */
export function timeLeftOf(milliseconds) {
  const left = Math.max(0, milliseconds);
  return {
    days: Math.floor(left / DAY_MS),
    hours: Math.floor((left % DAY_MS) / HOUR_MS),
    minutes: Math.floor((left % HOUR_MS) / MINUTE_MS),
    seconds: Math.floor((left % MINUTE_MS) / SECOND_MS),
  };
}

const twoDigits = (number) => String(number).padStart(2, "0");

function daysText(days) {
  if (days === 1) return siteText("accounting.one-day", "1 day");
  // Welsh softens the noun after two.
  if (days === 2) return siteText("accounting.two-days", "2 days");
  return siteText("accounting.day-count", "{days} days", { days });
}

function clockText({ days, hours, minutes, seconds }, { withSeconds }) {
  const clock = [hours, minutes, ...(withSeconds ? [seconds] : [])].map(twoDigits).join(":");
  return `${daysText(days)} ${clock}`.replaceAll(" ", "\u00a0");
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// The clock that ticks is for the eye. A screen reader reads the sentence beside it, which does not change.
function countdown(until) {
  const element = document.createElement("div");
  element.className = "accounting-countdown";
  element.dataset.until = until;
  const { days } = timeLeftOf(Date.parse(until) - Date.now());
  const spoken = document.createElement("span");
  spoken.className = "visually-hidden";
  spoken.textContent =
    days > 0
      ? siteText("accounting.time-left-spoken", "Time left until deletion: {days}.", { days: daysText(days) })
      : siteText("accounting.time-left-last-day", "Time left until deletion: less than 1 day.");
  const shown = document.createElement("div");
  shown.setAttribute("aria-hidden", "true");
  const label = document.createElement("span");
  label.className = "accounting-detail";
  label.textContent = siteText("accounting.time-left", "Time left until deletion");
  const clock = document.createElement("strong");
  clock.className = "accounting-clock";
  shown.append(label, clock);
  const urgent = document.createElement("p");
  urgent.className = "accounting-urgent";
  urgent.hidden = true;
  element.append(spoken, shown, urgent);
  drawCountdown(element);
  return element;
}

function drawCountdown(element) {
  const left = Date.parse(element.dataset.until) - Date.now();
  const text = clockText(timeLeftOf(left), { withSeconds: !reducedMotion() });
  const clock = element.querySelector(".accounting-clock");
  if (clock.textContent !== text) clock.textContent = text;
  const urgent = element.querySelector(".accounting-urgent");
  if (left > URGENT_MS || !urgent.hidden) return;
  element.classList.add("accounting-countdown--urgent");
  urgent.textContent = siteText("accounting.deleted-soon", "Your account deletes this copy soon. Download a copy to keep it.");
  urgent.hidden = false;
}

let countdownTimer = null;

function runCountdowns() {
  clearInterval(countdownTimer);
  if (!document.querySelector(".accounting-countdown")) return;
  countdownTimer = setInterval(() => document.querySelectorAll(".accounting-countdown").forEach(drawCountdown), SECOND_MS);
}

function placesCell(row) {
  const places = document.createElement("ul");
  places.className = "accounting-places";
  if (row.account) {
    const place = document.createElement("li");
    place.append(siteText("accounting.place-account", "Your account"));
    const details = [
      savedFromText(row.account.savedFrom),
      row.account.keptUntil
        ? siteText("accounting.kept-until", "Kept until {date}", { date: dateText(row.account.keptUntil) })
        : siteText("accounting.kept-until-deleted", "Kept until you delete it"),
    ];
    place.append(...details.filter(Boolean).map(detailLine));
    if (row.account.keptUntil) place.append(countdown(row.account.keptUntil));
    places.append(place);
  }
  if (row.browser) {
    const place = document.createElement("li");
    place.append(
      siteText("accounting.place-browser", "This browser"),
      detailLine(siteText("accounting.kept-until-cleared", "Kept until this browser's data is cleared")),
    );
    places.append(place);
  }
  return [places];
}

function actionLink(row, text, parameters) {
  const link = document.createElement("a");
  link.className = "secondary-button";
  link.href = accountingHref(row.product, parameters);
  link.textContent = text;
  return link;
}

function deleteButton(row) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "secondary-button accounting-delete";
  button.textContent = siteText("accounting.delete", "Delete");
  button.addEventListener("click", () => askToDelete(row));
  return button;
}

function actionsCell(row) {
  const { bookId } = row;
  // Only a DIYA-GL page for the book's type can open it.
  const opens = BOOK_PRODUCTS.includes(row.product);
  const actions = [
    opens && actionLink(row, siteText("accounting.open", "Open"), { open: bookId }),
    opens &&
      row.account?.keptUntil &&
      actionLink(row, siteText("accounting.download-copy", "Download a copy"), { open: bookId, download: "book" }),
    deleteButton(row),
  ].filter(Boolean);
  const list = document.createElement("ul");
  list.className = "accounting-actions";
  for (const action of actions) {
    action.setAttribute("aria-label", `${action.textContent}: ${bookName(row)}`);
    const item = document.createElement("li");
    item.append(action);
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
    if (column === 3) cell.className = "accounting-saved";
    const value = document.createElement("div");
    value.append(...content);
    cell.append(value);
    element.append(cell);
  });
  return element;
}

// What each place last answered, or null for a place that was not read, and the DIYA-GL pages' own store.
const places = { account: null, submitStore: null, diyaGl: null };
let needsResidentPro = false;
let pagesStore = null;

const isBrowserRead = () => Boolean(places.submitStore && places.diyaGl);

function drawBooks() {
  const rows = rowsOf(Object.values(places).flatMap((copies) => copies ?? []));
  byId("booksTable")
    .querySelector("tbody")
    .replaceChildren(...rows.map(rowElement));
  byId("booksTable").hidden = rows.length === 0;
  byId("noBooks").hidden = rows.length > 0 || !places.account || !isBrowserRead();
  byId("residentProLine").hidden = !needsResidentPro;
  byId("browserCopyNote").textContent = browserCopySentence();
  byId("browserCopyNote").hidden = !rows.some((row) => row.browser && !row.account);
  runCountdowns();
}

async function showBooks() {
  byId("booksStatus").textContent = siteText("accounting.loading", "Finding your DIYA-GL books…");
  const [account, submitStore, diyaGl] = await Promise.allSettled([accountBooks(), submitStoreBooks(), diyaGlStoreBooks()]);
  byId("booksStatus").textContent = "";

  const unread = [account, submitStore, diyaGl].filter(({ status }) => status === "rejected");
  for (const { reason } of unread) console.error("Accounting: DIYA-GL books not read:", reason);
  places.account = account.value?.copies ?? null;
  places.submitStore = submitStore.value ?? null;
  places.diyaGl = diyaGl.value ?? null;
  needsResidentPro = Boolean(account.value?.needsResidentPro);
  byId("accountUnread").hidden = Boolean(places.account);
  byId("browserUnread").hidden = isBrowserRead();
  drawBooks();
}

const bothPlaces = () => siteText("accounting.both-places", "your account and this browser");
const theAccount = () => siteText("accounting.the-account", "your account");
const thisBrowser = () => siteText("accounting.this-browser", "this browser");

const chosenPlaces = () => ({ account: byId("deleteFromAccount").checked, browser: byId("deleteFromBrowser").checked });

function placesText({ account, browser }) {
  if (account && browser) return bothPlaces();
  return account ? theAccount() : thisBrowser();
}

function showProblem(element, text) {
  element.textContent = text;
  element.hidden = !text;
}

// The account answers a book that the law asks the business to keep with 409, and deletes it only when asked again.
async function deleteFromAccount(bookId, { early }) {
  const response = await fetchWithIdToken(`/api/v1/diya-gl/${encodeURIComponent(bookId)}${early ? "?confirm=early" : ""}`, {
    method: "DELETE",
  });
  // A book that another tab deleted is gone, which is what the person asked for.
  if (response.ok || response.status === 404) return null;
  const body = await response.json().catch(() => ({}));
  if (response.status === 409 && body.error?.code === "early-delete") return { warning: body.message };
  throw new Error(`HTTP ${response.status}`);
}

// Every browser copy goes, or this throws: a copy left in one of the two stores would show again.
async function deleteFromBrowser(bookId) {
  await deleteBook(bookId);
  places.submitStore = places.submitStore?.filter((copy) => copy.bookId !== bookId) ?? null;
  if (!pagesStore) throw new Error(`${DIYA_GL_STORE_SCRIPT} did not load`);
  if (!(await pagesStore.deleteBook(bookId))) throw new Error("the DIYA-GL pages' store kept the book");
  places.diyaGl = places.diyaGl?.filter((copy) => copy.bookId !== bookId) ?? null;
}

let deleting = null;

function showDeleteButtons() {
  const { row, early } = deleting;
  byId("deleteConfirm").textContent = early
    ? siteText("accounting.delete-anyway", "Delete anyway")
    : siteText("accounting.delete", "Delete");
  byId("deleteCancel").textContent = early
    ? siteText("accounting.delete-keep", "Keep the DIYA-GL book")
    : siteText("accounting.delete-cancel", "Cancel");
  byId("deleteQuestion").hidden = early;
  byId("deleteEarly").hidden = !early;
  byId("deletePlaces").hidden = !(row.account && row.browser);
}

function askToDelete(row) {
  deleting = { row, early: false };
  byId("deleteHeading").textContent = siteText("accounting.delete-heading", "Delete {name}", { name: bookName(row) });
  byId("deleteAbout").textContent = [productName(row.product), periodText(row.periodStart, row.periodEnd)].filter(Boolean).join(", ");
  byId("deleteFromAccount").checked = Boolean(row.account);
  byId("deleteFromBrowser").checked = Boolean(row.browser);
  const onePlace = row.account
    ? siteText(
        "accounting.delete-account-only",
        "It is in your account, with every saved version. This page finds no copy in this browser.",
      )
    : siteText("accounting.delete-browser-only", "It is in this browser. This page finds no copy in your account.");
  const unread =
    (!places.account &&
      !row.account &&
      siteText("accounting.delete-account-unread", "It is in this browser. Your account could not be read, so it can hold a copy too.")) ||
    (!isBrowserRead() &&
      !row.browser &&
      siteText(
        "accounting.delete-browser-unread",
        "It is in your account, with every saved version. This browser could not be read, so it can hold a copy too.",
      ));
  byId("deleteOnePlace").textContent = unread || onePlace;
  byId("deleteOnePlace").hidden = Boolean(row.account && row.browser);
  showProblem(byId("deleteProblem"), "");
  showDeleteButtons();
  byId("deleteDialog").showModal();
  byId("deleteHeading").focus();
}

function setDeleteBusy(busy) {
  deleting.busy = busy;
  byId("deleteConfirm").disabled = busy;
  byId("deleteCancel").disabled = busy;
  if (busy) byId("deleteConfirm").textContent = siteText("accounting.deleting", "Deleting…");
  else showDeleteButtons();
}

// The row that takes the deleted one's place gets the focus, or the start buttons when no row is left.
function focusAfterDelete(bookId, position) {
  const rows = [...byId("booksTable").querySelectorAll("tbody tr")];
  const row = rows.find((each) => each.dataset.bookId === bookId) ?? rows[Math.min(position, rows.length - 1)];
  (row?.querySelector(".accounting-actions a, .accounting-actions button") ?? byId("noBooksNew")).focus();
}

function closeDeleteDialog(bookId) {
  const position = [...byId("booksTable").querySelectorAll("tbody tr")].findIndex((each) => each.dataset.bookId === bookId);
  byId("deleteDialog").close();
  drawBooks();
  focusAfterDelete(bookId, position);
}

async function deleteChosen() {
  const { row, early } = deleting;
  const { bookId } = row;
  const name = bookName(row);
  const chosen = chosenPlaces();
  showProblem(byId("deleteProblem"), "");
  if (!chosen.account && !chosen.browser) {
    showProblem(byId("deleteProblem"), siteText("accounting.delete-choose", "Choose where to delete it from"));
    byId("deleteFromAccount").focus();
    return;
  }
  setDeleteBusy(true);
  if (chosen.account) {
    try {
      const refusal = await deleteFromAccount(bookId, { early });
      if (refusal) {
        deleting.early = true;
        byId("deleteEarlyWarning").textContent = refusal.warning;
        setDeleteBusy(false);
        byId("deleteHeading").focus();
        return;
      }
    } catch (error) {
      console.error("Accounting: the account did not delete the DIYA-GL book:", error);
      showProblem(
        byId("deleteProblem"),
        row.browser
          ? siteText(
              "accounting.delete-account-failed-both",
              "Your account did not confirm that it deleted the DIYA-GL book. This browser still has its copy. Try again.",
            )
          : siteText("accounting.delete-account-failed", "Your account did not confirm that it deleted the DIYA-GL book. Try again."),
      );
      setDeleteBusy(false);
      return;
    }
    places.account = places.account?.filter((copy) => copy.bookId !== bookId) ?? null;
  }
  let problem = "";
  if (chosen.browser) {
    try {
      await deleteFromBrowser(bookId);
    } catch (error) {
      console.error("Accounting: this browser did not delete the DIYA-GL book:", error);
      problem = chosen.account
        ? siteText(
            "accounting.delete-browser-failed-both",
            "{name} is deleted from your account, but this browser could not delete its copy. Reload the page and try again.",
            { name },
          )
        : siteText("accounting.delete-browser-failed", "This browser could not delete {name}. Reload the page and try again.", { name });
    }
  }
  setDeleteBusy(false);
  closeDeleteDialog(bookId);
  showProblem(byId("booksProblem"), problem);
  if (!problem)
    byId("booksMessage").textContent = siteText("accounting.deleted", "{name} is deleted from {places}.", {
      name,
      places: placesText(chosen),
    });
}

function prepareDelete() {
  byId("deleteConfirm").addEventListener("click", deleteChosen);
  byId("deleteCancel").addEventListener("click", () => byId("deleteDialog").close());
  byId("deleteDialog").addEventListener("cancel", (event) => {
    if (deleting.busy) event.preventDefault();
  });
  // A browser closes a dialog on a repeated Escape without asking. The answer to come belongs to this book, so the
  // dialog stays until it is here, and no other book's dialog can take it.
  byId("deleteDialog").addEventListener("close", () => {
    if (deleting.busy) byId("deleteDialog").showModal();
  });
}

const linesText = (count) =>
  (count === 1 ? siteText("accounting.one-line", "1 line") : siteText("accounting.line-count", "{count} lines", { count })).replaceAll(
    " ",
    "\u00a0",
  );

function prepareFile() {
  const input = byId("fromFileInput");
  let found = null;
  let choices = 0;
  const choose = () => input.click();
  byId("fromFileChoose").addEventListener("click", choose);
  byId("noBooksFile").addEventListener("click", choose);
  byId("noBooksNew").addEventListener("click", () => byId("newBookProduct").focus());

  input.addEventListener("change", async () => {
    const [file] = input.files;
    if (!file) return;
    const choice = ++choices;
    found = null;
    byId("fromFileFound").hidden = true;
    showProblem(byId("fromFileProblem"), "");
    byId("fromFileStatus").textContent = siteText("accounting.file-reading", "Reading {file}…", { file: file.name });
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const bundle = await import("./lib/books-bundle.js");
      const { kind, product, book, lines } = await readBookFile(bundle, bytes, file.name);
      if (choice !== choices) return;
      if (!BOOK_PRODUCTS.includes(product))
        throw new Error(siteText("accounting.file-no-book", "This file holds no DIYA-GL book that this site opens."));
      const document = JSON.parse(bundle.writeBookJson(book, lines));
      const copy = browserCopy({ product, label: file.name, document: document.book });
      found = { product, book: document, source: SPREADSHEET_KINDS.has(kind) ? "package" : "book-file" };
      byId("fromFileName").textContent = bookName(copy);
      byId("fromFileDetails").textContent = [productName(product), periodText(copy.periodStart, copy.periodEnd), linesText(lines.length)]
        .filter(Boolean)
        .join(", ");
      byId("fromFileFound").hidden = false;
      byId("fromFileName").focus();
    } catch (error) {
      if (choice !== choices) return;
      showProblem(
        byId("fromFileProblem"),
        siteText("accounting.file-not-read", "{file} was not read: {reason}", { file: file.name, reason: error.message }),
      );
      byId("fromFileChoose").focus();
    } finally {
      if (choice === choices) byId("fromFileStatus").textContent = "";
      input.value = "";
    }
  });

  byId("fromFileOpen").addEventListener("click", async () => {
    const bookId = newBookId();
    try {
      await saveBook({ bookId, ...found });
    } catch (error) {
      console.error("Accounting: this browser did not keep the DIYA-GL book:", error);
      showProblem(
        byId("fromFileProblem"),
        siteText(
          "accounting.file-not-kept",
          "This browser could not keep the DIYA-GL book, so it cannot open. A private window, or a setting that blocks site data, can cause this.",
        ),
      );
      return;
    }
    window.location.assign(accountingHref(found.product, { open: bookId }));
  });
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
  prepareFile();
  prepareDelete();
  showBooks();
}
