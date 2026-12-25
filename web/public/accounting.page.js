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
// in the browser, and opens as a new book of Submit's store. Each row has one tag that says where its book
// is (lib/book-places.js), and a book that the account does not hold is saved to it from here (lib/account-save.js).
// Without Resident Pro a save opens the dialog that offers it (widgets/save-to-account-dialog.js), and after the
// purchase this page saves the books that were asked for (lib/save-after-purchase.js). Where the two copies of a book
// differ, the person chooses one (widgets/choose-copy-dialog.js) and the account keeps the other as an earlier version.

import { BOOK_PRODUCTS, deleteBook, listBooks, newBookId, readBookFile, saveBook } from "./lib/book-store.js";
import {
  ACCOUNT_BOOK_LIMIT,
  isAccountBookId,
  copyAsRead,
  isLaterFormat,
  latestInAccount,
  restoreInAccount,
  saveToAccount,
} from "./lib/account-save.js";
import { isUnsaved, newerCopyOf, placeOf } from "./lib/book-places.js";
import { isLaterFormatError, laterFormatText, notReadReason } from "./lib/later-format.js";
import { bundleChangeNotes } from "./lib/bundle-change-notes.js";
import { residentProSendsIncomeTax } from "./lib/bundle-description.js";
import { booksToSave, forgetBooksToSave, noteBooksToSave, notePayment } from "./lib/save-after-purchase.js";
import { openChooseCopyDialog } from "./widgets/choose-copy-dialog.js";
import { openSaveToAccountDialog } from "./widgets/save-to-account-dialog.js";
import { fetchCatalogText, fetchCurrentEnvironmentName, parseCatalogueText } from "./lib/services/catalog-service.js";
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
const RESIDENT_PRO = "resident-pro";
const LOOK_OFTEN_FOR_MS = 2 * MINUTE_MS;
const LOOK_OFTEN_MS = 3 * SECOND_MS;
const LOOK_SELDOM_MS = 30 * SECOND_MS;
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
    savedFrom: book.savedFrom,
    keptUntil: book.retention === "sandbox" ? book.expiresAt : null,
    version: book.latestVersion,
    etag: book.latestETag,
  };
}

// The name a browser copy holds is the business's own; label is for a book that states none.
function browserCopy({ bookId, product, savedAt, label, content }) {
  const { entityInformation, documentInfo } = content?.book ?? {};
  const company = entityInformation?.organizationIdentifier;
  return {
    bookId,
    product,
    name: company ? "" : label,
    company,
    periodStart: isoDay(documentInfo?.periodCoveredStart),
    periodEnd: isoDay(documentInfo?.periodCoveredEnd),
    savedAt,
    content,
  };
}

const ROW_FIELDS = ["bookId", "product", "name", "company", "periodStart", "periodEnd", "savedAt"];

/**
 * One row for each book id, latest save first. A field comes from the copy saved last that holds it. Of two copies in
 * this browser the DIYA-GL pages' own is the one that opens, so it is the row's.
 * @param {{account?: object[]|null, submitStore?: object[]|null, diyaGl?: object[]|null}} places
 * @returns {object[]}
 */
export function rowsOf({ account, submitStore, diyaGl }) {
  const copies = [...(account ?? []), ...(diyaGl ?? []), ...(submitStore ?? [])];
  const latestFirst = copies.sort((a, b) => (Date.parse(b.savedAt) || 0) - (Date.parse(a.savedAt) || 0));
  const rows = new Map();
  for (const copy of latestFirst) {
    const row = rows.get(copy.bookId) ?? {};
    for (const field of ROW_FIELDS) if (!row[field]) row[field] = copy[field];
    rows.set(copy.bookId, row);
  }
  const copyIn = (place, bookId) => place?.find((copy) => copy.bookId === bookId);
  return [...rows.values()].map((row) => ({
    ...row,
    account: copyIn(account, row.bookId),
    browser: copyIn(diyaGl, row.bookId) ?? copyIn(submitStore, row.bookId),
  }));
}

// A subscription that waits for a payment is not active, and its paid time can still be running: it has no end date to show.
function residentProOf(entitlement) {
  const { reason, expiry } = entitlement ?? {};
  const hasEnded = reason === "expired";
  return {
    needsResidentPro: Boolean(entitlement?.refusal),
    hasEnded,
    endedOn: hasEnded && expiry && Date.parse(expiry) <= Date.now() ? expiry : null,
  };
}

async function accountBooks() {
  const response = await fetchWithIdToken("/api/v1/diya-gl");
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { entitlement, books } = await response.json();
  const residentPro = residentProOf(entitlement);
  const copies = books.map(accountCopy);
  // A person who removed the bundle has none that ended, and the account deletes its copies all the same.
  const hasEnded = residentPro.hasEnded || (residentPro.needsResidentPro && copies.some(({ keptUntil }) => keptUntil));
  return { ...residentPro, hasEnded, copies };
}

async function submitStoreBooks() {
  const records = await listBooks();
  return records.map(({ bookId, product, book, receivedAt }) =>
    browserCopy({ bookId, product, savedAt: receivedAt, content: book && { book: book.book, lines: book.lines } }),
  );
}

// Rejects when the script does not load, or gives no store, in the time a reader waits for a page.
function diyaGlStore() {
  if (window.DiyaGlAutosave) return Promise.resolve(window.DiyaGlAutosave);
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
      return browserCopy({ bookId, product, savedAt, label: name, content: record && { book: record.book, lines: record.lines } });
    }),
  );
}

function bookName(row) {
  return row.name || row.company || siteText("accounting.no-name", "DIYA-GL book with no name");
}

// A site's address and the format's name do not break at the hyphen.
function setWords(element, text) {
  const parts = text.split(/(diya-gl\.co\.uk|DIYA-GL)/).filter(Boolean);
  element.replaceChildren(
    ...parts.map((part) => {
      const words = document.createElement("span");
      if (/^diya-gl/i.test(part)) words.className = "accounting-address";
      words.textContent = part;
      return words;
    }),
  );
}

function detailLine(text) {
  const line = document.createElement("span");
  line.className = "accounting-detail";
  setWords(line, text);
  return line;
}

function nameCell(row) {
  const name = document.createElement("strong");
  name.textContent = bookName(row);
  const company = bookName(row).includes(row.company) ? "" : row.company;
  const details = [company, productName(row.product), periodText(row.periodStart, row.periodEnd)];
  return [name, ...details.filter(Boolean).map(detailLine)];
}

// A date stays on one line.
const dateText = (value) => HmrcDisplayFormat.formatDate(value).replaceAll(" ", "\u00a0");

function periodText(start, end) {
  if (start && end) return siteText("widget.date-range", "{start} to {end}", { start: dateText(start), end: dateText(end) });
  if (end) return siteText("accounting.year-to", "Year to {date}", { date: dateText(end) });
  return "";
}

