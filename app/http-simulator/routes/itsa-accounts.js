// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/routes/itsa-accounts.js
// HMRC Self Assessment Accounts (MTD) 4.0 read endpoints
// Handles: GET /accounts/self-assessment/{nino}/balance-and-transactions
//          GET /accounts/self-assessment/{nino}/payments-and-allocations
//          GET /accounts/self-assessment/{nino}/charges/transactionId/{transactionId}
//          GET /accounts/self-assessment/{nino}/charges/chargeReference/{chargeReference}
//          GET /accounts/self-assessment/{nino}/charges/{transactionId}
//          GET /accounts/self-assessment/{nino}/{taxYear}/collection/tax-code
//          GET /accounts/self-assessment/{nino}/{taxYear}/collection/tax-code/coding-out/status
//          GET /accounts/self-assessment/{nino}/penalties

import { randomUUID } from "crypto";
import {
  CODING_OUT_SOURCES,
  getBalanceAndTransactionsForScenario,
  getChargeHistoryForScenario,
  getCodingOutAmountsForScenario,
  getCodingOutStatusForScenario,
  getPaymentsAndAllocationsForScenario,
  getPenaltiesForScenario,
} from "../scenarios/itsa-accounts.js";

const MAX_DATE_RANGE_DAYS = 732;
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;
const MINIMUM_TAX_YEAR_START = 2019;

/**
 * Validate National Insurance number format. Matches app/lib/hmrcValidation.js#isValidNino
 * without importing across the app/simulator boundary - the simulator is deliberately
 * standalone from the app it's simulating for.
 */
function isValidNino(nino) {
  const normalized = String(nino).replace(/\s+/g, "").toUpperCase();
  return /^(?!BG|GB|NK|KN|TN|NT|ZZ)[ABCEGHJ-PRSTW-Z][ABCEGHJ-NPRSTW-Z]\d{6}[A-D]$/.test(normalized);
}

function badRequest(code, message) {
  return { status: 400, body: { code, message } };
}

function validateNino(nino) {
  return isValidNino(nino) ? null : badRequest("FORMAT_NINO", "The format of the supplied nino value is invalid.");
}

function validateTaxYear(taxYear) {
  if (!/^2[0-9]{3}-[0-9]{2}$/.test(taxYear)) {
    return badRequest("FORMAT_TAX_YEAR", "The format of the supplied taxYear value is invalid.");
  }
  const startYear = Number(taxYear.slice(0, 4));
  if (Number(taxYear.slice(5)) !== (startYear + 1) % 100) {
    return badRequest("RULE_TAX_YEAR_RANGE_INVALID", "A taxYear range of one year is required.");
  }
  if (startYear < MINIMUM_TAX_YEAR_START) {
    return badRequest(
      "RULE_TAX_YEAR_NOT_SUPPORTED",
      "The specified tax year is not supported. Either the tax year specified is before the minimum tax year value, or it is after the maximum tax year value.",
    );
  }
  return null;
}

/** Milliseconds since the epoch for a real YYYY-MM-DD calendar date, or null. */
function parseDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value) return null;
  return time;
}

/** Validate the fromDate and toDate query pair; both absent is valid. */
function validateDateRange(query) {
  const { fromDate, toDate } = query;
  if (fromDate !== undefined && parseDate(String(fromDate)) === null) {
    return badRequest("FORMAT_FROM_DATE", "The format of the fromDate is not valid.");
  }
  if (toDate !== undefined && parseDate(String(toDate)) === null) {
    return badRequest("FORMAT_TO_DATE", "The format of toDate is not valid.");
  }
  if (fromDate === undefined && toDate !== undefined) {
    return badRequest("MISSING_FROM_DATE", "The From date parameter is missing");
  }
  if (fromDate !== undefined && toDate === undefined) {
    return badRequest("MISSING_TO_DATE", "The To date parameter is missing.");
  }
  if (fromDate === undefined) return null;
  const days = (parseDate(String(toDate)) - parseDate(String(fromDate))) / MILLISECONDS_PER_DAY;
  if (days < 0) {
    return badRequest("RANGE_TO_DATE_BEFORE_FROM_DATE", "The To date must be after the From date.");
  }
  if (days > MAX_DATE_RANGE_DAYS) {
    return badRequest("RULE_INVALID_DATE_RANGE", "The provided date range is not valid.");
  }
  return null;
}

