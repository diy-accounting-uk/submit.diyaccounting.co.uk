// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/ukPropertyBooks.js
// A landlord's DIYA-GL book that holds the figures a test names, the step that loads it in the books
// card, and an Income Tax page of the real site, signed in, with stand-ins for the API routes.

import fs from "fs";
import path from "path";
import { expect } from "@playwright/test";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { PROPERTY_CHARTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/property-accounts.js";
import { writeBookJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";

const PUBLIC_ROOT = path.join(process.cwd(), "web/public");
const SCOPES = "write:self-assessment read:self-assessment read:self-assessment-assist write:self-assessment-assist";
const CONTENT_TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".toml": "text/x-toml",
  ".json": "application/json",
  ".svg": "image/svg+xml",
};
const LANDLORD = path.join(process.cwd(), "mcp/test/fixtures/landlord-uk-property");

/**
 * @param {object} options
 * @param {Object<string, number>} [options.figures] - HMRC's dotted field to the amount posted on day
 * @param {Array<{field: string, amount: number, side: "D"|"C", day?: string, reference?: string}>} [options.journals]
 * @param {string} options.day - the posting date, YYYY-MM-DD
 * @param {{figures: Object<string, number>, day: string}} [options.later] - more figures, posted on another day
 * @param {string} [options.jointlyLet] - the name of a property that every line is for, its expenses counted at the year end
 * @param {string} [options.tradeAccount] - a sales account of the trade to mark for the rent as well
 * @returns {Buffer} the book as one JSON file
 */
export function landlordBook({ figures = {}, journals = [], day, later, jointlyLet, tradeAccount }) {
  const { book } = loadDiyaGlData(LANDLORD);
  // The format asks for an account in each chart, so each keeps one that feeds no property field.
  const accounts = {
    sales: { "sales-product-a": { accountMainDescription: "Other sales" }, ...PROPERTY_CHARTS.uk.sales },
    purchases: { "stock-and-materials": { accountMainDescription: "Other purchases" }, ...PROPERTY_CHARTS.uk.purchases },
  };
  const idOf = (field) => {
    const chart = field.startsWith("income.") || field.startsWith("adjustments.") ? "sales" : "purchases";
    const [id] = Object.entries(accounts[chart]).find(([, account]) => account["diya-gl:ukPropertyField"] === field);
    return { chart, id };
  };
  const postings = [{ figures, day }, ...(later ? [later] : [])].flatMap((group) =>
    Object.entries(group.figures).map(([field, amount]) => ({ field, amount, postingDate: group.day })),
  );
  const posted = postings.map(({ field, amount, postingDate }, index) => {
    const { chart, id } = idOf(field);
    return {
      entryNumber: `T-${index + 1}`,
      sourceJournalID: chart,
      postingDate,
      accountMainID: id,
      amount,
      documentType: "invoice",
      documentReference: `R-${index + 1}`,
      detailComment: "Fixture",
      taxCode: "OS",
      taxRate: 0,
      ...(jointlyLet && { "diya-gl:propertyRef": "JOINT" }),
    };
  });
  const adjusted = journals.map((journal, index) => ({
    entryNumber: `J-${index + 1}`,
    sourceJournalID: "journal",
    postingDate: journal.day ?? day,
    accountMainID: idOf(journal.field).id,
    amount: journal.amount,
    debitCreditCode: journal.side,
    documentType: "journal",
    documentReference: journal.reference ?? `JNL-${index + 1}`,
    detailComment: "Fixture journal",
  }));
  if (tradeAccount) accounts.sales[tradeAccount]["diya-gl:ukPropertyField"] = "income.periodAmount";
  const properties = jointlyLet && [
    { propertyRef: "JOINT", name: jointlyLet, location: "uk", jointlyLet: true, expensesAtYearEnd: true, share: 0.5 },
  ];
  return Buffer.from(
    writeBookJson({ ...book, accounts, ...(properties && { "diya-gl:properties": properties }) }, [...posted, ...adjusted]),
    "utf8",
  );
}

export async function loadBook(page, buffer, name = "landlord.json") {
  await page.locator("#booksImportFile").setInputFiles({ name, mimeType: "application/json", buffer });
}

/** Loads a book that holds the figures and waits for the form to show where they came from. */
export async function fillFromLandlordBook(page, options) {
  await loadBook(page, landlordBook(options));
  await expect(page.locator("#recordsSourceLine")).toContainText("landlord.json", { timeout: 20_000 });
}

/** Confirms and files from the check page that the form's button opened. */
export async function fileFromCheckPage(page) {
  await page.locator("#itsaCheckConfirmation").check();
  await page.locator("#itsaCheckFileBtn").click();
}

/**
 * Opens a page of web/public/hmrc/itsa/ signed in with an HMRC grant.
 * @param {Object<string, object|(() => {status: number, body: object})>} options.answers - the body each API
 *   path answers, or a function that gives its status and body
 * @param {boolean} [options.grant] - whether the tab holds an HMRC grant
 * @returns {Promise<Array<{method: string, path: string, body: object}>>} the writes to those paths, as they arrive
 */
export async function openSignedInPage(page, fileName, { answers, grant = true }) {
  const sent = [];
  await page.addInitScript(
    ({ scopes, grant }) => {
      localStorage.setItem("consent.analytics", "declined");
      localStorage.setItem("cognitoIdToken", "mock-id-token");
      localStorage.setItem("userInfo", JSON.stringify({ sub: "user1", email: "landlord@test.diyaccounting.co.uk" }));
      if (grant) {
        sessionStorage.setItem("hmrcGrantId", "11111111-2222-4333-8444-555555555555");
        sessionStorage.setItem("hmrcTokenScope", scopes);
      }
      sessionStorage.setItem("hmrcAccount", "synthetic");
    },
    { scopes: SCOPES, grant },
  );
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (answers[url.pathname]) {
      if (request.method() !== "GET") sent.push({ method: request.method(), path: url.pathname, body: request.postDataJSON() });
      const answer = answers[url.pathname];
      if (typeof answer !== "function") return json(answer);
      const { status, body } = answer();
      return json(body, status);
    }
    if (url.pathname === "/api/v1/bundle") return json({ bundles: [{ bundleId: "resident-pro", allocated: true }], tokensRemaining: 10 });
    if (url.pathname.startsWith("/api/")) return json({});
    const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(url.pathname));
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return route.fulfill({ status: 404, body: "Not found" });
    return route.fulfill({
      status: 200,
      contentType: CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
      body: fs.readFileSync(filePath),
    });
  });
  await page.goto(`http://localhost:3000/hmrc/itsa/${fileName}`, { waitUntil: "load" });
  return sent;
}
