// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/routes/itsa-income-checks.js
// The checks the simulated Income Tax income APIs share (dividends, savings, employments and
// pensions income): the NINO, the tax year HMRC takes, the money figures, and HMRC's answer shape.

import { randomUUID } from "crypto";
import { readFileSync } from "fs";

const MAX_AMOUNT = 99999999999.99;

// The earliest tax year each API takes in HMRC's sandbox, from the taxYear parameter of its
// OpenAPI files; none states a latest year.
export const MINIMUM_TAX_YEAR_START = {
  dividends: 2017,
  savingsRead: 2019,
  savingsSave: 2017,
  employments: 2019,
  pensions: 2019,
};

// The ISO 3166-1 alpha-3 codes HMRC takes, from the site's own list, with GBR beside them.
const COUNTRY_CODES = new Set([
  "GBR",
  ...[...readFileSync(new URL("../../../web/public/lib/country-codes.js", import.meta.url), "utf8").matchAll(/\["([A-Z]{3})",/g)].map(
    ([, code]) => code,
  ),
]);

/** FORMAT_COUNTRY_CODE for a code that is not three capitals, RULE_COUNTRY_CODE for one that is not ISO's, else null. */
export function countryCodeError(code, path) {
  if (!/^[A-Z]{3}$/.test(code ?? "")) return error("FORMAT_COUNTRY_CODE", "The format of the country code is invalid", [path]);
  if (!COUNTRY_CODES.has(code))
    return error("RULE_COUNTRY_CODE", "The country code is not a valid ISO 3166-1 alpha-3 country code", [path]);
  return null;
}

export const error = (code, message, paths) => (paths ? { code, message, paths } : { code, message });

/** FORMAT_VALUE naming the field it is about. */
export const valueError = (path, { negative = false } = {}) =>
  error("FORMAT_VALUE", `The value must be between ${negative ? "-99999999999.99" : "0"} and 99999999999.99`, [path]);
export const NOT_FOUND = error("MATCHING_RESOURCE_NOT_FOUND", "Matching resource not found");
export const EMPTY_BODY = error("RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED", "An empty or non-matching body was submitted");

export function normalisedNino(nino) {
  return String(nino).replace(/\s+/g, "").toUpperCase();
}

export function ninoError(nino) {
  const valid = /^(?!BG|GB|NK|KN|TN|NT|ZZ)[ABCEGHJ-PRSTW-Z][ABCEGHJ-NPRSTW-Z]\d{6}[A-D]$/.test(normalisedNino(nino));
  return valid ? null : error("FORMAT_NINO", "The provided NINO is invalid");
}

function currentTaxYearStart(now = new Date()) {
  const year = now.getUTCFullYear();
  return now.getTime() >= Date.UTC(year, 3, 6) ? year : year - 1;
}

export function taxYearError(taxYear, minimumStart) {
  if (!/^\d{4}-\d{2}$/.test(String(taxYear))) return error("FORMAT_TAX_YEAR", "The provided tax year is invalid");
  const start = parseInt(taxYear.slice(0, 4), 10);
  if (parseInt(taxYear.slice(5), 10) !== (start + 1) % 100) {
    return error("RULE_TAX_YEAR_RANGE_INVALID", "Tax year range invalid. A tax year range of one year is required");
  }
  if (start < minimumStart) {
    return error("RULE_TAX_YEAR_NOT_SUPPORTED", "The tax year specified does not lie within the supported range");
  }
  return null;
}

/** True once the tax year's 5 April has passed. */
export function taxYearHasEnded(taxYear, now = new Date()) {
  return parseInt(taxYear.slice(0, 4), 10) < currentTaxYearStart(now);
}

/** HMRC's sandbox takes a write for a year that has not ended when the request asks it to. */
export const temporalValidationsSuspended = (req) => req.headers["suspend-temporal-validations"] === "true";

export function isAmount(value, { negative = false } = {}) {
  const lowest = negative ? -MAX_AMOUNT : 0;
  return typeof value === "number" && value >= lowest && value <= MAX_AMOUNT && Math.round(value * 100) === value * 100;
}

/** The first problem with the request's NINO and tax year, or null. */
export function pathError({ nino, taxYear }, minimumStart) {
  return ninoError(nino) ?? (taxYear === undefined ? null : taxYearError(taxYear, minimumStart));
}

/** Answers HMRC's way: one error alone, several as INVALID_REQUEST. */
export function sendErrors(res, errors) {
  if (errors.length === 1) return send(res, 400, errors[0]);
  return send(res, 400, { code: "INVALID_REQUEST", message: "Invalid request", errors });
}

export function send(res, status, body) {
  res.setHeader("x-correlationid", randomUUID());
  if (body === undefined) return res.status(status).send();
  return res.status(status).json(body);
}

export const isNotFoundScenario = (req) => req.headers["gov-test-scenario"] === "NOT_FOUND";

export const submittedOn = () => new Date().toISOString().replace(/\.\d{3}Z$/, ".000Z");
