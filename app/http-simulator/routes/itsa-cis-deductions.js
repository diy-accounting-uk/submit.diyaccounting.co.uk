// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/routes/itsa-cis-deductions.js
// HMRC CIS Deductions (MTD) 3.0: a subcontractor's deductions suffered
// Handles: GET  /individuals/deductions/cis/{nino}/current-position/{taxYear}/{source}
//          POST /individuals/deductions/cis/{nino}/amendments
//          PUT  /individuals/deductions/cis/{nino}/amendments/{submissionId}
//          DELETE /individuals/deductions/cis/{nino}/amendments/{submissionId}/{taxYear}
// Stateful as the sandbox is under its STATEFUL scenario. The DYNAMIC scenario on a read adds the
// deductions a contractor reported to HMRC, as source "contractor", beside the person's own.

import { randomUUID } from "crypto";
import { deleteCisDeductions, getCisDeductions, listCisDeductions, storeCisDeductions } from "../state/store.js";

const BASE = "/individuals/deductions/cis/:nino";
const SOURCES = ["all", "contractor", "customer"];
const MAX_AMOUNT = 99999999999.99;
// HMRC takes the current tax year and the four before it.
const ALLOWED_PAST_YEARS = 4;

const error = (code, message) => ({ code, message });

function normalisedNino(nino) {
  return String(nino).replace(/\s+/g, "").toUpperCase();
}

function isValidNino(nino) {
  return /^(?!BG|GB|NK|KN|TN|NT|ZZ)[ABCEGHJ-PRSTW-Z][ABCEGHJ-NPRSTW-Z]\d{6}[A-D]$/.test(normalisedNino(nino));
}

function currentTaxYearStart(now = new Date()) {
  const year = now.getUTCFullYear();
  const sixthOfApril = Date.UTC(year, 3, 6);
  return now.getTime() >= sixthOfApril ? year : year - 1;
}

function taxYearError(taxYear) {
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

function isIsoDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function taxYearOfDates(fromDate) {
  const start = parseInt(fromDate.slice(0, 4), 10);
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

function isAmount(value) {
  return typeof value === "number" && value >= 0 && value <= MAX_AMOUNT && Math.round(value * 100) === value * 100;
}

// The deduction months a body carries: each from the 6th of a month to the 5th of the next, inside
// the tax year, no month twice, and each amount HMRC's range.
function periodDataErrors(periodData, fromDate, toDate) {
  if (!Array.isArray(periodData) || periodData.length === 0) {
    return [error("RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED", "An empty or non-matching body was submitted")];
  }
  const errors = [];
  const months = new Set();
  for (const period of periodData) {
    const { deductionFromDate, deductionToDate } = period ?? {};
    if (!isIsoDate(deductionFromDate)) errors.push(error("FORMAT_DEDUCTIONS_FROM_DATE", "The provided deductions From date is invalid"));
    if (!isIsoDate(deductionToDate)) errors.push(error("FORMAT_DEDUCTIONS_TO_DATE", "The provided deductions To date is invalid"));
    if (isIsoDate(deductionFromDate) && isIsoDate(deductionToDate)) {
      const from = new Date(`${deductionFromDate}T00:00:00Z`);
      const to = new Date(`${deductionToDate}T00:00:00Z`);
      const monthAfter = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 5));
      if (from.getUTCDate() !== 6 || to.getTime() !== monthAfter.getTime()) {
        errors.push(
          error(
            "RULE_DEDUCTIONS_DATE_RANGE_INVALID",
            "The deductions period must align from the 6th of one month to the 5th of the following month",
          ),
        );
      } else if (fromDate && toDate && (deductionFromDate < fromDate || deductionToDate > toDate)) {
        errors.push(error("RULE_UNALIGNED_DEDUCTIONS_PERIOD", "The deductions period does not align with the tax year supplied"));
      }
      if (months.has(deductionFromDate)) {
        errors.push(error("RULE_DUPLICATE_PERIOD", "More than one deduction period has been supplied for the same month or period"));
      }
      months.add(deductionFromDate);
    }
    if (!isAmount(period?.deductionAmount)) {
      errors.push(
        error(
          "RULE_DEDUCTIONS_AMOUNT",
          "The deductions amount should be a positive number less than 99999999999.99 up to 2 decimal places",
        ),
      );
    }
    if (period?.costOfMaterials !== undefined && !isAmount(period.costOfMaterials)) {
      errors.push(
        error(
          "RULE_COST_OF_MATERIALS",
          "The cost of materials should be a positive number less than 99999999999.99 up to 2 decimal places",
        ),
      );
    }
    if (period?.grossAmountPaid !== undefined && !isAmount(period.grossAmountPaid)) {
      errors.push(
        error("RULE_GROSS_AMOUNT_PAID", "The gross amount should be a positive number less than 99999999999.99 up to 2 decimal places"),
      );
    }
  }
  return errors;
}

