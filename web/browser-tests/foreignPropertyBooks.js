// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/browser-tests/foreignPropertyBooks.js
// A landlord's DIYA-GL book of properties abroad that holds the figures a test names, and the answers
// of the API routes that the foreign property pages call.

import fs from "fs";
import path from "path";
import { expect } from "@playwright/test";
import { ACCOUNT_CODES } from "@diy-accounting-uk/diya-gl/dist/app/lib/account-codes.js";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { writeBookJson } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { loadBook } from "./ukPropertyBooks.js";

export const NICE_ID = "8e8b8450-dc1c-4360-8109-7067337b42cb";
export const MALAGA_ID = "5b1c7a40-20c5-4a1e-9d6e-3f0f5f0e7c11";
export const HMRC_PROPERTIES = [
  { propertyId: NICE_ID, propertyName: "Rue Verdi, Nice", countryCode: "FRA" },
  { propertyId: MALAGA_ID, propertyName: "Malaga villa", countryCode: "ESP" },
];

const PROPERTIES = [
  { propertyRef: "NICE", name: "Rue Verdi, Nice", location: "foreign", countryCode: "FRA" },
  { propertyRef: "LYON", name: "Lyon apartment", location: "foreign", countryCode: "FRA" },
  { propertyRef: "MALAGA", name: "Malaga villa", location: "foreign", countryCode: "ESP" },
];

const chartTableOf = (accountMainID) => ACCOUNT_CODES.bst.find(({ longCode }) => longCode === accountMainID).chartTable;

/** One posting: an amount on an account for a property, on a day of the period. more overrides any field of the line. */
export const posting = (accountMainID, amount, propertyRef, more = {}) => ({ accountMainID, amount, propertyRef, ...more });

/** One year-end journal: an amount on the debit (D) or the credit (C) side of an account for a property. */
export const journal = (accountMainID, amount, debitCreditCode, propertyRef, more = {}) =>
  posting(accountMainID, amount, propertyRef, { sourceJournalID: "journal", documentType: "journal", debitCreditCode, ...more });

/**
 * @param {object} options
 * @param {string} [options.taxYear]
 * @param {object[]} options.lines - from posting and journal
 * @param {Object<string, string>} [options.hmrcIds] - HMRC's property ID by the book's name of the property
 * @returns {Buffer} the book as one JSON file
 */
export function foreignBook({ taxYear = "2025-26", lines, hmrcIds = {}, businessName = "Marlow Lettings" }) {
  const startYear = Number(taxYear.slice(0, 4));
  const book = buildNewBook({ product: "bst", businessName, yearEnd: `${startYear + 1}-04-05`, property: ["foreign"] });
  book["diya-gl:properties"] = PROPERTIES.map((property) => ({
    ...property,
    ...(hmrcIds[property.propertyRef] ? { hmrcPropertyId: hmrcIds[property.propertyRef] } : {}),
  }));
  const written = lines.map(({ propertyRef, ...line }, index) => ({
    entryNumber: `E-${index + 1}`,
    sourceJournalID: chartTableOf(line.accountMainID),
    postingDate: line.sourceJournalID === "journal" ? `${startYear + 1}-04-05` : `${startYear}-05-01`,
    documentType: "invoice",
    documentReference: `R-${index + 1}`,
    detailComment: "Fixture",
    ...(line.sourceJournalID === "journal" ? {} : { taxCode: "OS", taxRate: 0 }),
    ...(propertyRef ? { "diya-gl:propertyRef": propertyRef } : {}),
    ...line,
  }));
  return Buffer.from(writeBookJson(book, written), "utf8");
}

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

/**
 * Opens a foreign property page of the real site, signed in.
 * @param {object} options
 * @param {Object<string, object|function>} [options.answers] - what each API path answers: a body, or a function of
 *   { method, query, body } that gives { status, body }
 * @param {string|null} [options.scopes] - the scopes of the HMRC grant held, or null for no grant
 * @param {string} [options.fragment] - the address's fragment
 * @returns {Promise<Array<{method: string, path: string, query: object, body: object}>>} the calls to those paths, as they arrive
 */
export async function openForeignPage(page, fileName, { answers = {}, scopes = SCOPES, welsh = false, fragment = "" } = {}) {
  const calls = [];
  await page.addInitScript((held) => {
    localStorage.setItem("consent.analytics", "declined");
    localStorage.setItem("cognitoIdToken", "mock-id-token");
    localStorage.setItem("userInfo", JSON.stringify({ sub: "user1", email: "landlord@test.diyaccounting.co.uk" }));
    if (sessionStorage.getItem("opened")) return;
    sessionStorage.setItem("opened", "true");
    if (!held) return;
    sessionStorage.setItem("hmrcGrantId", "11111111-2222-4333-8444-555555555555");
    sessionStorage.setItem("hmrcTokenScope", held);
  }, scopes);
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname !== "localhost") return route.fulfill({ status: 200, contentType: "text/html", body: "<title>Elsewhere</title>" });
    const json = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    const answer = answers[url.pathname];
    if (answer) {
      const call = {
        method: request.method(),
        path: url.pathname,
        query: Object.fromEntries(url.searchParams),
        body: request.postDataJSON(),
      };
      calls.push(call);
      if (typeof answer !== "function") return json(answer);
      const { status, body } = answer(call);
      return json(body, status);
    }
    if (url.pathname === "/api/v1/bundle") return json({ bundles: [{ bundleId: "resident-pro", allocated: true }], tokensRemaining: 10 });
    if (url.pathname.startsWith("/api/")) return json({});
    const filePath = path.join(PUBLIC_ROOT, decodeURIComponent(url.pathname));
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return route.fulfill({ status: 404, body: "Not found" });
    const contentType = CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream";
    return route.fulfill({ status: 200, contentType, body: fs.readFileSync(filePath) });
  });
  await page.goto(`http://localhost:3000/${welsh ? "cy/" : ""}hmrc/itsa/${fileName}${fragment}`, { waitUntil: "load" });
  return calls;
}

/** The endpoint's answer when HMRC holds no annual submission for the year. */
export const NOTHING_HELD = {
  status: 404,
  body: {
    message: "Not found for the specified query",
    hmrcResponseCode: 404,
    responseBody: { code: "MATCHING_RESOURCE_NOT_FOUND", message: "Matching resource not found" },
  },
};

export const writesOf = (calls) => calls.filter(({ method }) => method !== "GET");

/** Loads the book and waits for the page to say where its figures came from. */
export async function fillFromForeignBook(page, options, name = "marlow.json") {
  await loadBook(page, foreignBook(options), name);
  await expect(page.locator("#recordsSourceLine")).toContainText(name, { timeout: 20_000 });
}

/** Presses the form's button, confirms on the check page and files. */
export async function fileFromCheckPage(page, buttonId) {
  await page.locator(`#${buttonId}`).click();
  await expect(page.locator("#itsaCheckHeading")).toBeFocused();
  await page.locator("#itsaCheckConfirmation").check();
  await page.locator("#itsaCheckFileBtn").click();
}
