// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/routes/itsa-cis-deductions.js
// HMRC CIS Deductions (MTD) 3.0: a subcontractor's deductions suffered
// Handles: GET  /individuals/deductions/cis/{nino}/current-position/{taxYear}/{source}
//          POST /individuals/deductions/cis/{nino}/amendments
//          PUT  /individuals/deductions/cis/{nino}/amendments/{submissionId}
//          DELETE /individuals/deductions/cis/{nino}/amendments/{submissionId}/{taxYear}
// Stateful as the sandbox is under its STATEFUL scenario. DYNAMIC answers a read with HMRC's example
// moved into the requested tax year; DUPLICATE_SUBMISSION, OUTSIDE_AMENDMENT_WINDOW,
// UNALIGNED_DEDUCTIONS_PERIOD, TAX_YEAR_NOT_SUPPORTED and NOT_FOUND answer as the sandbox does.
// SUBMIT_CIS_CONTRACTOR_LINES, Submit's own, adds a contractor's reported lines beside the person's.

import { randomUUID } from "crypto";
import { deleteCisDeductions, getCisDeductions, listCisDeductions, storeCisDeductions } from "../state/store.js";

const BASE = "/individuals/deductions/cis/:nino";
const SOURCES = ["all", "contractor", "customer"];
const MAX_AMOUNT = 99999999999.99;
// HMRC reads the current tax year and the four before it.
const ALLOWED_PAST_YEARS = 4;
// The first tax year HMRC takes deductions for: 2019-20 in the sandbox (minTaxYearCisDeductions).
const MIN_TAX_YEAR_START = 2019;
const CONTRACTOR_LINES_SCENARIO = "SUBMIT_CIS_CONTRACTOR_LINES";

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

function taxYearFormatError(taxYear) {
  if (!/^\d{4}-\d{2}$/.test(String(taxYear))) return error("FORMAT_TAX_YEAR", "The provided tax year is invalid");
  const start = parseInt(taxYear.slice(0, 4), 10);
  if (parseInt(taxYear.slice(5), 10) !== (start + 1) % 100) {
    return error("RULE_TAX_YEAR_RANGE_INVALID", "Tax year range invalid. A tax year range of one year is required");
  }
  return null;
}

const notSupported = () => error("RULE_TAX_YEAR_NOT_SUPPORTED", "The tax year specified does not lie within the supported range");

// A read takes the current tax year and the four before it (RetrieveValidatorFactory).
function readTaxYearError(taxYear) {
  const formatError = taxYearFormatError(taxYear);
  if (formatError) return formatError;
  const start = parseInt(taxYear.slice(0, 4), 10);
  const current = currentTaxYearStart();
  return start < current - ALLOWED_PAST_YEARS || start > current ? notSupported() : null;
}

// A create takes a tax year from the first HMRC supports that has ended, unless the sandbox is asked
// to suspend the temporal check (CreateValidatorFactory).
function createTaxYearError(start, suspendTemporalValidations) {
  if (start < MIN_TAX_YEAR_START) return notSupported();
  if (!suspendTemporalValidations && start >= currentTaxYearStart()) {
    return error("RULE_TAX_YEAR_NOT_ENDED", "The submission has been made before the tax year has ended");
  }
  return null;
}

function isIsoDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

// The start year of the tax year a date falls in.
function taxYearStartOf(isoDate) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return month > 4 || (month === 4 && day >= 6) ? year : year - 1;
}