// "today at 14:05" on the same day, else "21 Dec 2026".
function whenText(value) {
  const date = new Date(value);
  if (date.toDateString() !== new Date().toDateString()) return dateText(value);
  const time = [date.getHours(), date.getMinutes()].map(twoDigits).join(":");
  return siteText("accounting.today-at", "today at {time}", { time }).replaceAll(" ", "\u00a0");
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

function tagText({ tag, account }) {
  if (account?.keptUntil && tag !== "differ")
    return siteText("accounting.kept-until", "Kept until {date}", { date: dateText(account.keptUntil) });
  switch (tag) {
    case "account":
      return siteText("accounting.tag-account", "In your account");
    case "browser":
      return siteText("accounting.tag-browser", "Only in this browser");
    case "newer-browser":
      return siteText("accounting.tag-newer-browser", "Newer in this browser");
    case "newer-account":
      return siteText("accounting.tag-newer-account", "Newer in your account");
    case "differ":
      return siteText("accounting.tag-differ", "Two copies differ");
    case "unread-account":
      return siteText("accounting.tag-in-browser", "In this browser");
    case "unknown":
      return siteText("accounting.tag-both", "In your account and this browser");
    default:
      return siteText("accounting.tag-checking", "Checking your account…");
  }
}

function browserOnlyText({ browser, note }) {
  const when = whenText(browser.savedAt);
  const { download } = note ?? {};
  if (!download?.at)
    return siteText("accounting.line-browser", "Last changed {when}. Not in your account. If this browser's data is cleared, it is gone.", {
      when,
    });
  const date = dateText(download.at);
  return download.fingerprint && download.fingerprint === browser.fingerprint
    ? siteText("accounting.line-downloaded", "Last changed {when}. You downloaded this copy on {date}.", { when, date })
    : siteText("accounting.line-downloaded-before", "Last changed {when}. You downloaded a copy on {date}, before the last change.", {
        when,
        date,
      });
}

function accountText({ account, browser }) {
  const when = whenText(account.savedAt);
  if (browser) return siteText("accounting.line-account-same", "Saved {when}. This browser has the same copy.", { when });
  if (!isBrowserRead()) return siteText("accounting.line-account", "Saved {when}.", { when });
  return siteText("accounting.line-account-only", "Saved {when}. Not in this browser.", { when });
}

function lineText(row) {
  const { tag, account, browser, note, isTheirsLater } = row;
  switch (tag) {
    case "account":
      return accountText(row);
    case "browser":
      return browserOnlyText(row);
    case "newer-browser":
      return siteText("accounting.line-newer-browser", "Changed here {when}. Your account has the copy of {date}.", {
        when: whenText(browser.savedAt),
        date: dateText(account.savedAt),
      });
    case "newer-account":
      return siteText(
        "accounting.line-newer-account",
        "{saved} on {date}. This browser has the copy of {copy}. Open gets the newer copy.",
        {
          saved: savedFromText(account.savedFrom) || siteText("accounting.saved", "Saved"),
          date: dateText(account.savedAt),
          copy: dateText(note?.account?.savedAt ?? browser.savedAt),
        },
      );
    case "differ":
      return note?.account?.fingerprint
        ? siteText("accounting.line-differ", "Changed here {when}, and in your account on {date}.", {
            when: whenText(browser.savedAt),
            date: dateText(account.savedAt),
          })
        : siteText("accounting.line-differ-unknown", "This browser's copy is from {when}, and your account's is from {date}.", {
            when: whenText(browser.savedAt),
            date: dateText(account.savedAt),
          });
    case "unknown":
      if (isTheirsLater) {
        const saved = siteText("accounting.line-account", "Saved {when}.", { when: whenText(account.savedAt) });
        return `${saved} ${laterFormatText()}.`;
      }
      return siteText("accounting.line-unknown", "Saved in your account {when}. This page could not compare it with this browser's copy.", {
        when: whenText(account.savedAt),
      });
    default:
      return siteText("accounting.line-checking", "In this browser, last changed {when}.", { when: whenText(browser.savedAt) });
  }
}

function placesCell(row) {
  const tag = document.createElement("span");
  tag.className = "accounting-tag";
  tag.dataset.tag = row.account?.keptUntil && row.tag !== "differ" ? "dated" : row.tag;
  tag.textContent = tagText(row);
  const ownPage = isSavedOnOwnPage(row)
    ? [
        detailLine(
          siteText(
            "accounting.line-own-page",
            "This list cannot save it to your account. Choose Open, then Save to my account on the page that opens.",
          ),
        ),
      ]
    : [];
  return [tag, detailLine(lineText(row)), ...ownPage, ...(row.account?.keptUntil ? [countdown(row.account.keptUntil)] : [])];
}

function actionLink(row, text, parameters) {
  const link = document.createElement("a");
  link.className = "secondary-button";
  link.href = accountingHref(row.product, parameters);
  link.textContent = text;
  return link;
}

const saveText = () => siteText("accounting.save", "Save to my account");

function saveAction(row) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "secondary-button";
  const isSaving = saving.has(row.bookId);
  button.textContent = isSaving ? siteText("accounting.saving", "Saving…") : saveText();
  if (isSaving) button.setAttribute("aria-busy", "true");
  button.setAttribute("aria-disabled", String(isSaving));
  button.addEventListener("click", () => {
    if (needsResidentPro) offerResidentPro([row]);
    else if (!saving.has(row.bookId)) saveRow(row);
  });
  return button;
}

function chooseButton(row) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "secondary-button";
  button.textContent = siteText("accounting.choose-copy", "Choose a copy");
  button.addEventListener("click", () => askWhichCopy(row));
  return button;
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
    opens && (row.tag === "differ" ? chooseButton(row) : actionLink(row, siteText("accounting.open", "Open"), { open: bookId })),
    isSavable(row) && !isAwaitingPayment && saveAction(row),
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
  const cells = [nameCell(row), placesCell(row), actionsCell(row)];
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

// What each place last answered: null for a place that was not read, undefined for one that has not answered yet.
// Then the DIYA-GL pages' own store.
const places = { account: undefined, submitStore: undefined, diyaGl: undefined };
let needsResidentPro = false;
// The account has answered, and takes saves.
let isResident = false;
let hasEnded = false;
let endedOn = null;
// Paid for Resident Pro, and the account does not say so yet: nothing here offers it a second time.
let isAwaitingPayment = false;
let pagesStore = null;
// By book id: the account's copy read to compare it ({ etag, fingerprint }, no fingerprint when it could not be read).
const compared = new Map();
const saving = new Set();

const isBrowserRead = () => Boolean(places.submitStore && places.diyaGl);

function accountState() {
  if (places.account === undefined) return "pending";
  return places.account ? "read" : "unread";
}

// An earlier copy of the DIYA-GL pages' script notes nothing and gives no fingerprint.
const noteOf = (bookId) => pagesStore?.noteOf?.(bookId) ?? null;

function taggedRows() {
  return rowsOf(places).map((row) => {
    const note = noteOf(row.bookId);
    const comparison = row.account && compared.get(row.bookId)?.etag === row.account.etag ? compared.get(row.bookId) : null;
    const tag = placeOf({
      account: row.account,
      accountState: accountState(),
      browser: row.browser,
      note: note?.account,
      fingerprint: row.browser?.fingerprint,
      accountFingerprint: comparison?.fingerprint,
      comparison: comparison && (comparison.fingerprint ? "done" : "failed"),
    });
    return { ...row, note, tag, isTheirsLater: Boolean(comparison?.isTheirsLater) };
  });
}

