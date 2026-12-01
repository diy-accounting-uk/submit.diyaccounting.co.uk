// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/routes/itsa-income-checks.js
// The checks the simulated Income Tax income APIs share (dividends, savings, employments and
// pensions income): the NINO, the tax year HMRC takes, the money figures, and HMRC's answer shape.

import { randomUUID } from "crypto";

const MAX_AMOUNT = 99999999999.99;
// HMRC takes the current tax year and the four before it.
const ALLOWED_PAST_YEARS = 4;

export const error = (code, message) => ({ code, message });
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

export function taxYearError(taxYear) {
  if (!/^\d{4}-\d{2}$/.test(String(taxYear))) return error("FORMAT_TAX_YEAR", "The provided tax year is invalid");
  const start = parseInt(taxYear.slice(0, 4), 10);
  if (parseInt(taxYear.slice(5), 10) !== (start + 1) % 100) {
    return error("RULE_TAX_YEAR_RANGE_INVALID", "Tax year range invalid. A tax year range of one year is required");
  }
  const current = currentTaxYearStart();
  if (start < current - ALLOWED_PAST_YEARS || start > current) {
    return error("RULE_TAX_YEAR_NOT_SUPPORTED", "The tax year specified does not lie within the supported range");
  }
  return null;
}

export function isAmount(value, { negative = false } = {}) {
  const lowest = negative ? -MAX_AMOUNT : 0;
  return typeof value === "number" && value >= lowest && value <= MAX_AMOUNT && Math.round(value * 100) === value * 100;
}

/** The first problem with the request's NINO and tax year, or null. */
export function pathError({ nino, taxYear }) {
  return ninoError(nino) ?? (taxYear === undefined ? null : taxYearError(taxYear));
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
