// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// behaviour-tests/helpers/vat-fixture-book.js
//
// A DIYA-GL book made for the VAT figures a test wants, and the link the MCP hand-off builder
// answers for it. The form under test then fills the nine boxes the way a customer's link does.

import { parseDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { nodeResourceLoader } from "@diy-accounting-uk/diya-gl/dist/app/lib/app-resources.js";
import { createSession } from "../../mcp/lib/book-tools.js";
import { prepareVatReturn } from "../../mcp/lib/handoff-tools.js";

export const FIXTURE_BOOK_FILE_NAME = "vat-fixture-book.toml";

export const VAT_FIXTURE_FIGURE_NAMES = [
  "vatDueSales",
  "vatDueAcquisitions",
  "vatReclaimedCurrPeriod",
  "totalValueSalesExVAT",
  "totalValuePurchasesExVAT",
  "totalValueGoodsSuppliedExVAT",
  "totalAcquisitionsExVAT",
];

// The tax-data years the engine carries. HMRC's test obligations are older quarters, and the VAT
// boxes come only from each line's own rate, so an earlier or later year reads the nearest file
// with its years moved.
const EARLIEST_TAX_DATA_YEAR = 2020;
const LATEST_TAX_DATA_YEAR = 2027;

/**
 * The seven figures as numbers, from the strings or numbers a test passes.
 * @param {Record<string, string|number>} boxes
 * @returns {Record<string, number>}
 */
export function vatFixtureFigures(boxes) {
  const figures = {};
  for (const name of VAT_FIXTURE_FIGURE_NAMES) {
    const value = Number(boxes?.[name] ?? 0);
    if (!Number.isFinite(value)) throw new Error(`The VAT figure ${name} is not a number: ${boxes[name]}`);
    figures[name] = value;
  }
  return figures;
}

/**
 * Throws when no DIYA-GL book can give these figures: a book derives boxes 2, 8 and 9 as 0, boxes
 * 6 and 7 in whole pounds, and the VAT in boxes 1 and 4 from a sale or a purchase of its own.
 * @param {Record<string, number>} figures
 */
export function assertDerivableFromBook(figures) {
  const problems = [];
  for (const name of ["vatDueAcquisitions", "totalValueGoodsSuppliedExVAT", "totalAcquisitionsExVAT"]) {
    if (figures[name] !== 0) problems.push(`${name} is ${figures[name]}; a book derives it as 0`);
  }
  for (const name of ["totalValueSalesExVAT", "totalValuePurchasesExVAT"]) {
    if (!Number.isInteger(figures[name])) problems.push(`${name} is ${figures[name]}; a book derives it in whole pounds`);
  }
  if (figures.vatDueSales !== 0 && figures.totalValueSalesExVAT === 0) {
    problems.push("vatDueSales has no sales in totalValueSalesExVAT to come from");
  }
  if (figures.vatReclaimedCurrPeriod !== 0 && figures.totalValuePurchasesExVAT === 0) {
    problems.push("vatReclaimedCurrPeriod has no purchases in totalValuePurchasesExVAT to come from");
  }
  if (problems.length > 0) throw new Error(`No DIYA-GL book gives these VAT figures: ${problems.join("; ")}`);
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

// The twelve months that end with the quarter, so the quarter is the last of the book's year.
function bookYearFor(periodEnd) {
  const end = new Date(`${periodEnd}T00:00:00Z`);
  if (Number.isNaN(end.getTime())) throw new Error(`The period end is not a date: ${periodEnd}`);
  const start = new Date(Date.UTC(end.getUTCFullYear() - 1, end.getUTCMonth() + 1, 1));
  return { start: isoDate(start), end: periodEnd };
}

function money(value) {
  return Math.round(value * 100) / 100;
}

/**
 * The book.toml and lines.jsonl text of a VAT-registered sole trader with one sale and one purchase
 * in the period, each carrying the VAT the figures name.
 * @param {{periodStart: string, periodEnd: string, figures: Record<string, number>}} request
 * @returns {{toml: string, jsonl: string}}
 */
export function fixtureBookText({ periodStart, periodEnd, figures }) {
  assertDerivableFromBook(figures);
  const year = bookYearFor(periodEnd);
  const toml = [
    "[documentInfo]",
    'entriesType = "journal"',
    'language = "en"',
    `creationDate = ${periodEnd}`,
    `periodCoveredStart = ${year.start}`,
    `periodCoveredEnd = ${year.end}`,
    'defaultCurrency = "GBP"',
    '"diya-gl:formatVersion" = "diya-gl/5"',
    "",
    "[entityInformation]",
    'organizationIdentifier = "Fixture Trading"',
    'organizationDescription = "Fixture Trading"',
    '"diya-gl:product" = "SelfEmployed"',
    '"diya-gl:vatRegistered" = true',
    '"diya-gl:basisOfAccounting" = "accrual"',
    "",
    "[accounts.sales.sales-product-a]",
    'accountMainDescription = "Sales"',
    '"diya-gl:column" = "O"',
    "",
    "[accounts.purchases.stock-and-materials]",
    'accountMainDescription = "Purchases"',
    '"diya-gl:column" = "O"',
    "",
  ].join("\n");
  const lines = [];
  if (figures.totalValueSalesExVAT !== 0) {
    lines.push({
      entryNumber: "S1",
      sourceJournalID: "sales",
      postingDate: periodStart,
      accountMainID: "sales-product-a",
      amount: money(figures.totalValueSalesExVAT + figures.vatDueSales),
      documentType: "invoice",
      documentReference: "INV-1",
      detailComment: "Customer",
      taxCode: "S",
      taxRate: figures.vatDueSales / figures.totalValueSalesExVAT,
    });
  }
  if (figures.totalValuePurchasesExVAT !== 0) {
    lines.push({
      entryNumber: "P1",
      sourceJournalID: "purchases",
      postingDate: periodStart,
      accountMainID: "stock-and-materials",
      amount: money(figures.totalValuePurchasesExVAT + figures.vatReclaimedCurrPeriod),
      documentType: "invoice",
      documentReference: "PUR-1",
      detailComment: "Supplier",
      taxCode: "S",
      taxRate: figures.vatReclaimedCurrPeriod / figures.totalValuePurchasesExVAT,
    });
  }
  return { toml, jsonl: lines.map((line) => JSON.stringify(line)).join("\n") };
}

/**
 * The engine's resource loader, with the tax data of a year it does not carry read from the nearest
 * year it does, the years in that file moved to the year asked for.
 * @returns {{readText: (path: string) => Promise<string>, readBinary: (path: string) => Promise<Uint8Array>}}
 */
export function anyTaxYearResources() {
  const base = nodeResourceLoader();
  return {
    ...base,
    readText: async (path) => {
      const match = path.match(/^data\/(se|payroll)-(\d{4})-\d{4}\.toml$/);
      if (!match) return base.readText(path);
      const year = Number(match[2]);
      const carried = Math.min(Math.max(year, EARLIEST_TAX_DATA_YEAR), LATEST_TAX_DATA_YEAR);
      if (carried === year) return base.readText(path);
      const text = await base.readText(`data/${match[1]}-${carried}-${carried + 1}.toml`);
      const yearsInFile = new RegExp(`\\b(${carried}|${carried + 1}|${carried + 2})\\b`, "g");
      return text.replace(yearsInFile, (found) => String(Number(found) - carried + year));
    },
  };
}

/**
 * The prepare_vat_return answer for a fixture book that gives the wanted figures for the period.
 * Throws when the derived figures differ from the wanted ones.
 * @param {{periodStart: string, periodEnd: string, boxes: Record<string, string|number>}} request
 * @returns {Promise<{link: string, period: {periodStart: string, periodEnd: string}, figures: Record<string, number>}>}
 */
export async function prepareFixtureVatHandoff({ periodStart, periodEnd, boxes }) {
  const figures = vatFixtureFigures(boxes);
  const { toml, jsonl } = fixtureBookText({ periodStart, periodEnd, figures });
  const { book, lines } = parseDiyaGlData(toml, jsonl);
  const session = createSession();
  session.book = book;
  session.lines = lines;
  session.product = "se";
  session.sourcePath = FIXTURE_BOOK_FILE_NAME;
  const prepared = await prepareVatReturn(session, { periodStart, periodEnd, resources: anyTaxYearResources() });
  const differences = VAT_FIXTURE_FIGURE_NAMES.filter((name) => prepared.figures[name] !== figures[name]).map(
    (name) => `${name} derived ${prepared.figures[name]}, wanted ${figures[name]}`,
  );
  if (differences.length > 0) throw new Error(`The fixture book does not give the wanted VAT figures: ${differences.join("; ")}`);
  if (prepared.period.periodStart !== periodStart || prepared.period.periodEnd !== periodEnd) {
    throw new Error(
      `The fixture book derived the period ${prepared.period.periodStart} to ${prepared.period.periodEnd}, wanted ${periodStart} to ${periodEnd}`,
    );
  }
  return prepared;
}

/**
 * The hand-off link on the origin of the page under test, so the link reaches the server the test
 * runs against whatever public address the environment names.
 * @param {string} link - the link prepare_vat_return answers
 * @param {string} pageUrl - the address of the page under test
 * @returns {string}
 */
export function linkOnOrigin(link, pageUrl) {
  const answered = new URL(link);
  return new URL(`${answered.pathname}${answered.search}${answered.hash}`, pageUrl).toString();
}

const BOX_WAIT_MS = 15000;

/**
 * Waits until each box on the page holds its figure, and throws naming each box that does not.
 * @param {object} page - Playwright page object
 * @param {Record<string, number>} figures - the wanted figure by field id
 */
export async function waitForVatBoxes(page, figures) {
  try {
    await page.waitForFunction(
      (wanted) => Object.entries(wanted).every(([id, figure]) => Number(document.getElementById(id)?.value.replaceAll(",", "")) === figure),
      figures,
      { timeout: BOX_WAIT_MS },
    );
  } catch {
    const shown = await page.evaluate(
      (ids) => Object.fromEntries(ids.map((id) => [id, document.getElementById(id)?.value])),
      Object.keys(figures),
    );
    const differences = Object.entries(figures)
      .filter(([id, figure]) => Number(shown[id]?.replaceAll(",", "")) !== figure)
      .map(([id, figure]) => `${id} shows "${shown[id]}", wanted ${figure}`);
    throw new Error(`The VAT form does not show the figures from the DIYA-GL book: ${differences.join("; ")}`);
  }
}

/**
 * Opens the VAT form through the hand-off link of a fixture book, as a person opens an assistant's
 * link, and waits for the nine boxes to fill. The page must be signed in.
 * @param {object} page - Playwright page object on any page of the site under test
 * @param {{periodStart: string, periodEnd: string, boxes: Record<string, string|number>}} request
 * @returns {Promise<{link: string, period: object, figures: Record<string, number>}>}
 */
export async function openVatFormFromFixtureBook(page, { periodStart, periodEnd, boxes }) {
  const prepared = await prepareFixtureVatHandoff({ periodStart, periodEnd, boxes });
  await page.goto(linkOnOrigin(prepared.link, page.url()), { waitUntil: "domcontentloaded" });
  // A link that differs from the open page only in its fragment does not load the page again
  if (new URL(page.url()).hash.startsWith("#books=")) await page.reload({ waitUntil: "domcontentloaded" });
  await waitForVatBoxes(page, prepared.figures);
  await answerConsentForCampaignVisit(page);
  return prepared;
}

// The link names the assistant as the campaign source, and a campaign visit with no cookie choice
// asks for one in a dialog that covers the form; the person answers it, here with Reject.
async function answerConsentForCampaignVisit(page) {
  const choiceStored = await page.evaluate(
    () => localStorage.getItem("consent.rum") !== null || localStorage.getItem("consent.analytics") !== null,
  );
  if (choiceStored) return;
  const decline = page.locator("#consent-dialog #consent-decline");
  await decline.waitFor({ state: "visible", timeout: BOX_WAIT_MS });
  await decline.click();
  await page.locator("#consent-dialog").waitFor({ state: "detached", timeout: BOX_WAIT_MS });
}

/**
 * Brings new figures from a fixture book into the open VAT form without loading it again: the
 * fragment goes through the page's own capture and fill, as it does after a sign-in.
 * @param {object} page - Playwright page object on the VAT form
 * @param {{periodStart: string, periodEnd: string, boxes: Record<string, string|number>}} request
 * @returns {Promise<{link: string, period: object, figures: Record<string, number>}>}
 */
export async function refillVatFormFromFixtureBook(page, { periodStart, periodEnd, boxes }) {
  const prepared = await prepareFixtureVatHandoff({ periodStart, periodEnd, boxes });
  await page.evaluate(async (hash) => {
    window.history.replaceState(null, "", window.location.pathname + window.location.search + hash);
    window.authUrlBuilder.captureBooksFragment();
    await window.booksImport.applyPendingHandoff();
  }, new URL(prepared.link).hash);
  await waitForVatBoxes(page, prepared.figures);
  return prepared;
}