const isWithoutAccount = (row) => isUnsaved(row.tag) && BOOK_PRODUCTS.includes(row.product) && Boolean(row.browser.content);

const isSavable = (row) => isWithoutAccount(row) && isAccountBookId(row.bookId);

// The account refuses the id of an old book. The DIYA-GL page saves such a book under an id of the account's own.
const isSavedOnOwnPage = (row) => isWithoutAccount(row) && !isAccountBookId(row.bookId);

const loadBundle = () => import("./lib/books-bundle.js");

async function addFingerprints(copies) {
  if (!pagesStore?.fingerprintOf) return;
  await Promise.all(
    copies.map(async (copy) => {
      if (copy.content) copy.fingerprint = await pagesStore.fingerprintOf(copy.content);
    }),
  );
}

// The fingerprint to compare with the browser's copy: the browser's own when the two are one book, in whatever format the
// browser kept it.
async function fingerprintOfAccountCopy(bundle, { product, browser }, theirs) {
  const fingerprint = await pagesStore.fingerprintOf(theirs.content);
  if (fingerprint === browser.fingerprint || isLaterFormat(bundle, browser.content.book)) return fingerprint;
  // A copy that the library cannot read stays another book than the account's.
  const read = await copyAsRead(bundle, { product, ...browser.content }).catch((error) => {
    console.warn("Accounting: this browser's copy was not read to compare it:", error);
    return null;
  });
  return read && (await pagesStore.fingerprintOf(read)) === fingerprint ? browser.fingerprint : fingerprint;
}

// Reads the account's copy of each book that the notes cannot place. A copy with the browser's own content is noted, so
// that the next visit reads nothing.
async function compareCopies() {
  const rows = taggedRows().filter(({ tag }) => tag === "compare");
  await Promise.all(
    rows.map(async (row) => {
      const { bookId, account, browser } = row;
      let fingerprint = null;
      let isTheirsLater = false;
      try {
        const bundle = await loadBundle();
        fingerprint = await fingerprintOfAccountCopy(bundle, row, await latestInAccount(bundle, bookId));
        if (fingerprint === browser.fingerprint)
          await pagesStore.noteInAccount(bookId, browser.content, { version: account.version, savedAt: account.savedAt });
      } catch (error) {
        console.error("Accounting: the account's copy was not read to compare it:", error);
        isTheirsLater = isLaterFormatError(error);
      }
      compared.set(bookId, { etag: account.etag, fingerprint, isTheirsLater });
    }),
  );
}

const focusedAction = () => {
  const { activeElement } = document;
  const bookId = activeElement?.closest("#booksTable tr")?.dataset.bookId;
  return bookId ? { bookId, index: [...activeElement.closest("ul").querySelectorAll("a, button")].indexOf(activeElement) } : null;
};

const rowOnPage = (bookId) => byId("booksTable").querySelector(`tr[data-book-id="${CSS.escape(bookId)}"]`);

function drawBooks() {
  const rows = taggedRows();
  const focused = focusedAction();
  byId("booksTable")
    .querySelector("tbody")
    .replaceChildren(...rows.map(rowElement));
  if (focused) rowOnPage(focused.bookId)?.querySelectorAll(".accounting-actions a, .accounting-actions button")[focused.index]?.focus();
  byId("booksTable").hidden = rows.length === 0;
  byId("noBooks").hidden = rows.length > 0 || !places.account || !isBrowserRead();
  drawSaveBox(rows);
  byId("residentProLine").hidden = !needsResidentPro || isAwaitingPayment || !byId("saveBox").hidden;
  byId("accountKeepsNote").hidden = !rows.some(({ account }) => account && !account.keptUntil);
  byId("browserCopyNote").hidden = !rows.some(({ tag }) => tag === "browser");
  runCountdowns();
}

const listText = (names) =>
  names.length < 2
    ? names.join("")
    : siteText("accounting.names-and", "{names} and {last}", { names: names.slice(0, -1).join(", "), last: names.at(-1) });

function browserOnlyTitle(count, all) {
  if (count === 1 && all === 1) return siteText("accounting.box-browser-one", "Your DIYA-GL book is in this browser only");
  if (count === all) return siteText("accounting.box-browser-all", "Your {count} DIYA-GL books are in this browser only", { count });
  return count === 1
    ? siteText("accounting.box-browser-one-of", "1 of your DIYA-GL books is in this browser only")
    : siteText("accounting.box-browser-some", "{count} of your DIYA-GL books are in this browser only", { count });
}

function saveAllText(count) {
  if (count === 1) return saveText();
  if (count === 2) return siteText("accounting.save-both", "Save both to my account");
  return siteText("accounting.save-all", "Save all {count} to my account", { count });
}

function allSavedText(count) {
  if (count === 1) return siteText("accounting.all-saved-one", "Your DIYA-GL book is in your account.");
  if (count === 2) return siteText("accounting.all-saved-two", "Both DIYA-GL books are in your account.");
  return siteText("accounting.all-saved", "All {count} DIYA-GL books are in your account.", { count });
}

// What Resident Pro costs, from the catalogue: { year, month }, or null when it was not read.
let prices = null;
let catalogue = null;
let sendsIncomeTax = false;

async function readPrices() {
  try {
    catalogue = parseCatalogueText(await fetchCatalogText());
    sendsIncomeTax = residentProSendsIncomeTax(catalogue, await fetchCurrentEnvironmentName());
    const amountOf = (interval) =>
      catalogue.bundles.find(({ id }) => id === RESIDENT_PRO).prices.find((price) => price.interval === interval).amount;
    prices = { year: window.formatGbp(amountOf("year") / 100), month: window.formatGbp(amountOf("month") / 100) };
  } catch (error) {
    console.error("Accounting: the price of Resident Pro was not read:", error);
  }
}

const priceText = () => siteText("accounting.price", "{year} a year or {month} a month", prices);

function offerText(count) {
  if (hasEnded) return prices ? siteText("accounting.box-price", "Resident Pro is {price}.", { price: priceText() }) : "";
  if (count === 1)
    return prices
      ? siteText("accounting.box-offer-one", "Resident Pro saves it to your account, for {price}.", { price: priceText() })
      : siteText("accounting.box-offer-one-unpriced", "Resident Pro saves it to your account.");
  return prices
    ? siteText("accounting.box-offer", "Resident Pro saves them to your account, for {price}.", { price: priceText() })
    : siteText("accounting.box-offer-unpriced", "Resident Pro saves them to your account.");
}

function endedText(rows) {
  const dated = rows.filter(({ account }) => account?.keptUntil);
  const dates = new Set(dated.map(({ account }) => dateText(account.keptUntil)));
  const [date] = dates;
  const here = siteText("accounting.ended-changes", "Changes you make now are saved in this browser only.");
  if (dated.length === 0) return here;
  const kept =
    dated.length === 1
      ? siteText(
          "accounting.ended-one",
          "Your account keeps {name} until {date}, then deletes it. Renew Resident Pro to keep it, or download a copy before that date.",
          { name: bookName(dated[0]), date },
        )
      : dates.size === 1
        ? siteText(
            "accounting.ended-all",
            "Your account keeps {count} DIYA-GL books until {date}, then deletes them. Renew Resident Pro to keep them, or download a copy of each before that date.",
            { count: dated.length, date },
          )
        : siteText(
            "accounting.ended-dates",
            "Your account keeps {count} DIYA-GL books, each until its date below, then deletes them. Renew Resident Pro to keep them, or download a copy of each before its date.",
            { count: dated.length },
          );
  return `${kept} ${here}`;
}

