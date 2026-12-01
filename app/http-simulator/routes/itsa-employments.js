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
} from "./itsa-income-checks.js";

const BASE = "/individuals/employments-income/:nino/:taxYear";
const EMPLOYMENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const CUSTOM_ONLY = error("RULE_CUSTOM_EMPLOYMENT", "The action cannot be performed on a custom employment");
const HMRC_HELD = error("RULE_CUSTOM_EMPLOYMENT", "The action can only be performed on a custom employment");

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
    payFrom: "hmrcHeld",
  });
  return listIncomeRecords("employment", prefix);
}

function employmentErrors(body) {
  const { employerRef, employerName, startDate, cessationDate, payrollId, occupationalPension } = body ?? {};
  const errors = [];
  if (typeof employerName !== "string" || !/^.{1,74}$/.test(employerName))
    errors.push(error("FORMAT_EMPLOYER_NAME", "The provided employer name is invalid"));
  if (employerRef !== undefined && !/^\d{3}\/[A-Za-z0-9 ]{1,10}$/.test(employerRef))
    errors.push(error("FORMAT_EMPLOYER_REF", "The provided employer ref is invalid"));
  if (!ISO_DATE.test(startDate ?? "")) errors.push(error("FORMAT_START_DATE", "The provided start date is invalid"));
  if (cessationDate !== undefined && !ISO_DATE.test(cessationDate))
    errors.push(error("FORMAT_CESSATION_DATE", "The provided cessation date is invalid"));
  if (ISO_DATE.test(startDate ?? "") && cessationDate && cessationDate < startDate) {
    errors.push(error("RULE_CESSATION_DATE_BEFORE_START_DATE", "The cessation date cannot be earlier than the start date"));
  }
  if (payrollId !== undefined && !/^.{1,38}$/.test(payrollId))
    errors.push(error("FORMAT_PAYROLL_ID", "The provided payroll ID is invalid"));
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
    const problem = pathError(req.params);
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
    const problem = pathError(req.params);
    if (problem) return send(res, 400, problem);
    if (!req.body || Object.keys(req.body).length === 0) return send(res, 400, EMPTY_BODY);
    const errors = employmentErrors(req.body);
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
    const problem = pathError(req.params);
    if (problem) return send(res, 400, problem);
    const held = heldEmployment(req);
    if (held.problem) return send(res, 400, held.problem);
    if (!held.employment) return send(res, 404, NOT_FOUND);
    if (held.employment.hmrcHeld) return send(res, 400, HMRC_HELD);
    deleteIncomeRecord("employment", held.key);
    return send(res, 204);
  });

  app.get(`${BASE}/:employmentId/financial-details`, (req, res) => {
    const problem = pathError(req.params);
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
        pay: employment.pay,
      },
    });
  });

  app.put(`${BASE}/:employmentId/financial-details`, (req, res) => {
    const problem = pathError(req.params);
    if (problem) return send(res, 400, problem);
    const held = heldEmployment(req);
    if (held.problem) return send(res, 400, held.problem);
    if (!held.employment) return send(res, 404, NOT_FOUND);
    const pay = req.body?.employment?.pay;
    if (!pay) return send(res, 400, EMPTY_BODY);
    const errors = [];
    if (!isAmount(pay.taxablePayToDate)) errors.push(error("FORMAT_VALUE", "The value must be between 0 and 99999999999.99"));
    if (!isAmount(pay.totalTaxToDate, { negative: true }))
      errors.push(error("FORMAT_VALUE", "The value must be between -99999999999.99 and 99999999999.99"));
    if (errors.length) return sendErrors(res, errors);
    storeIncomeRecord("employment", held.key, { ...held.employment, pay, payFrom: "customer", paySubmittedOn: submittedOn() });
    return send(res, 200);
  });

  for (const action of ["ignore", "unignore"]) {
    app.post(`${BASE}/:employmentId/${action}`, (req, res) => {
      const problem = pathError(req.params);
      if (problem) return send(res, 400, problem);
      const held = heldEmployment(req);
      if (held.problem) return send(res, 400, held.problem);
      if (!held.employment) return send(res, 404, NOT_FOUND);
      if (!held.employment.hmrcHeld) return send(res, 400, CUSTOM_ONLY);
      const { dateIgnored, ...rest } = held.employment;
      if (action === "unignore" && !dateIgnored) return send(res, 404, NOT_FOUND);
      storeIncomeRecord("employment", held.key, action === "ignore" ? { ...rest, dateIgnored: submittedOn() } : rest);
      return send(res, 200);
    });
  }
}