function taxYearLabel(start) {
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
  if (!isIsoDate(toDate)) errors.push(error("FORMAT_TO_DATE", "The provided To date is invalid"));
  // HMRC takes the dates of the whole tax year that contains toDate (checkDateRangeIsAFullTaxYear).
  if (isIsoDate(fromDate) && isIsoDate(toDate)) {
    const yearStart = taxYearStartOf(toDate);
    if (fromDate !== `${yearStart}-04-06` || toDate !== `${yearStart + 1}-04-05`) {
      errors.push(error("RULE_DATE_RANGE_INVALID", "The specified date range is invalid"));
    }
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

// HMRC's example answer to a read, its dates moved into the requested tax year, as DYNAMIC gives it.
function dynamicPosition(taxYear, source) {
  const start = parseInt(taxYear.slice(0, 4), 10);
  const entries = [
    {
      fromDate: `${start}-04-06`,
      toDate: `${start + 1}-04-05`,
      contractorName: "contractor Name",
      employerRef: "123/AA12345",
      periodData: [
        {
          deductionFromDate: `${start}-04-06`,
          deductionToDate: `${start}-05-05`,
          deductionAmount: 4654.78,
          costOfMaterials: 4564.89,
          grossAmountPaid: 7878.67,
          submissionDate: `${start}-05-11T16:38:57Z`,
          submissionId: "4557ecb5-fd32-48cc-81f5-e6acd1099f3c",
          source: "customer",
        },
        {
          deductionFromDate: `${start}-05-06`,
          deductionToDate: `${start}-06-05`,
          deductionAmount: 355,
          costOfMaterials: 35,
          grossAmountPaid: 1457,
          submissionDate: `${start}-05-11T16:38:57Z`,
          source: "contractor",
        },
      ],
    },
  ];
  const kept = entries
    .map((entry) => ({ ...entry, periodData: entry.periodData.filter((period) => source === "all" || period.source === source) }))
    .filter((entry) => entry.periodData.length > 0)
    .map((entry) => ({ ...entry, ...totals(entry.periodData) }));
  return { ...totals(kept.flatMap((entry) => entry.periodData)), cisDeductions: kept };
}

// What a contractor reported to HMRC for the year, as Submit's contractor-lines scenario shows it.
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

const outsideAmendmentWindow = () => error("RULE_OUTSIDE_AMENDMENT_WINDOW", "You are outside the amendment window");

function send(res, status, body) {
  res.setHeader("x-correlationid", randomUUID());
  if (body === undefined) return res.status(status).send();
  return res.status(status).json(body);
}

export function apiEndpoint(app) {
  app.get(`${BASE}/current-position/:taxYear/:source`, (req, res) => {
    const { nino, taxYear, source } = req.params;
    if (!isValidNino(nino)) return send(res, 400, error("FORMAT_NINO", "The provided NINO is invalid"));
    const yearError = readTaxYearError(taxYear);
    if (yearError) return send(res, 400, yearError);
    if (!SOURCES.includes(source)) return send(res, 400, error("RULE_SOURCE_INVALID", "The source is invalid"));
    const scenario = req.headers["gov-test-scenario"];
    if (scenario === "NOT_FOUND") return send(res, 404, error("MATCHING_RESOURCE_NOT_FOUND", "Matching resource not found"));
    if (scenario === "DYNAMIC") return send(res, 200, dynamicPosition(taxYear, source));

    const customer = listCisDeductions(normalisedNino(nino), taxYear).map(
      ({ submissionId, fromDate, toDate, contractorName, employerRef, periodData }) => ({
        fromDate,
        toDate,
        contractorName,
        employerRef,
        periodData: periodData.map((period) => ({ ...period, submissionId, source: "customer" })),
      }),
    );
    const contractor = scenario === CONTRACTOR_LINES_SCENARIO ? [contractorDeductions(taxYear)] : [];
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
    const start = taxYearStartOf(toDate);
    const taxYear = taxYearLabel(start);
    const yearError = createTaxYearError(start, req.headers["suspend-temporal-validations"] === "true");
    if (yearError) return send(res, 400, yearError);
    const scenario = req.headers["gov-test-scenario"];
    if (scenario === "OUTSIDE_AMENDMENT_WINDOW") return send(res, 400, outsideAmendmentWindow());
    const duplicate =
      scenario === "DUPLICATE_SUBMISSION" ||
      listCisDeductions(normalisedNino(nino), taxYear).some((submission) => submission.employerRef === employerRef);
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
    const scenario = req.headers["gov-test-scenario"];
    if (scenario === "NOT_FOUND") return send(res, 404, error("MATCHING_RESOURCE_NOT_FOUND", "Matching resource not found"));
    if (scenario === "OUTSIDE_AMENDMENT_WINDOW") return send(res, 400, outsideAmendmentWindow());
    if (scenario === "UNALIGNED_DEDUCTIONS_PERIOD") {
      return send(res, 400, error("RULE_UNALIGNED_DEDUCTIONS_PERIOD", "The deductions periods do not align with the tax year supplied"));
    }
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
    const yearError = taxYearFormatError(taxYear);
    if (yearError) return send(res, 400, yearError);
    const scenario = req.headers["gov-test-scenario"];
    if (scenario === "NOT_FOUND") return send(res, 404, error("MATCHING_RESOURCE_NOT_FOUND", "Matching resource not found"));
    if (scenario === "TAX_YEAR_NOT_SUPPORTED") return send(res, 400, notSupported());
    if (scenario === "OUTSIDE_AMENDMENT_WINDOW") return send(res, 400, outsideAmendmentWindow());
    const held = getCisDeductions(submissionId);
    if (!held || held.nino !== normalisedNino(nino) || held.taxYear !== taxYear) {
      return send(res, 404, error("MATCHING_RESOURCE_NOT_FOUND", "Matching resource not found"));
    }
    deleteCisDeductions(submissionId);
    return send(res, 204);
  });
}