function createErrors(body) {
  if (!body || typeof body !== "object" || Object.keys(body).length === 0) {
    return [error("RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED", "An empty or non-matching body was submitted")];
  }
  const { fromDate, toDate, contractorName, employerRef, periodData } = body;
  const errors = [];
  if (!isIsoDate(fromDate)) errors.push(error("FORMAT_FROM_DATE", "The provided From date is invalid"));
  else if (!fromDate.endsWith("-04-06")) errors.push(error("RULE_FROM_DATE", "The from date is not the start of the tax year."));
  if (!isIsoDate(toDate)) errors.push(error("FORMAT_TO_DATE", "The provided To date is invalid"));
  else if (!toDate.endsWith("-04-05")) errors.push(error("RULE_TO_DATE", "The to date is not the end of the tax year."));
  if (isIsoDate(fromDate) && isIsoDate(toDate) && parseInt(toDate.slice(0, 4), 10) !== parseInt(fromDate.slice(0, 4), 10) + 1) {
    errors.push(error("RULE_DATE_RANGE_INVALID", "The date range is invalid"));
  }
  if (typeof contractorName !== "string" || !/^.{1,105}$/.test(contractorName) || contractorName.trim() === "") {
    errors.push(error("FORMAT_CONTRACTOR_NAME", "The provided contractor name is invalid"));
  }
  if (typeof employerRef !== "string" || !/^[0-9]{3}\/[^ ].{0,9}$/.test(employerRef)) {
    errors.push(error("FORMAT_EMPLOYER_REFERENCE", "The format of the Employer Reference number is invalid"));
  }
  return [...errors, ...periodDataErrors(periodData, isIsoDate(fromDate) ? fromDate : null, isIsoDate(toDate) ? toDate : null)];
}

function totals(periods) {
  const sum = (key) => Math.round(periods.reduce((total, period) => total + (period[key] ?? 0), 0) * 100) / 100;
  return {
    totalDeductionAmount: sum("deductionAmount"),
    totalCostOfMaterials: sum("costOfMaterials"),
    totalGrossAmountPaid: sum("grossAmountPaid"),
  };
}

// What a contractor reported to HMRC for the year, as the DYNAMIC scenario shows it.
function contractorDeductions(taxYear) {
  const start = parseInt(taxYear.slice(0, 4), 10);
  return {
    fromDate: `${start}-04-06`,
    toDate: `${start + 1}-04-05`,
    contractorName: "Ashworth Building Services",
    employerRef: "475/BS20391",
    periodData: [
      {
        deductionFromDate: `${start}-04-06`,
        deductionToDate: `${start}-05-05`,
        deductionAmount: 240,
        costOfMaterials: 150,
        grossAmountPaid: 1350,
        submissionDate: `${start}-05-19T09:12:44Z`,
        source: "contractor",
      },
    ],
  };
}

function send(res, status, body) {
  res.setHeader("x-correlationid", randomUUID());
  if (body === undefined) return res.status(status).send();
  return res.status(status).json(body);
}