const renewText = () => siteText("accounting.renew", "Renew Resident Pro");

function drawEndedBox(rows) {
  byId("saveBoxHeading").textContent = endedOn
    ? siteText("accounting.ended-heading", "Resident Pro ended on {date}", { date: dateText(endedOn) })
    : siteText("accounting.ended-heading-undated", "Resident Pro is not active");
  byId("saveBoxText").textContent = endedText(rows);
  byId("saveBoxButton").textContent = renewText();
}

// Books that the account never had are not changes to one that it has.
function drawNewToAccount(unsaved, newToAccount, all) {
  const names = listText(unsaved.map(bookName));
  if (newToAccount === unsaved.length) {
    setWords(byId("saveBoxHeading"), browserOnlyTitle(newToAccount, all));
    byId("saveBoxText").textContent = siteText("accounting.box-new-text", "{names}. Your account has no copy.", { names });
    return;
  }
  setWords(
    byId("saveBoxHeading"),
    siteText("accounting.box-new-and-changed", "{count} DIYA-GL books are not saved to your account as they are in this browser", {
      count: unsaved.length,
    }),
  );
  byId("saveBoxText").textContent = siteText("accounting.box-new-and-changed-text", "{names}. This browser has the newest copy of each.", {
    names,
  });
}

function drawSaveBox(rows) {
  const isKnown = accountState() === "read" && isBrowserRead() && !rows.some(({ tag }) => tag === "compare");
  const isAllSaved = rows.length > 0 && rows.every(({ tag, account }) => ["account", "newer-account"].includes(tag) && !account.keptUntil);
  byId("allSaved").hidden = !isKnown || !isAllSaved;
  byId("allSaved").textContent = allSavedText(rows.length);

  const unsaved = rows.filter(isSavable);
  const showsEnd = needsResidentPro && hasEnded && rows.length > 0;
  const box = byId("saveBox");
  box.hidden = accountState() !== "read" || isAwaitingPayment || (unsaved.length === 0 && !showsEnd);
  if (box.hidden) return;
  box.classList.toggle("accounting-save-box--ended", showsEnd);
  const offer = needsResidentPro ? offerText(unsaved.length) : "";
  byId("saveBoxOffer").textContent = offer;
  byId("saveBoxOffer").hidden = !offer;
  if (showsEnd) {
    drawEndedBox(rows);
    return;
  }
  byId("saveBoxButton").textContent = saveAllText(unsaved.length);
  if (needsResidentPro) {
    setWords(byId("saveBoxHeading"), browserOnlyTitle(unsaved.length, rows.length));
    byId("saveBoxText").textContent =
      unsaved.length === 1
        ? siteText("accounting.box-browser-text-one", "To keep a copy, open it and choose File, then Download a copy.")
        : siteText("accounting.box-browser-text", "To keep a copy of one, open it and choose File, then Download a copy.");
    return;
  }
  const newToAccount = unsaved.filter(({ account }) => !account).length;
  if (newToAccount > 0) {
    drawNewToAccount(unsaved, newToAccount, rows.length);
    return;
  }
  setWords(
    byId("saveBoxHeading"),
    unsaved.length === 1
      ? siteText("accounting.box-unsaved-one", "1 DIYA-GL book has changes that are not in your account")
      : siteText("accounting.box-unsaved", "{count} DIYA-GL books have changes that are not in your account", { count: unsaved.length }),
  );
  byId("saveBoxText").textContent = siteText("accounting.box-unsaved-text", "{names}. This browser holds the changes.", {
    names: listText(unsaved.map(bookName)),
  });
}

// The bundles that the person holds, for the dialog's words on a change of subscription. Without them the
// Bundles page's card still says it before the payment.
async function heldBundles() {
  try {
    const response = await fetchWithIdToken("/api/v1/bundle");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return (await response.json()).bundles ?? [];
  } catch (error) {
    console.error("Accounting: the bundles held were not read:", error);
    return [];
  }
}

function goToBuy(bookIds) {
  noteBooksToSave(bookIds);
  const bundles = window.siteLanguage?.chrome?.() === "cy" ? "/cy/bundles.html" : "/bundles.html";
  window.location.assign(`${bundles}?${new URLSearchParams({ next: window.location.pathname })}`);
}

let isOfferOpening = false;

async function offerResidentPro(rows) {
  if (isOfferOpening) return;
  isOfferOpening = true;
  sayOutcome("", "");
  const bundles = await heldBundles();
  isOfferOpening = false;
  openSaveToAccountDialog({
    books: rows.map((row) => ({
      name: bookName(row),
      downloadHref: accountingHref(row.product, { open: row.bookId, download: "book" }),
    })),
    prices,
    changeNotes: catalogue ? bundleChangeNotes({ catalogue, bundles, bundleId: RESIDENT_PRO, dateText }) : [],
    sendsIncomeTax,
    hasEnded,
    onBuy: () => goToBuy(rows.map(({ bookId }) => bookId)),
  });
}

async function readAccount() {
  const account = await accountBooks().catch((error) => {
    console.error("Accounting: DIYA-GL books not read:", error);
    return null;
  });
  places.account = account?.copies ?? null;
  if (account) {
    ({ needsResidentPro, hasEnded, endedOn } = account);
    isResident = !needsResidentPro;
  }
  drawUnread();
}

function sayUnread(id, isUnread, heading, sentences) {
  byId(id).hidden = !isUnread;
  if (!isUnread) return;
  setWords(byId(`${id}Heading`), heading);
  byId(`${id}Text`).textContent = sentences.filter(Boolean).join(" ");
}

// What this page could not read, and what the list shows without it.
function drawUnread() {
  const isAccountUnread = accountState() === "unread";
  const hasBrowserBooks = Boolean(places.submitStore?.length || places.diyaGl?.length);
  const isBrowserUnread = places.submitStore === null || places.diyaGl === null;
  const showsBrowser = isBrowserRead() && siteText("accounting.unread-shows-browser", "This list shows the DIYA-GL books in this browser.");
  if (navigator.onLine)
    sayUnread("accountUnread", isAccountUnread, siteText("accounting.account-unread-heading", "Your account could not be reached"), [
      showsBrowser,
      isBrowserUnread
        ? siteText("accounting.account-unread-missing-here", "A DIYA-GL book that is only in your account is missing from this list.")
        : siteText("accounting.account-unread-missing", "One that is only in your account is missing from it."),
    ]);
  else
    sayUnread("accountUnread", isAccountUnread, siteText("accounting.offline-heading", "You are offline"), [
      showsBrowser,
      isResident
        ? siteText("accounting.offline-saved", "Your changes are saved here, and go to your account when you are online again.")
        : siteText("accounting.offline-saved-here", "Your changes are saved here."),
    ]);
  sayUnread(
    "browserUnread",
    isBrowserUnread,
    hasBrowserBooks
      ? siteText("accounting.browser-unread-some", "Some of the DIYA-GL books in this browser could not be read")
      : siteText("accounting.browser-unread-heading", "The DIYA-GL books in this browser could not be read"),
    [
      !hasBrowserBooks && places.account && siteText("accounting.unread-shows-account", "This list shows the ones in your account."),
      siteText("accounting.browser-unread-why", "A private window, or a setting that blocks site data, can cause this."),
    ],
  );
}