const BALANCE_FLAGS = [
  ["onlyOpenItems", "FORMAT_ONLY_OPEN_ITEMS", "The format of onlyOpenItem is not valid."],
  ["includeLocks", "FORMAT_INCLUDE_LOCKS", "The format of includeLocks is not valid."],
  ["calculateAccruedInterest", "FORMAT_CALCULATE_ACCRUED_INTEREST", "The format for calculatingAccruedInterest is not valid."],
  ["customerPaymentInformation", "FORMAT_CUSTOMER_PAYMENT_INFORMATION", "The format of customerPaymentInformation is not valid."],
  ["removePOA", "FORMAT_REMOVE_PAYMENT_ON_ACCOUNT", "The format of removePOA is not valid."],
  ["includeEstimatedCharges", "FORMAT_INCLUDE_ESTIMATED_CHARGES", "The format of includeEstimatedCharges is not valid"],
];

function validateBalanceQuery(query) {
  if (query.docNumber !== undefined && !/^[a-zA-Z0-9]{12}$/.test(String(query.docNumber))) {
    return badRequest("FORMAT_DOC_NUMBER", "The format of docNumber is not valid.");
  }
  for (const [name, code, message] of BALANCE_FLAGS) {
    if (query[name] !== undefined && !["true", "false"].includes(String(query[name]))) {
      return badRequest(code, message);
    }
  }
  const dateError = validateDateRange(query);
  if (dateError) return dateError;
  const onlyOpenItems = query.onlyOpenItems === "true";
  if (!onlyOpenItems && query.fromDate === undefined && query.docNumber === undefined) {
    return badRequest("RULE_INCONSISTENT_QUERY_PARAMS", "Provide date range or docNumber when onlyOpenItems is false.");
  }
  return null;
}

function validatePaymentsQuery(query) {
  const { paymentLot, paymentLotItem, fromDate, toDate } = query;
  if (paymentLot !== undefined && !/^[0-9A-Za-z]{1,12}$/.test(String(paymentLot))) {
    return badRequest("FORMAT_PAYMENT_LOT", "The format of the supplied paymentLot value is not valid.");
  }
  if (paymentLotItem !== undefined && !/^[0-9]{1,6}$/.test(String(paymentLotItem))) {
    return badRequest("FORMAT_PAYMENT_LOT_ITEM", "The format of the supplied paymentLotItem value is not valid.");
  }
  if (paymentLotItem !== undefined && paymentLot === undefined) {
    return badRequest("MISSING_PAYMENT_LOT", "The paymentLotItem value has been provided, but paymentLot value is missing.");
  }
  if (paymentLot !== undefined && paymentLotItem === undefined) {
    return badRequest("MISSING_PAYMENT_LOT_ITEM", "The paymentLot value has been provided, but the paymentLotItem value is missing.");
  }
  const dateError = validateDateRange({ fromDate, toDate });
  if (dateError) return dateError;
  if (paymentLot !== undefined && fromDate !== undefined) {
    return badRequest("RULE_INCONSISTENT_QUERY_PARAMS", "Provide either paymentLot & paymentLotItem or fromDate & toDate.");
  }
  return null;
}

function validateCodingOutSource(query) {
  if (query.source !== undefined && !CODING_OUT_SOURCES.includes(String(query.source))) {
    return badRequest("FORMAT_SOURCE", "The format of the supplied source is not valid.");
  }
  return null;
}

/** Send the first validation error, if any, and report whether the request was refused. */
function refuseInvalid(res, ...errors) {
  const error = errors.find(Boolean);
  if (!error) return false;
  res.status(error.status).json(error.body);
  return true;
}

function respond(res, result) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("x-correlationid", randomUUID());
  res.status(result.status).json(result.body);
}

