// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The spreadsheet downloads list: each package a person downloads with the download-spreadsheets
// activity. A package from the spreadsheets site keeps its zip's address; a generated package keeps
// only the company number and the year end, so the list offers to generate it again.

import { createHash } from "node:crypto";

// The most downloads one list holds.
export const SPREADSHEET_DOWNLOADS_CAP = 50;

// The host that serves the spreadsheets site's package zips to an environment's download page: the
// prod site to prod, the ci site to every other environment, as the page itself chooses.
const PROD_SPREADSHEETS_HOST = "spreadsheets.diyaccounting.co.uk";
const CI_SPREADSHEETS_HOST = "ci-spreadsheets.diyaccounting.co.uk";

/**
 * The spreadsheets host whose zips an environment's downloads list holds.
 * @param {string|undefined} environmentName - ENVIRONMENT_NAME
 * @returns {string}
 */
export function spreadsheetsHostFor(environmentName) {
  return environmentName === "prod" ? PROD_SPREADSHEETS_HOST : CI_SPREADSHEETS_HOST;
}

const COMPANY_NUMBER = /^[A-Z0-9]{8}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const NAME_MAX = 200;

function isCalendarDay(value) {
  if (!DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/**
 * The id of a download: the same package, or the same company and year end, has the same id, so
 * the list holds it once. 16 hex characters, safe in a URL path.
 * @param {{kind: string, url?: string, companyNumber?: string, yearEnd?: string}} download
 * @returns {string}
 */
export function downloadIdOf(download) {
  const key = download.kind === "package" ? `package ${download.url}` : `generated ${download.companyNumber} ${download.yearEnd}`;
  return createHash("sha256").update(key).digest("hex").slice(0, 16);
}

function packageOf(body, environmentName, errors) {
  let url;
  try {
    url = new URL(body.url);
  } catch {
    errors.push("url must be the address of a package zip on the spreadsheets site");
    return null;
  }
  if (
    url.protocol !== "https:" ||
    url.hostname !== spreadsheetsHostFor(environmentName) ||
    url.port ||
    url.username ||
    url.password ||
    !url.pathname.endsWith(".zip") ||
    url.search ||
    url.hash
  ) {
    errors.push("url must be the address of a package zip on the spreadsheets site");
    return null;
  }
  if (typeof body.name !== "string" || body.name.trim() === "" || body.name.length > NAME_MAX) {
    errors.push(`name must be the package's name, at most ${NAME_MAX} characters`);
    return null;
  }
  return { kind: "package", url: url.href, name: body.name.trim() };
}

function generatedOf(body, errors) {
  if (typeof body.companyNumber !== "string" || !COMPANY_NUMBER.test(body.companyNumber)) {
    errors.push("companyNumber must be an 8-character company number");
    return null;
  }
  if (typeof body.yearEnd !== "string" || !isCalendarDay(body.yearEnd)) {
    errors.push("yearEnd must be a day as YYYY-MM-DD");
    return null;
  }
  return { kind: "generated", companyNumber: body.companyNumber, yearEnd: body.yearEnd };
}

/**
 * Check a download from a request body: { kind: "package", url, name } or
 * { kind: "generated", companyNumber, yearEnd }.
 * @param {object|null} body - The parsed request body
 * @param {Date} now - The time the download is recorded
 * @param {string|undefined} environmentName - ENVIRONMENT_NAME, which names the spreadsheets host a
 *   package's zip is on
 * @returns {{download: object|null, errors: string[]}} The download to store, with its id and the
 *   day it was recorded, and the reasons the body is not valid
 */
export function validateSpreadsheetDownload(body, now, environmentName) {
  const errors = [];
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { download: null, errors: ["Request body must be a JSON object"] };
  }
  let fields = null;
  if (body.kind === "package") fields = packageOf(body, environmentName, errors);
  else if (body.kind === "generated") fields = generatedOf(body, errors);
  else errors.push('kind must be "package" or "generated"');
  if (!fields) return { download: null, errors };
  return { download: { id: downloadIdOf(fields), ...fields, downloadedAt: now.toISOString() }, errors };
}

/**
 * A download id from a request path: 16 hex characters, or null.
 * @param {string|undefined} value
 * @returns {string|null}
 */
export function downloadIdFromPath(value) {
  return typeof value === "string" && /^[0-9a-f]{16}$/.test(value) ? value : null;
}