// What this site stores goes with the browser's own rules, or stays until the person clears it when the browser said so.
async function drawBrowserNote() {
  const isPersisted = await navigator.storage?.persisted?.().catch(() => false);
  byId("browserCopyNote").textContent = isPersisted
    ? siteText("accounting.browser-keeps", "This browser keeps what this site stores until you clear its site data.")
    : siteText(
        "accounting.browser-can-delete",
        "A browser can delete what a site keeps in it. Safari does after 7 days of use with no visit to this site. Every browser does when you clear its site data.",
      );
}

async function readBrowser() {
  const [submitStore, diyaGl] = await Promise.allSettled([submitStoreBooks(), diyaGlStoreBooks()]);
  for (const { status, reason } of [submitStore, diyaGl])
    if (status === "rejected") console.error("Accounting: DIYA-GL books not read:", reason);
  places.submitStore = submitStore.value ?? null;
  places.diyaGl = diyaGl.value ?? null;
  await addFingerprints([...(places.submitStore ?? []), ...(places.diyaGl ?? [])]);
  drawUnread();
}

async function showBooks() {
  byId("booksStatus").textContent = siteText("accounting.loading", "Finding your DIYA-GL books…");
  drawBrowserNote();
  const account = Promise.all([readAccount(), readPrices()]);
  // This browser's books show at once; the account's come when it answers.
  await readBrowser();
  drawBooks();
  await account;
  drawBooks();
  await compareCopies();
  drawBooks();
  byId("booksStatus").textContent = "";
  await finishPurchase();
}

let isReadingAgain = false;

async function readAgain() {
  if (isReadingAgain) return;
  isReadingAgain = true;
  const button = document.activeElement;
  await showBooks();
  isReadingAgain = false;
  // The button goes with its notice when the books were read.
  if (button?.matches("#accountUnreadRetry, #browserUnreadRetry") && button.closest("[hidden]"))
    (document.querySelector(".accounting-actions a, .accounting-actions button") ?? byId("noBooksNew")).focus();
}

const isAtWork = () => Boolean(document.querySelector("dialog[open]")) || saving.size > 0 || isReadingAgain;

function prepareReadAgain() {
  byId("accountUnreadRetry").addEventListener("click", readAgain);
  byId("browserUnreadRetry").addEventListener("click", readAgain);
  // With no network nothing here reaches the account. A save or a dialog that is open says so itself.
  window.addEventListener("offline", () => {
    if (isAtWork()) return;
    places.account = null;
    drawBooks();
    drawUnread();
  });
  window.addEventListener("online", () => {
    if (accountState() === "unread" && !isAtWork()) readAgain();
  });
}

function showPurchase({ heading, text, open, canRetry = false }) {
  byId("purchaseBox").hidden = false;
  setWords(byId("purchaseHeading"), heading);
  byId("purchaseText").textContent = text;
  byId("purchaseOpen").hidden = !open;
  if (open) {
    byId("purchaseOpen").href = accountingHref(open.product, { open: open.bookId });
    byId("purchaseOpen").textContent = siteText("accounting.open-name", "Open {name}", { name: bookName(open) });
  }
  byId("purchaseRetry").hidden = !canRetry;
}

function showPaymentPending(rows) {
  const names = listText(rows.map(bookName));
  const text =
    rows.length === 0
      ? siteText("accounting.paid-pending-none", "Your account keeps your DIYA-GL books when Resident Pro is active.")
      : rows.length === 1
        ? siteText(
            "accounting.paid-pending-one",
            "This page saves {names} to your account when Resident Pro is active. Until then it stays in this browser.",
            { names },
          )
        : siteText(
            "accounting.paid-pending",
            "This page saves {names} to your account when Resident Pro is active. Until then they stay in this browser.",
            { names },
          );
  showPurchase({ heading: siteText("accounting.paid-heading", "Your payment is going through"), text });
}

function showPurchaseSaved(rows) {
  if (rows.length === 0) {
    showPurchase({
      heading: siteText("accounting.active-heading", "Resident Pro is active"),
      text: siteText("accounting.active-text", "Your account keeps a DIYA-GL book until you delete it."),
    });
    return;
  }
  const isOne = rows.length === 1;
  showPurchase({
    heading: isOne
      ? siteText("accounting.saved-one", "{name} is in your account", { name: bookName(rows[0]) })
      : siteText("accounting.saved-count", "{count} DIYA-GL books are now in your account", { count: rows.length }),
    text: isOne
      ? siteText(
          "accounting.active-saved-one",
          "Resident Pro is active. From now on, a change you make to this DIYA-GL book is saved to your account.",
        )
      : siteText(
          "accounting.active-saved",
          "Resident Pro is active. From now on, a change you make to these DIYA-GL books is saved to your account.",
        ),
    open: isOne ? rows[0] : null,
  });
}

function showPurchaseNotSaved(failures) {
  const isUnreached = failures.every(({ row, problem }) => problem === notSavedText(bookName(row)));
  const isOne = failures.length === 1;
  const unreached = isOne
    ? siteText(
        "accounting.active-not-saved-one",
        "Resident Pro is active, but your account could not be reached. The DIYA-GL book is still in this browser.",
      )
    : siteText(
        "accounting.active-not-saved",
        "Resident Pro is active, but your account could not be reached. The DIYA-GL books are still in this browser.",
      );
  showPurchase({
    heading: isOne
      ? siteText("accounting.not-yet-one", "{name} is not in your account yet", { name: bookName(failures[0].row) })
      : siteText("accounting.not-yet", "{count} DIYA-GL books are not in your account yet", { count: failures.length }),
    text: isUnreached ? unreached : failures.map(({ problem }) => problem).join(" "),
    canRetry: true,
  });
}

// The books that the person asked to save before they went to buy Resident Pro. With no purchase the list is as it was.
async function finishPurchase() {
  const asked = booksToSave();
  if (!asked) return;
  const rows = taggedRows().filter(({ bookId }) => asked.bookIds.includes(bookId));
  if (needsResidentPro || !places.account) {
    if (asked.isPaid) {
      showPaymentPending(rows.filter(isSavable));
      watchForResidentPro(Date.now());
    }
    return;
  }
  isAwaitingPayment = false;
  const { failures } = await saveInTurn(rows.filter(isSavable));
  // A book that the account did not take for a reason of its own is not tried again by the next visit.
  if (failures.every(({ row, problem }) => problem !== notSavedText(bookName(row)))) forgetBooksToSave();
  if (failures.length > 0) showPurchaseNotSaved(failures);
  else showPurchaseSaved(rows);
}

async function hasResidentPro() {
  try {
    const response = await fetchWithIdToken("/api/v1/diya-gl?only=entitlement");
    return response.ok && !residentProOf((await response.json()).entitlement).needsResidentPro;
  } catch (error) {
    console.error("Accounting: could not look for Resident Pro:", error);
    return false;
  }
}

