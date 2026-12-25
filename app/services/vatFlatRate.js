// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/vatFlatRate.js
// Records that use the VAT Flat Rate Scheme. The diya-gl engine does not read a workbook's flat-rate cell and derives a
// return at the standard, reduced and zero rates from any book, so the VAT form and the assistant's tools refuse these
// records before they ask it. The pages have this module through the books bundle; its words are in i18n/cy.toml.

import { detectBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { workbookSetFromWorkbook, workbookSetFromZipBytes } from "@diy-accounting-uk/diya-gl/dist/app/lib/workbook-set.js";
import { buildSheetMap, loadSharedStrings, readCellValue } from "@diy-accounting-uk/diya-gl/dist/app/lib/xlsx-parts.js";

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const VAT_WORKBOOKS = { SelfEmployed: "Vat.xlsx", Company: "Vatreturns.xlsx" };

/** Whether a DIYA-GL book declares the scheme. */
export function declaresFlatRateScheme(book) {
  const { flatRateScheme, flatRatePercentage } = book?.tax?.vat ?? {};
  return flatRateScheme === true || (flatRateScheme === undefined && flatRatePercentage > 0);
}

/** The book with the scheme declared, so that each later reader of it, a saved copy too, knows the scheme. */
export function withFlatRateScheme(book) {
  return { ...book, tax: { ...book.tax, vat: { ...book.tax?.vat, flatRateScheme: true } } };
}

/** The records that flatRateRefusal words, for a book: its product's VAT workbook, with no tab known. */
export function flatRateRecordsOfBook(book) {
  return { workbook: VAT_WORKBOOKS[book.entityInformation?.["diya-gl:product"]] ?? VAT_WORKBOOKS.SelfEmployed, tabs: [] };
}

/**
 * What a person reads when their records use the scheme: nothing is filled, and where the workbook holds the nine boxes.
 * @param {{workbook: string, tabs: Array<{sheet: string, periodEnd: string|null}>, rateChanges?: boolean}} records - as flatRateWorkbookOf
 *   and flatRateRecordsOfBook answer them
 * @param {string} [periodEnd] - the return's period end, which picks the tab
 */
export function flatRateRefusal({ workbook, tabs, rateChanges }, periodEnd) {
  const cannot = siteText(
    "vat.flat-rate-cannot",
    "These records use the VAT Flat Rate Scheme, and Submit cannot work out that return from them yet. Nothing filled.",
  );
  const sheet = tabs.find((tab) => periodEnd && tab.periodEnd === periodEnd)?.sheet;
  const instead = sheet
    ? siteText(
        "vat.flat-rate-tab",
        "Your VAT workbook {workbook} has the nine boxes. On the VAT form, open “Your own spreadsheet?” and load {workbook}. Choose the sheet {sheet}, and G9 as the cell that holds box 1.",
        { workbook, sheet },
      )
    : siteText(
        "vat.flat-rate-any-tab",
        "The VAT workbook that you keep, {workbook}, has the nine boxes. On the VAT form, open “Your own spreadsheet?” and load {workbook}. Choose the sheet of your quarter, from VATQtr1 to VATQtr5, and G9 as the cell that holds box 1.",
        { workbook },
      );
  // The workbook's own boxes 6 and 7 follow the scheme of the quarter's last month.
  const check = siteText(
    "vat.flat-rate-changed",
    "The month tabs of your sales workbook do not all hold the same flat rate, so check boxes 6 and 7 against the sales and purchases of the quarter before you send the return.",
  );
  return [cannot, instead, ...(rateChanges ? [check] : [])].join(" ");
}

/** Why a book on the scheme gives no spreadsheet package: the library writes one at the standard rate. */
export function flatRatePackageRefusal() {
  return siteText(
    "vat.flat-rate-package",
    "These records use the VAT Flat Rate Scheme, and Submit cannot write their spreadsheet package yet. Use the workbook that you keep. The records still save as a DIYA-GL zip or as JSON.",
  );
}

/**
 * The line beside boxes that came from a DIYA-GL book or a link. A book that states the scheme's percentage gives the
 * scheme's boxes. Any other cannot say for certain that the business is not on the scheme.
 * @param {string} [scheme] - as deriveVatReturn answers it: "flat-rate" or "standard"
 */
export function vatRatesNote(scheme) {
  if (scheme === "flat-rate") {
    return siteText(
      "vat.flat-rate-followed",
      "These boxes follow the VAT Flat Rate Scheme, at the percentage in your DIYA-GL book. Check that it is the percentage for this period before you send them.",
    );
  }
  return siteText(
    "vat.flat-rate-note",
    "These boxes are worked out at the standard, reduced and zero rates of VAT. If your business is on the VAT Flat Rate Scheme, do not send them: your VAT workbook has the nine boxes. On the VAT form, open “Your own spreadsheet?” and load Vat.xlsx, or Vatreturns.xlsx for a company. Choose the sheet of your quarter, from VATQtr1 to VATQtr5, and G9 as the cell that holds box 1.",
  );
}

/** The line beside every return's boxes for a business that accounts for VAT by payment. */
export function vatPaymentDatesNote() {
  return siteText(
    "vat.payment-dates-note",
    "These boxes count each sale and purchase on the date that your records give it. On the VAT Cash Accounting Scheme, that must be the day it was paid. If your records hold invoice dates, do not send these boxes.",
  );
}

const MONTH_TABS = new Set(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
const SCHEME_WORDS = /flat rate scheme applied/i;

// The sheets of one workbook, and a reader of the cells of each.
async function openWorkbook(zip) {
  const paths = await buildSheetMap(zip);
  const sharedStrings = await loadSharedStrings(zip);
  const cellsOf = async (sheet) => {
    const xml = await zip.file(paths.get(sheet)).async("string");
    return (ref) => readCellValue(xml, ref, sharedStrings);
  };
  return { sheets: [...paths.keys()], cellsOf };
}

async function workbooksOf(kind, bytes) {
  const set = await (kind === "workbook" ? workbookSetFromWorkbook("workbook.xlsx", bytes) : workbookSetFromZipBytes(bytes));
  return Promise.all(set.names().map(async (name) => openWorkbook(await set.zip(name))));
}

const holding =
  (...sheets) =>
  (workbook) =>
    sheets.every((sheet) => workbook.sheets.includes(sheet));

// A flat-rate cell that a person filled in: a percentage as a number or as text, and any other text too. Empty and 0 are not.
function isFilledIn(value) {
  const text = String(value ?? "").trim();
  return text !== "" && Number.parseFloat(text) !== 0;
}

// Each month's sales tab, because a business can join the scheme during the year. It holds the VAT rate in row 2 and the flat rate in row 4: column G for a Company, H for Self Employed.
async function salesTabs(workbook) {
  const cells = await Promise.all(workbook.sheets.filter((sheet) => MONTH_TABS.has(sheet)).map(workbook.cellsOf));
  return cells.map((cell) => {
    const isCompany = typeof cell("G2") === "number";
    const rate = cell(isCompany ? "G4" : "H4");
    const usesScheme = isFilledIn(rate);
    return { isCompany, usesScheme, rate: usesScheme ? Number.parseFloat(rate) || rate : 0 };
  });
}

const isoDayOfSerial = (serial) => new Date(Date.UTC(1899, 11, 30 + serial)).toISOString().slice(0, 10);

const VAT_TAB = /^VATQtr\d$/;

/**
 * What a quarter tab of the DIY Accounting VAT workbook says of itself, or null for any other sheet. It holds its period
 * end in G5 and the scheme's words, when it applies, in B19. Only a Company's has box 8, whose label in F34 is "box8" in
 * one edition and the number 8 in another.
 * @param {string[]} sheets - the workbook's sheets
 * @param {string} sheet
 * @param {(ref: string) => unknown} cell - the sheet's cells
 * @returns {{periodEnd: string|null, isCompany: boolean, usesScheme: boolean}|null}
 */
export function vatTabOf(sheets, sheet, cell) {
  if (!VAT_TAB.test(sheet) || !sheets.includes("Vatinterface")) return null;
  const end = cell("G5");
  return {
    periodEnd: typeof end === "number" ? isoDayOfSerial(end) : null,
    isCompany: ["box8", "8"].includes(String(cell("F34"))),
    usesScheme: SCHEME_WORDS.test(cell("B19") ?? ""),
  };
}

async function vatTabs(workbook) {
  const sheets = workbook.sheets.filter((sheet) => VAT_TAB.test(sheet));
  return Promise.all(sheets.map(async (sheet) => ({ sheet, ...vatTabOf(workbook.sheets, sheet, await workbook.cellsOf(sheet)) })));
}

/**
 * The VAT workbook of DIY Accounting spreadsheets that use the scheme. The sheets and the cells say what each workbook
 * is, never its name. The sales workbook decides; a file that has none is read by its VAT tabs.
 * @param {Uint8Array} bytes - the file as the person gave it
 * @returns {Promise<{workbook: string, tabs: Array<{sheet: string, periodEnd: string|null}>, rateChanges: boolean}|null>} rateChanges when
 *   the months do not all hold one rate, as for a business that joined or left the scheme in the year; null for any other records
 */
export async function flatRateWorkbookOf(bytes) {
  const kind = await detectBookSource(bytes);
  if (!["workbook", "package-zip", "package-set"].includes(kind)) return null;
  const workbooks = await workbooksOf(kind, bytes);
  const sales = (await Promise.all(workbooks.filter(holding("OpeningDebtors", "ClosingDebtors")).map(salesTabs))).flat();
  const vat = (await Promise.all(workbooks.filter(holding("VATQtr1", "Vatinterface")).map(vatTabs))).flat();
  const deciding = sales.length > 0 ? sales : vat;
  if (!deciding.some((tab) => tab.usesScheme)) return null;
  return {
    workbook: deciding.some((tab) => tab.isCompany) ? "Vatreturns.xlsx" : "Vat.xlsx",
    tabs: vat.map(({ sheet, periodEnd }) => ({ sheet, periodEnd })),
    rateChanges: new Set(sales.map((tab) => tab.rate)).size > 1,
  };
}