export function apiEndpoint(app) {
  app.get(`${BASE}/current-position/:taxYear/:source`, (req, res) => {
    const { nino, taxYear, source } = req.params;
    if (!isValidNino(nino)) return send(res, 400, error("FORMAT_NINO", "The provided NINO is invalid"));
    const yearError = taxYearError(taxYear);
    if (yearError) return send(res, 400, yearError);
    if (!SOURCES.includes(source)) return send(res, 400, error("RULE_SOURCE_INVALID", "The source is invalid"));
    if (req.headers["gov-test-scenario"] === "NOT_FOUND")
      return send(res, 404, error("MATCHING_RESOURCE_NOT_FOUND", "Matching resource not found"));

    const customer = listCisDeductions(normalisedNino(nino), taxYear).map(
      ({ submissionId, fromDate, toDate, contractorName, employerRef, periodData }) => ({
        fromDate,
        toDate,
        contractorName,
        employerRef,
        periodData: periodData.map((period) => ({ ...period, submissionId, source: "customer" })),
      }),
    );
    const contractor = req.headers["gov-test-scenario"] === "DYNAMIC" ? [contractorDeductions(taxYear)] : [];
    const deductions = [...(source === "customer" ? [] : contractor), ...(source === "contractor" ? [] : customer)].map((entry) => ({
      ...entry,
      ...totals(entry.periodData),
    }));
    if (deductions.length === 0) return send(res, 404, error("MATCHING_RESOURCE_NOT_FOUND", "Matching resource not found"));
    return send(res, 200, { ...totals(deductions.flatMap((entry) => entry.periodData)), cisDeductions: deductions });
  });

  app.post(`${BASE}/amendments`, (req, res) => {
    const { nino } = req.params;
    if (!isValidNino(nino)) return send(res, 400, error("FORMAT_NINO", "The provided NINO is invalid"));
    const errors = createErrors(req.body);
    if (errors.length === 1) return send(res, 400, errors[0]);
    if (errors.length > 1) return send(res, 400, { code: "INVALID_REQUEST", message: "Invalid request", errors });
    const { fromDate, toDate, contractorName, employerRef, periodData } = req.body;
    const taxYear = taxYearOfDates(fromDate);
    const yearError = taxYearError(taxYear);
    if (yearError) return send(res, 400, yearError);
    const duplicate = listCisDeductions(normalisedNino(nino), taxYear).some((submission) => submission.employerRef === employerRef);
    if (duplicate) return send(res, 400, error("RULE_DUPLICATE_SUBMISSION", "CIS deduction already exists for contractor this tax year"));
    const submissionId = randomUUID();
    const submissionDate = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    storeCisDeductions(submissionId, {
      nino: normalisedNino(nino),
      taxYear,
      fromDate,
      toDate,
      contractorName,
      employerRef,
      periodData: periodData.map((period) => ({ ...period, submissionDate })),
    });
    return send(res, 200, { submissionId });
  });

  app.put(`${BASE}/amendments/:submissionId`, (req, res) => {
    const { nino, submissionId } = req.params;
    if (!isValidNino(nino)) return send(res, 400, error("FORMAT_NINO", "The provided NINO is invalid"));
    const held = getCisDeductions(submissionId);
    if (!held || held.nino !== normalisedNino(nino))
      return send(res, 404, error("MATCHING_RESOURCE_NOT_FOUND", "Matching resource not found"));
    const errors = periodDataErrors(req.body?.periodData, held.fromDate, held.toDate);
    if (errors.length === 1) return send(res, 400, errors[0]);
    if (errors.length > 1) return send(res, 400, { code: "INVALID_REQUEST", message: "Invalid request", errors });
    const submissionDate = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    storeCisDeductions(submissionId, { ...held, periodData: req.body.periodData.map((period) => ({ ...period, submissionDate })) });
    return send(res, 204);
  });

  app.delete(`${BASE}/amendments/:submissionId/:taxYear`, (req, res) => {
    const { nino, submissionId, taxYear } = req.params;
    if (!isValidNino(nino)) return send(res, 400, error("FORMAT_NINO", "The provided NINO is invalid"));
    const yearError = taxYearError(taxYear);
    if (yearError) return send(res, 400, yearError);
    const held = getCisDeductions(submissionId);
    if (!held || held.nino !== normalisedNino(nino) || held.taxYear !== taxYear) {
      return send(res, 404, error("MATCHING_RESOURCE_NOT_FOUND", "Matching resource not found"));
    }
    deleteCisDeductions(submissionId);
    return send(res, 204);
  });
}