// Stripe tells the account of a payment within seconds as a rule, and tries again later when it is not taken.
function watchForResidentPro(since) {
  setTimeout(
    async () => {
      if (document.hidden || !(await hasResidentPro())) {
        watchForResidentPro(since);
        return;
      }
      isAwaitingPayment = false;
      await readAccount();
      await compareCopies();
      drawBooks();
      if (booksToSave()) await finishPurchase();
      else showPurchaseSaved([]);
    },
    Date.now() - since < LOOK_OFTEN_FOR_MS ? LOOK_OFTEN_MS : LOOK_SELDOM_MS,
  );
}

// The Bundles page sends a person who paid back here. The answer leaves the address, and the note keeps it.
function takePaymentFromAddress() {
  const url = new URL(window.location.href);
  if (url.searchParams.get("checkout") === "success") notePayment();
  url.searchParams.delete("checkout");
  window.history.replaceState(null, "", url);
  isAwaitingPayment = booksToSave()?.isPaid === true;
}

const notSavedText = (name) =>
  siteText("accounting.not-saved", "{name} was not saved to your account. It is still in this browser. Try again.", { name });

const notSavedLaterFormatText = (name) =>
  siteText(
    "accounting.not-saved-later-format",
    "{name} was not saved: this browser's copy was made with a newer version of DIYA-GL than this page reads. Reload the page and try again.",
    { name },
  );

// The account's newest version of a book is now this content of the browser.
async function takeSaved(bookId, { content, fingerprint }, metadata) {
  places.account = [...(places.account ?? []).filter((copy) => copy.bookId !== bookId), accountCopy(metadata)];
  if (fingerprint) compared.set(bookId, { etag: metadata.latestETag, fingerprint });
  await pagesStore?.noteInAccount?.(bookId, content, { version: metadata.latestVersion, savedAt: metadata.updatedAt });
}

/**
 * Saves one row's browser copy and notes it.
 * @returns {Promise<string>} "" when it is in the account, else what to say
 */
async function saveOne(row) {
  const { bookId, account, browser } = row;
  const name = bookName(row);
  try {
    const { result, metadata } = await saveToAccount(await loadBundle(), {
      bookId,
      copy: { product: row.product, ...browser.content },
      title: account?.name ?? browser.name,
      etag: account?.etag,
    });
    switch (result) {
      case "saved":
        await takeSaved(bookId, browser, metadata);
        return "";
      case "later-format":
        return notSavedLaterFormatText(name);
      case "changed-there":
        await readAccount();
        await compareCopies();
        return siteText(
          "accounting.not-saved-differ",
          "{name} was not saved, because your account's copy has changed too. Two copies differ.",
          {
            name,
          },
        );
      case "needs-resident-pro":
        needsResidentPro = true;
        return siteText("accounting.not-saved-resident-pro", "{name} was not saved: saving to your account needs Resident Pro.", { name });
      default:
        return siteText(
          "accounting.not-saved-limit",
          "{name} was not saved: your account holds {limit} DIYA-GL books, the most that it keeps. Delete one, then save again.",
          { name, limit: ACCOUNT_BOOK_LIMIT },
        );
    }
  } catch (error) {
    console.error("Accounting: the DIYA-GL book was not saved:", error);
    return notSavedText(name);
  }
}

function sayOutcome(message, problem) {
  byId("booksMessage").textContent = message;
  showProblem(byId("booksProblem"), problem);
}

/**
 * Saves the rows one after the other, so that each answer is the account's latest.
 * @returns {Promise<{savedCount: number, failures: Array<{row: object, problem: string}>}>}
 */
async function saveInTurn(rows) {
  rows.forEach(({ bookId }) => saving.add(bookId));
  drawBooks();
  const failures = [];
  for (const row of rows) {
    const problem = await saveOne(row);
    saving.delete(row.bookId);
    if (problem) failures.push({ row, problem });
    drawBooks();
  }
  return { savedCount: rows.length - failures.length, failures };
}

async function saveRow(row) {
  sayOutcome("", "");
  saving.add(row.bookId);
  drawBooks();
  const problem = await saveOne(row);
  saving.delete(row.bookId);
  drawBooks();
  if (!document.activeElement || document.activeElement === document.body || document.activeElement.closest("#booksTable"))
    rowOnPage(row.bookId)?.querySelector(".accounting-actions a, .accounting-actions button")?.focus();
  sayOutcome(problem ? "" : siteText("accounting.saved-one", "{name} is in your account", { name: bookName(row) }), problem);
}

const rowOf = (bookId) => taggedRows().find((row) => row.bookId === bookId);

// "Wednesday 23 December 2026 at 14:05". The Welsh sentence puts "ar" before the day, which softens "Dydd".
const savedDayAndTime = (value) =>
  HmrcDisplayFormat.dateText(new Date(value), { weekday: true, time: true }).replace(",", "").replace(/^Dydd/, "ddydd");

const savedText = (savedFrom, savedAt) =>
  siteText("accounting.copy-saved", "{saved} on {when}", {
    saved: savedFromText(savedFrom) || siteText("accounting.saved", "Saved"),
    when: savedDayAndTime(savedAt),
  });

// Why this page can put neither copy in the place of the other, or "" when it can.
function whyNoChoice(bundle, { browser }, theirs, { isTheirsLater }) {
  if (!theirs && !isTheirsLater)
    return siteText("accounting.copy-unread", "Your account's copy could not be read, so this page changes neither copy.");
  if (isAwaitingPayment) return siteText("accounting.copy-awaiting", "You can choose here when Resident Pro is active.");
  if (needsResidentPro && hasEnded)
    return `${siteText("accounting.copy-no-save", "Resident Pro is not active, so your account takes no save.")} ${siteText("accounting.ended-changes", "Changes you make now are saved in this browser only.")}`;
  if (needsResidentPro) return siteText("accounting.copy-needs-pro", "Saving a DIYA-GL book to your account comes with Resident Pro.");
  if (isTheirsLater || isLaterFormat(bundle, browser.content.book))
    return siteText(
      "accounting.copy-later-format",
      "One copy was made with a newer version of DIYA-GL than this page reads, so this page changes neither copy.",
    );
  return "";
}

let isChoiceOpening = false;

async function askWhichCopy({ bookId }) {
  if (isChoiceOpening) return;
  isChoiceOpening = true;
  sayOutcome("", "");
  try {
    const bundle = await loadBundle();
    let isTheirsLater = false;
    const theirs = await latestInAccount(bundle, bookId).catch((error) => {
      console.error("Accounting: the account's copy was not read to choose:", error);
      isTheirsLater = isLaterFormatError(error);
      return null;
    });
    if (theirs) {
      places.account = [...places.account.filter((copy) => copy.bookId !== bookId), accountCopy(theirs.metadata)];
      compared.set(bookId, {
        etag: theirs.metadata.latestETag,
        fingerprint: await fingerprintOfAccountCopy(bundle, rowOf(bookId), theirs),
      });
    }
    const row = rowOf(bookId);
    // Another tab or the assistant can have settled it since the list was read.
    if (row?.tag === "differ") showChoice(bundle, row, theirs, { isTheirsLater });
    else {
      drawBooks();
      focusRow(bookId);
    }
  } finally {
    isChoiceOpening = false;
  }
}

