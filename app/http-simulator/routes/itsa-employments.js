// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/routes/itsa-employments.js
// HMRC Individuals Employments Income (MTD) 2.0
// Handles: GET, POST /individuals/employments-income/{nino}/{taxYear}
//          DELETE    /individuals/employments-income/{nino}/{taxYear}/{employmentId}
//          GET, PUT  /individuals/employments-income/{nino}/{taxYear}/{employmentId}/financial-details
//          POST      /individuals/employments-income/{nino}/{taxYear}/{employmentId}/ignore and /unignore
// Each NINO and tax year starts with one employment HMRC holds from its employer's returns, with
// its pay and tax; the person can add custom employments, give each its pay, and ignore or unignore
// the one HMRC holds.

import { randomUUID } from "crypto";
import { deleteIncomeRecord, getIncomeRecord, listIncomeRecords, storeIncomeRecord } from "../state/store.js";
import {
  EMPTY_BODY,
  NOT_FOUND,
  error,
  isAmount,
  isNotFoundScenario,
  normalisedNino,
  pathError,
  send,
  sendErrors,
  submittedOn,
  MINIMUM_TAX_YEAR_START,
  taxYearHasEnded,
  temporalValidationsSuspended,
  valueError,
} from "./itsa-income-checks.js";

const BASE = "/individuals/employments-income/:nino/:taxYear";
const EMPLOYMENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const EMPLOYER_NAME = /^\S.{0,73}$/;
const EMPLOYER_REF = /^\d{3}\/[^ ].{0,9}$/;
const PAYROLL_ID = /^[A-Za-z0-9 .,\-()/=!"%&*;<>'+:?#]{0,38}$/;
// HMRC's financial details take offPayrollWorker from 2023-24, and refuse it before.
const FIRST_OFF_PAYROLL_TAX_YEAR = "2023-24";
const TAX_YEAR_NOT_ENDED = error("RULE_TAX_YEAR_NOT_ENDED", "The tax year provided must have ended");
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const CUSTOM_ONLY = error("RULE_CUSTOM_EMPLOYMENT", "The action cannot be performed on a custom employment");
const DELETE_FORBIDDEN = error("RULE_DELETE_FORBIDDEN", "A deletion of an employment from HMRC's records is not permitted");

const yearKey = ({ nino, taxYear }) => `${normalisedNino(nino)}:${taxYear}:`;

// The employment HMRC holds for every NINO and year, made on its first read.
function employmentsFor(params) {
  const prefix = yearKey(params);
  const held = listIncomeRecords("employment", prefix);
  if (held.some((employment) => employment.hmrcHeld)) return held;
  const start = parseInt(params.taxYear.slice(0, 4), 10);
  const employmentId = randomUUID();
  storeIncomeRecord("employment", `${prefix}${employmentId}`, {
    employmentId,
    employerName: "Pennine Builders Merchants Ltd",
    employerRef: "123/AB12345",
    startDate: `${start - 3}-09-01`,
    occupationalPension: false,
    hmrcHeld: true,
    pay: { taxablePayToDate: 18250.0, totalTaxToDate: 1136.0 },
    payFrom: "hmrc-held",
  });
  return listIncomeRecords("employment", prefix);
}

function employmentErrors(body, taxYear) {
  const { employerRef, employerName, startDate, cessationDate, payrollId, occupationalPension } = body ?? {};
  const errors = [];
  if (typeof employerName !== "string" || !EMPLOYER_NAME.test(employerName))
    errors.push(error("FORMAT_EMPLOYER_NAME", "The provided employer name is invalid"));
  if (employerRef !== undefined && (typeof employerRef !== "string" || !EMPLOYER_REF.test(employerRef)))
    errors.push(error("FORMAT_EMPLOYER_REF", "The provided employer ref is invalid"));
  if (!ISO_DATE.test(startDate ?? "")) errors.push(error("FORMAT_START_DATE", "The provided start date is invalid"));
  if (cessationDate !== undefined && !ISO_DATE.test(cessationDate))
    errors.push(error("FORMAT_CESSATION_DATE", "The provided cessation date is invalid"));
  if (ISO_DATE.test(startDate ?? "") && cessationDate && cessationDate < startDate) {
    errors.push(error("RULE_CESSATION_DATE_BEFORE_START_DATE", "The cessation date cannot be earlier than the start date"));
  }
  if (payrollId !== undefined && (typeof payrollId !== "string" || !PAYROLL_ID.test(payrollId)))
    errors.push(error("FORMAT_PAYROLL_ID", "The provided payroll ID is invalid"));
  const start = parseInt(taxYear.slice(0, 4), 10);
  if (ISO_DATE.test(startDate ?? "") && startDate > `${start + 1}-04-05`) {
    errors.push(error("RULE_START_DATE_AFTER_TAX_YEAR_END", "The start date cannot be later than the tax year end"));
  }
  if (cessationDate && ISO_DATE.test(cessationDate) && cessationDate < `${start}-04-06`) {
    errors.push(error("RULE_CESSATION_DATE_BEFORE_TAX_YEAR_START", "The cessation date cannot be before the tax year starts"));
  }
  if (typeof occupationalPension !== "boolean")
    errors.push(error("RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED", "An empty or non-matching body was submitted"));
  return errors;
}

function heldEmployment(req) {
  if (!EMPLOYMENT_ID.test(req.params.employmentId))
    return { problem: error("FORMAT_EMPLOYMENT_ID", "The provided employment ID is invalid") };
  employmentsFor(req.params);
  const key = `${yearKey(req.params)}${req.params.employmentId}`;
  return { key, employment: getIncomeRecord("employment", key) };
}

export function apiEndpoint(app) {
  app.get(BASE, (req, res) => {
    const problem = pathError(req.params, MINIMUM_TAX_YEAR_START.employments);
    if (problem) return send(res, 400, problem);
    if (isNotFoundScenario(req)) return send(res, 404, NOT_FOUND);
    const all = employmentsFor(req.params);
    const summary = ({ employmentId, employerName, dateIgnored }) => ({
      employmentId,
      employerName,
      ...(dateIgnored ? { dateIgnored } : {}),
    });
    const employments = all.filter((employment) => employment.hmrcHeld).map(summary);
    const customEmployments = all.filter((employment) => !employment.hmrcHeld).map(summary);
    return send(res, 200, { ...(employments.length ? { employments } : {}), ...(customEmployments.length ? { customEmployments } : {}) });
  });

  app.post(BASE, (req, res) => {
    const problem = pathError(req.params, MINIMUM_TAX_YEAR_START.employments);
    if (problem) return send(res, 400, problem);
    if (!taxYearHasEnded(req.params.taxYear) && !temporalValidationsSuspended(req)) return send(res, 400, TAX_YEAR_NOT_ENDED);
    if (!req.body || Object.keys(req.body).length === 0) return send(res, 400, EMPTY_BODY);
    const errors = employmentErrors(req.body, req.params.taxYear);
    if (errors.length) return sendErrors(res, errors);
    const employmentId = randomUUID();
    const { employerRef, employerName, startDate, cessationDate, payrollId, occupationalPension } = req.body;
    storeIncomeRecord("employment", `${yearKey(req.params)}${employmentId}`, {
      employmentId,
      employerRef,
      employerName,
      startDate,
      cessationDate,
      payrollId,
      occupationalPension,
      hmrcHeld: false,
    });
    return send(res, 200, { employmentId });
  });

  app.delete(`${BASE}/:employmentId`, (req, res) => {
    const problem = pathError(req.params, MINIMUM_TAX_YEAR_START.employments);
    if (problem) return send(res, 400, problem);
    const held = heldEmployment(req);
    if (held.problem) return send(res, 400, held.problem);
    if (!held.employment) return send(res, 404, NOT_FOUND);
    if (held.employment.hmrcHeld) return send(res, 400, DELETE_FORBIDDEN);
    deleteIncomeRecord("employment", held.key);
    return send(res, 204);
  });

  app.get(`${BASE}/:employmentId/financial-details`, (req, res) => {
    const problem = pathError(req.params, MINIMUM_TAX_YEAR_START.employments);
    if (problem) return send(res, 400, problem);
    const held = heldEmployment(req);
    if (held.problem) return send(res, 400, held.problem);
    const employment = held.employment;
    if (!employment?.pay || isNotFoundScenario(req)) return send(res, 404, NOT_FOUND);
    return send(res, 200, {
      submittedOn: employment.paySubmittedOn ?? submittedOn(),
      source: employment.payFrom,
      customerAdded: employment.hmrcHeld ? undefined : employment.paySubmittedOn,
      employment: {
        employer: { employerRef: employment.employerRef, employerName: employment.employerName },
        ...(employment.payrollId ? { payrollId: employment.payrollId } : {}),
        startDate: employment.startDate,
        ...(employment.cessationDate ? { cessationDate: employment.cessationDate } : {}),
        occupationalPension: employment.occupationalPension,
        ...(employment.offPayrollWorker !== undefined ? { offPayrollWorker: employment.offPayrollWorker } : {}),
        pay: employment.pay,
      },
    });
  });

  app.put(`${BASE}/:employmentId/financial-details`, (req, res) => {
    const problem = pathError(req.params, MINIMUM_TAX_YEAR_START.employments);
    if (problem) return send(res, 400, problem);
    const held = heldEmployment(req);
    if (held.problem) return send(res, 400, held.problem);
    if (!held.employment) return send(res, 404, NOT_FOUND);
    if (!taxYearHasEnded(req.params.taxYear) && !temporalValidationsSuspended(req)) return send(res, 400, TAX_YEAR_NOT_ENDED);
    const pay = req.body?.employment?.pay;
    if (!pay) return send(res, 400, EMPTY_BODY);
    const { offPayrollWorker } = req.body.employment;
    if (req.params.taxYear >= FIRST_OFF_PAYROLL_TAX_YEAR && typeof offPayrollWorker !== "boolean") {
      return send(
        res,
        400,
        error("MISSING_OFF_PAYROLL_WORKER", "offPayrollWorker must be provided from 2023-24", ["/employment/offPayrollWorker"]),
      );
    }
    if (req.params.taxYear < FIRST_OFF_PAYROLL_TAX_YEAR && offPayrollWorker !== undefined) {
      return send(
        res,
        400,
        error("NOT_ALLOWED_OFF_PAYROLL_WORKER", "offPayrollWorker is not allowed before 2023-24", ["/employment/offPayrollWorker"]),
      );
    }
    const errors = [];
    if (!isAmount(pay.taxablePayToDate)) errors.push(valueError("/employment/pay/taxablePayToDate"));
    if (!isAmount(pay.totalTaxToDate, { negative: true })) errors.push(valueError("/employment/pay/totalTaxToDate", { negative: true }));
    if (errors.length) return sendErrors(res, errors);
    storeIncomeRecord("employment", held.key, {
      ...held.employment,
      pay,
      ...(offPayrollWorker !== undefined ? { offPayrollWorker } : {}),
      payFrom: "user",
      paySubmittedOn: submittedOn(),
    });
    return send(res, 200);
  });

  for (const action of ["ignore", "unignore"]) {
    app.post(`${BASE}/:employmentId/${action}`, (req, res) => {
      const problem = pathError(req.params, MINIMUM_TAX_YEAR_START.employments);
      if (problem) return send(res, 400, problem);
      const held = heldEmployment(req);
      if (held.problem) return send(res, 400, held.problem);
      if (!held.employment) return send(res, 404, NOT_FOUND);
      if (!taxYearHasEnded(req.params.taxYear) && !temporalValidationsSuspended(req)) return send(res, 400, TAX_YEAR_NOT_ENDED);
      if (!held.employment.hmrcHeld) return send(res, 400, CUSTOM_ONLY);
      const { dateIgnored, ...rest } = held.employment;
      if (action === "unignore" && !dateIgnored) return send(res, 404, NOT_FOUND);
      storeIncomeRecord("employment", held.key, action === "ignore" ? { ...rest, dateIgnored: submittedOn() } : rest);
      return send(res, 200);
    });
  }
}