export function apiEndpoint(app) {
  const base = "/accounts/self-assessment/:nino";

  // GET /accounts/self-assessment/{nino}/balance-and-transactions
  app.get(`${base}/balance-and-transactions`, (req, res) => {
    const { nino } = req.params;
    console.log(`[http-simulator:itsa-accounts] GET /accounts/self-assessment/${nino}/balance-and-transactions`);
    if (refuseInvalid(res, validateNino(nino), validateBalanceQuery(req.query))) return;
    respond(res, getBalanceAndTransactionsForScenario(req.headers["gov-test-scenario"]));
  });

  // GET /accounts/self-assessment/{nino}/payments-and-allocations
  app.get(`${base}/payments-and-allocations`, (req, res) => {
    const { nino } = req.params;
    console.log(`[http-simulator:itsa-accounts] GET /accounts/self-assessment/${nino}/payments-and-allocations`);
    if (refuseInvalid(res, validateNino(nino), validatePaymentsQuery(req.query))) return;
    respond(res, getPaymentsAndAllocationsForScenario(req.headers["gov-test-scenario"]));
  });

  // The two keyed charge reads are registered before the older /charges/{transactionId} so a
  // path that names its key is never read as a transaction id.
  const transactionIdFormat = () =>
    badRequest("FORMAT_TRANSACTION_ID", "The format of the supplied transaction identifier field is not valid0");

  // GET /accounts/self-assessment/{nino}/charges/transactionId/{transactionId}
  app.get(`${base}/charges/transactionId/:transactionId`, (req, res) => {
    const { nino, transactionId } = req.params;
    console.log(`[http-simulator:itsa-accounts] GET /accounts/self-assessment/${nino}/charges/transactionId/${transactionId}`);
    const idError = /^[0-9A-Za-z]{1,12}$/.test(transactionId) ? null : transactionIdFormat();
    if (refuseInvalid(res, validateNino(nino), idError)) return;
    respond(res, getChargeHistoryForScenario(req.headers["gov-test-scenario"]));
  });

  // GET /accounts/self-assessment/{nino}/charges/chargeReference/{chargeReference}
  app.get(`${base}/charges/chargeReference/:chargeReference`, (req, res) => {
    const { nino, chargeReference } = req.params;
    console.log(`[http-simulator:itsa-accounts] GET /accounts/self-assessment/${nino}/charges/chargeReference/${chargeReference}`);
    const referenceError = /^[A-Za-z]{2}[0-9]{12}$/.test(chargeReference)
      ? null
      : badRequest("FORMAT_CHARGE_REFERENCE", "The provided charge reference is invalid");
    if (refuseInvalid(res, validateNino(nino), referenceError)) return;
    respond(res, getChargeHistoryForScenario(req.headers["gov-test-scenario"]));
  });

  // GET /accounts/self-assessment/{nino}/charges/{transactionId}
  app.get(`${base}/charges/:transactionId`, (req, res) => {
    const { nino, transactionId } = req.params;
    console.log(`[http-simulator:itsa-accounts] GET /accounts/self-assessment/${nino}/charges/${transactionId}`);
    const idError = /^[0-9A-Za-z]{1,12}$/.test(transactionId) ? null : transactionIdFormat();
    if (refuseInvalid(res, validateNino(nino), idError)) return;
    respond(res, getChargeHistoryForScenario(req.headers["gov-test-scenario"]));
  });

  // GET /accounts/self-assessment/{nino}/{taxYear}/collection/tax-code
  app.get(`${base}/:taxYear/collection/tax-code`, (req, res) => {
    const { nino, taxYear } = req.params;
    console.log(`[http-simulator:itsa-accounts] GET /accounts/self-assessment/${nino}/${taxYear}/collection/tax-code`);
    if (refuseInvalid(res, validateNino(nino), validateTaxYear(taxYear), validateCodingOutSource(req.query))) return;
    respond(res, getCodingOutAmountsForScenario(req.headers["gov-test-scenario"], req.query.source));
  });

  // GET /accounts/self-assessment/{nino}/{taxYear}/collection/tax-code/coding-out/status
  app.get(`${base}/:taxYear/collection/tax-code/coding-out/status`, (req, res) => {
    const { nino, taxYear } = req.params;
    console.log(`[http-simulator:itsa-accounts] GET /accounts/self-assessment/${nino}/${taxYear}/collection/tax-code/coding-out/status`);
    if (refuseInvalid(res, validateNino(nino), validateTaxYear(taxYear))) return;
    respond(res, getCodingOutStatusForScenario(req.headers["gov-test-scenario"]));
  });

  // GET /accounts/self-assessment/{nino}/penalties
  app.get(`${base}/penalties`, (req, res) => {
    const { nino } = req.params;
    console.log(`[http-simulator:itsa-accounts] GET /accounts/self-assessment/${nino}/penalties`);
    if (refuseInvalid(res, validateNino(nino))) return;
    respond(res, getPenaltiesForScenario(req.headers["gov-test-scenario"]));
  });
}