function showChoice(bundle, row, theirs, { isTheirsLater }) {
  const { account, browser, note } = row;
  const reason = whyNoChoice(bundle, row, theirs, { isTheirsLater });
  const newer = newerCopyOf({ account, browser, note: note?.account });
  const differ = note?.account?.fingerprint
    ? siteText("accounting.copy-both-changed", "This browser's copy and your account's copy both changed since they last matched.")
    : siteText("accounting.copy-not-same", "This browser's copy and your account's copy are not the same.");
  const next = reason
    ? siteText("accounting.copy-open-either", "Open the DIYA-GL book to see either copy. The copy that you do not open stays where it is.")
    : siteText(
        "accounting.copy-choose",
        "Choose the one to go on with. Your account keeps the other as an earlier version, so you can go back to it.",
      );
  const offersPro = needsResidentPro && !isAwaitingPayment;
  const about = [
    differ,
    reason,
    offersPro && prices ? siteText("accounting.box-price", "Resident Pro is {price}.", { price: priceText() }) : "",
    next,
  ];
  const dialog = openChooseCopyDialog({
    name: bookName(row),
    about: about.filter(Boolean),
    copies: [
      {
        id: "browserCopy",
        where: siteText("accounting.tag-in-browser", "In this browser"),
        saved: savedText(null, browser.savedAt),
        lines: linesText(browser.content.lines.length),
        isNewer: newer === "browser",
        onUse: reason ? null : () => useBrowserCopy(dialog, bundle, row, theirs),
      },
      {
        id: "accountCopy",
        where: siteText("accounting.tag-account", "In your account"),
        saved: savedText(account.savedFrom, account.savedAt),
        lines: theirs ? linesText(theirs.content.lines.length) : "",
        isNewer: newer === "account",
        onUse: reason ? null : () => useAccountCopy(dialog, bundle, row, theirs),
      },
    ],
    onClosed: () => focusRow(row.bookId),
    openHref: reason ? accountingHref(row.product, { open: row.bookId }) : null,
    buy: offersPro
      ? { text: hasEnded ? renewText() : siteText("accounting.offer-get", "Get Resident Pro"), onBuy: () => goToBuy([]) }
      : null,
  });
}

const focusRow = (bookId) => rowOnPage(bookId)?.querySelector(".accounting-actions a, .accounting-actions button")?.focus();

function endChoice(dialog, bookId, message, problem) {
  dialog.close();
  drawBooks();
  focusRow(bookId);
  sayOutcome(message, problem);
}

async function readAccountAgain() {
  await readAccount();
  await compareCopies();
}

// Whether this browser still holds the copy that the dialog showed: an open DIYA-GL page saves as the person works.
async function isBrowserCopyAsShown({ bookId, browser }) {
  await readBrowser();
  return rowOf(bookId)?.browser?.fingerprint === browser.fingerprint;
}

/**
 * Puts the browser's copy in the account as its newest version, over the version that the dialog showed.
 * @returns {Promise<object|null>} the account's metadata, or null when nothing was saved and the dialog ended
 */
async function keepBrowserCopy(dialog, bundle, row, theirs) {
  const { bookId, browser, account } = row;
  const name = bookName(row);
  dialog.setBusy(siteText("accounting.copy-saving", "Saving this browser's copy to your account…"));
  try {
    if (!(await isBrowserCopyAsShown(row))) {
      const changedHere = siteText(
        "accounting.copy-changed-here",
        "Nothing was saved, because this browser's copy of {name} changed after you were asked. Choose again.",
        { name },
      );
      endChoice(dialog, bookId, "", changedHere);
      return null;
    }
    const { result, metadata } = await saveToAccount(bundle, {
      bookId,
      copy: { product: row.product, ...browser.content },
      title: account.name,
      etag: theirs.metadata.latestETag,
    });
    if (result === "saved") {
      await takeSaved(bookId, browser, metadata);
      return metadata;
    }
    if (result === "needs-resident-pro") needsResidentPro = true;
    await readAccountAgain();
    const problems = {
      "changed-there": () =>
        siteText(
          "accounting.copy-changed-there",
          "Nothing was saved, because your account's copy of {name} changed after you were asked. The list shows what your account has now.",
          { name },
        ),
      "later-format": () => notSavedLaterFormatText(name),
    };
    const problem =
      problems[result] ??
      (() => siteText("accounting.not-saved-resident-pro", "{name} was not saved: saving to your account needs Resident Pro.", { name }));
    endChoice(dialog, bookId, "", problem());
  } catch (error) {
    console.error("Accounting: the browser's copy was not saved:", error);
    await readAccountAgain();
    const unconfirmed = siteText(
      "accounting.copy-unconfirmed",
      "Your account did not confirm the save of {name}. This browser still has its copy. The list shows what your account has now.",
      { name },
    );
    endChoice(dialog, bookId, "", unconfirmed);
  }
  return null;
}

async function useBrowserCopy(dialog, bundle, row, theirs) {
  if (!(await keepBrowserCopy(dialog, bundle, row, theirs))) return;
  const done = siteText(
    "accounting.copy-browser-kept",
    "{name}: your account now has this browser's copy. The other copy is an earlier version in your account.",
    { name: bookName(row) },
  );
  endChoice(dialog, row.bookId, done, "");
}

// The browser's copy goes to the account first, so that nothing is written over before the account has it.
async function useAccountCopy(dialog, bundle, row, theirs) {
  const saved = await keepBrowserCopy(dialog, bundle, row, theirs);
  if (saved) await bringBack(dialog, row, theirs, saved);
}

/** Makes the account's own copy its newest again, over the version that holds the browser's, and gives it to the browser. */
async function bringBack(dialog, row, theirs, newest) {
  const { bookId } = row;
  dialog.setBusy(siteText("accounting.copy-restoring", "Making your account's copy the newest again…"));
  const restored = await restoreInAccount({ bookId, version: theirs, etag: newest.latestETag }).catch((error) => {
    console.error("Accounting: the account's copy was not made the newest again:", error);
    return { result: "unknown" };
  });
  if (restored.result !== "saved") {
    await readAccountAgain();
    const now = rowOf(bookId)?.account;
    const isStored = now?.version > newest.latestVersion && now.etag === theirs.metadata.latestETag;
    if (!isStored) {
      endUnfinished(dialog, row, () => bringBack(dialog, row, theirs, newest), now && now.version !== newest.latestVersion);
      return;
    }
  } else places.account = [...places.account.filter((copy) => copy.bookId !== bookId), accountCopy(restored.metadata)];
  await takeAccountCopy(dialog, row, theirs);
}

function endUnfinished(dialog, row, onAgain, isChangedThere) {
  const name = bookName(row);
  drawBooks();
  if (isChangedThere) {
    const later = siteText(
      "accounting.copy-later-change",
      "Your account has both copies of {name} as earlier versions, and a later change. Nothing in this browser was changed.",
      { name },
    );
    endChoice(dialog, row.bookId, "", later);
    return;
  }
  dialog.askAgain(
    siteText(
      "accounting.copy-unfinished",
      "Your account has both copies of {name}, and this browser's is the newest. The copy that you chose is an earlier version. Try again to make it the newest.",
      { name },
    ),
    onAgain,
  );
}

async function takeAccountCopy(dialog, row, theirs) {
  const { bookId } = row;
  const name = bookName(row);
  const { version, savedAt } = rowOf(bookId).account;
  dialog.setBusy(siteText("accounting.copy-taking", "Giving this browser your account's copy…"));
  const isAsShown = await isBrowserCopyAsShown(row);
  const kept = isAsShown ? await pagesStore.loadBook(bookId) : null;
  const source = kept?.source ?? { kind: "account", label: name, product: row.product };
  const isTaken = isAsShown && (await pagesStore.saveBook({ bookId, ...theirs.content, source, savedAt }));
  if (isTaken) await pagesStore.noteInAccount(bookId, theirs.content, { version, savedAt });
  await readBrowser();
  await compareCopies();
  if (isTaken) {
    const done = siteText(
      "accounting.copy-account-kept",
      "{name}: this browser now has your account's copy. The other copy is an earlier version in your account.",
      { name },
    );
    endChoice(dialog, bookId, done, "");
    return;
  }
  const notTaken = siteText(
    "accounting.copy-not-taken",
    "Your account has the copy of {name} that you chose as its newest, and the other as an earlier version. This browser did not take it.",
    { name },
  );
  endChoice(dialog, bookId, "", notTaken);
}

const chosenToSave = () => [...byId("saveAllBooks").querySelectorAll("input:checked")].map(({ value }) => value);

function drawSaveAllButton() {
  byId("saveAllConfirm").textContent = siteText("accounting.save-count", "Save {count} to my account", { count: chosenToSave().length });
}

function saveChoice(row, index) {
  const choice = document.createElement("div");
  choice.className = "accounting-choice";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.id = `saveBook${index}`;
  input.value = row.bookId;
  input.checked = true;
  input.setAttribute("aria-describedby", `saveBook${index}Details`);
  const words = document.createElement("div");
  const label = document.createElement("label");
  label.htmlFor = input.id;
  label.textContent = bookName(row);
  const details = document.createElement("div");
  details.id = `saveBook${index}Details`;
  const about = [productName(row.product), periodText(row.periodStart, row.periodEnd)].filter(Boolean).join(", ");
  const inAccount = row.account
    ? siteText("accounting.save-earlier-version", "Your account has the copy of {date}, which stays as an earlier version.", {
        date: dateText(row.account.savedAt),
      })
    : siteText("accounting.save-not-yet", "Not in your account yet.");
  details.append(...[about, inAccount].filter(Boolean).map(detailLine));
  words.append(label, details);
  choice.append(input, words);
  return choice;
}

function askToSaveAll() {
  const rows = taggedRows();
  const unsaved = rows.filter(isSavable);
  if (needsResidentPro) {
    if (hasEnded) goToBuy(unsaved.map(({ bookId }) => bookId));
    else offerResidentPro(unsaved);
    return;
  }
  if (unsaved.length === 1) {
    saveRow(unsaved[0]);
    return;
  }
  setWords(
    byId("saveAllHeading"),
    siteText("accounting.save-all-heading", "Save {count} DIYA-GL books to your account", {
      count: unsaved.length,
    }),
  );
  byId("saveAllBooks").replaceChildren(...unsaved.map(saveChoice));
  const leftOut = rows
    .filter((row) => row.tag === "differ" || isSavedOnOwnPage(row))
    .map((row) =>
      detailLine(
        row.tag === "differ"
          ? siteText("accounting.save-left-out", "{name} is left out, because its two copies differ. Choose between them on its row.", {
              name: bookName(row),
            })
          : siteText(
              "accounting.save-left-out-own-page",
              "{name} is left out, because this list cannot save it. Choose Open on its row, then Save to my account on the page that opens.",
              { name: bookName(row) },
            ),
      ),
    );
  byId("saveAllLeftOut").replaceChildren(...leftOut);
  const held = places.account.length;
  byId("saveAllLimit").hidden = held + unsaved.filter(({ account }) => !account).length < ACCOUNT_BOOK_LIMIT - 1;
  byId("saveAllLimit").textContent = siteText(
    "accounting.save-limit",
    "Your account holds {held} of the {limit} DIYA-GL books that it keeps.",
    {
      held,
      limit: ACCOUNT_BOOK_LIMIT,
    },
  );
  showProblem(byId("saveAllProblem"), "");
  drawSaveAllButton();
  byId("saveAllDialog").showModal();
  byId("saveAllHeading").focus();
}

async function saveChosen() {
  const chosen = new Set(chosenToSave());
  if (chosen.size === 0) {
    showProblem(byId("saveAllProblem"), siteText("accounting.save-choose", "Choose a DIYA-GL book to save"));
    return;
  }
  const rows = taggedRows().filter(({ bookId }) => chosen.has(bookId));
  byId("saveAllDialog").close();
  sayOutcome("", "");
  const { savedCount, failures } = await saveInTurn(rows);
  if (!document.activeElement || document.activeElement === document.body)
    rowOnPage(rows[0].bookId)?.querySelector(".accounting-actions a, .accounting-actions button")?.focus();
  const message =
    savedCount === 1
      ? siteText("accounting.saved-count-one", "1 DIYA-GL book is now in your account")
      : siteText("accounting.saved-count", "{count} DIYA-GL books are now in your account", { count: savedCount });
  sayOutcome(savedCount > 0 ? message : "", failures.map(({ problem }) => problem).join(" "));
}

function prepareSave() {
  byId("saveBoxButton").addEventListener("click", askToSaveAll);
  byId("purchaseRetry").addEventListener("click", async () => {
    byId("purchaseRetry").disabled = true;
    await finishPurchase();
    byId("purchaseRetry").disabled = false;
  });
  byId("saveAllBooks").addEventListener("change", drawSaveAllButton);
  byId("saveAllConfirm").addEventListener("click", saveChosen);
  byId("saveAllCancel").addEventListener("click", () => byId("saveAllDialog").close());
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
  if (response.status === 409 && body.code === "early-delete") return { warning: body.message };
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
      const copy = browserCopy({ product, label: file.name, content: document });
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
        siteText("accounting.file-not-read", "{file} was not read: {reason}", { file: file.name, reason: notReadReason(error) }),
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

// Signed out, the page tells how many books this browser holds, and names none: another person can be reading.
async function countBooksForVisitor() {
  const stores = await Promise.allSettled([listBooks(), diyaGlStore().then((store) => store.listBooks())]);
  const count = new Set(stores.flatMap(({ value }) => value ?? []).map(({ bookId }) => bookId)).size;
  if (count === 0) return;
  window.signedOutPanel.say(
    count === 1
      ? siteText(
          "accounting.signed-out-one",
          "This browser holds 1 DIYA-GL book. Sign in to open it, download it or save it to your account.",
        )
      : siteText(
          "accounting.signed-out-count",
          "This browser holds {count} DIYA-GL books. Sign in to open them, download them or save them to your account.",
          { count },
        ),
  );
}

if (typeof document !== "undefined" && byId("booksTable")) {
  if (signedIn()) {
    takePaymentFromAddress();
    prepareNewBook();
    prepareFile();
    prepareDelete();
    prepareSave();
    prepareReadAgain();
    showBooks();
  } else countBooksForVisitor();
}
