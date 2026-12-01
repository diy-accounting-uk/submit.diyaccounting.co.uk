// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/routes/itsa-state-benefits.js
// HMRC Individuals State Benefits API 2.0
// Handles: GET|POST /individuals/state-benefits/{nino}/{taxYear}
//          DELETE /individuals/state-benefits/{nino}/{taxYear}/{benefitId}
//          PUT /individuals/state-benefits/{nino}/{taxYear}/{benefitId}/amounts

import { randomUUID } from "crypto";
import { getStateBenefits } from "../state/store.js";

// The sandbox's minimum tax year (2020-21 in production): Individuals State Benefits 2.0,
// common/pathParameters.yaml taxYear.
const MINIMUM_SUPPORTED_TAX_YEAR_START = 2019;
const MONEY_MAXIMUM = 99999999999.99;
const BENEFIT_TYPES = [
  "statePension",
  "statePensionLumpSum",
  "jobSeekersAllowance",
  "employmentSupportAllowance",
  "incapacityBenefit",
  "bereavementAllowance",
  "otherStateBenefits",
];
// HMRC returns these two types as one object each and every other type as an array, and takes
// one claim of each a year (RULE_BENEFIT_TYPE_EXISTS).
const SINGLE_ENTRY_TYPES = ["statePension", "statePensionLumpSum"];

function currentTaxYearStart(now = new Date()) {
  const year = now.getUTCFullYear();
  return now.getTime() >= Date.UTC(year, 3, 6) ? year : year - 1;
}

function isValidNino(nino) {
  const normalized = String(nino).replace(/\s+/g, "").toUpperCase();
  return /^(?!BG|GB|NK|KN|TN|NT|ZZ)[ABCEGHJ-PRSTW-Z][ABCEGHJ-NPRSTW-Z]\d{6}[A-D]$/.test(normalized);
}

function isValidTaxYear(taxYear) {
  return /^\d{4}-\d{2}$/.test(taxYear);
}

function isValidDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isValidBenefitId(benefitId) {
  return /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(benefitId);
}

function validatePathParams(req, res, { withBenefitId = false } = {}) {
  const { nino, taxYear, benefitId } = req.params;
  if (!isValidNino(nino)) {
    res.status(400).json({ code: "FORMAT_NINO", message: "The NINO format is invalid" });
    return false;
  }
  if (!isValidTaxYear(taxYear)) {
    res.status(400).json({ code: "FORMAT_TAX_YEAR", message: "The taxYear format is invalid" });
    return false;
  }
  if (withBenefitId && !isValidBenefitId(benefitId)) {
    res.status(400).json({ code: "FORMAT_BENEFIT_ID", message: "The provided Benefit ID is invalid" });
    return false;
  }
  const start = parseInt(taxYear.slice(0, 4), 10);
  if ((start + 1) % 100 !== parseInt(taxYear.slice(5), 10)) {
    res
      .status(400)
      .json({ code: "RULE_TAX_YEAR_RANGE_INVALID", message: "Tax year range invalid. A tax year range of one year is required" });
    return false;
  }
  if (start < MINIMUM_SUPPORTED_TAX_YEAR_START) {
    res.status(400).json({
      code: "RULE_TAX_YEAR_NOT_SUPPORTED",
      message: "The tax year specified does not lie within the supported range",
    });
    return false;
  }
  return true;
}

const incorrectBody = { code: "RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED", message: "An empty or non-matching body was submitted" };
const notFound = { code: "MATCHING_RESOURCE_NOT_FOUND", message: "Matching resource not found" };

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isMoney(value, { negative = false } = {}) {
  const lowest = negative ? -MONEY_MAXIMUM : 0;
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= lowest &&
    value <= MONEY_MAXIMUM &&
    Math.round(value * 100) / 100 === value
  );
}

function taxYearStartDate(taxYear) {
  return `${taxYear.slice(0, 4)}-04-06`;
}

function makeHmrcBenefits(taxYear) {
  return () => [
    {
      source: "hmrc",
      benefitType: "statePension",
      benefitId: randomUUID(),
      startDate: taxYearStartDate(taxYear),
      submittedOn: `${taxYearStartDate(taxYear)}T00:00:00.000Z`,
      amount: 5123.4,
      taxPaid: 0,
    },
  ];
}

function publicEntry(benefit) {
  const { source, benefitType, ...entry } = benefit;
  return source === "customer" ? { ...entry, createdBy: "customer" } : entry;
}

/** Group benefits by type the way HMRC does: an object for the single-entry types, an array otherwise. */
function groupByType(benefits) {
  const grouped = {};
  for (const benefit of benefits) {
    const { benefitType } = benefit;
    if (SINGLE_ENTRY_TYPES.includes(benefitType)) grouped[benefitType] = publicEntry(benefit);
    else (grouped[benefitType] ||= []).push(publicEntry(benefit));
  }
  return grouped;
}

function checkCreateBody(body, taxYear) {
  if (!isObject(body)) return incorrectBody;
  if (Object.keys(body).some((key) => !["benefitType", "startDate", "endDate"].includes(key))) return incorrectBody;
  const { benefitType, startDate, endDate } = body;
  if (typeof benefitType !== "string" || typeof startDate !== "string") return incorrectBody;
  if (endDate !== undefined && typeof endDate !== "string") return incorrectBody;
  if (!BENEFIT_TYPES.includes(benefitType)) return { code: "FORMAT_BENEFIT_TYPE", message: "The provided benefit type is invalid" };
  if (!isValidDate(startDate)) return { code: "FORMAT_START_DATE", message: "The provided start date is invalid" };
  if (endDate !== undefined && !isValidDate(endDate)) return { code: "FORMAT_END_DATE", message: "The provided end date is invalid" };
  if (endDate !== undefined && endDate < startDate) {
    return { code: "RULE_END_DATE_BEFORE_START_DATE", message: "The end date cannot be earlier than the start date" };
  }
  const start = parseInt(taxYear.slice(0, 4), 10);
  if (startDate > `${start + 1}-04-05`) {
    return { code: "RULE_START_DATE_AFTER_TAX_YEAR_END", message: "The start date cannot be later than the tax year end" };
  }
  if (endDate !== undefined && endDate < `${start}-04-06`) {
    return { code: "RULE_END_DATE_BEFORE_TAX_YEAR_START", message: "The end date cannot be before the tax year starts" };
  }
  return undefined;
}

function checkAmountsBody(body) {
  if (!isObject(body)) return incorrectBody;
  if (Object.keys(body).some((key) => !["amount", "taxPaid"].includes(key))) return incorrectBody;
  const { amount, taxPaid } = body;
  if (typeof amount !== "number" || (taxPaid !== undefined && typeof taxPaid !== "number")) return incorrectBody;
  if (!isMoney(amount)) return { code: "FORMAT_VALUE", message: "The value must be between 0 and 99999999999.99", paths: ["/amount"] };
  // A repayment of tax leaves the tax paid below nothing.
  if (taxPaid !== undefined && !isMoney(taxPaid, { negative: true })) {
    return { code: "FORMAT_VALUE", message: "The value must be between -99999999999.99 and 99999999999.99", paths: ["/taxPaid"] };
  }
  return undefined;
}

export function apiEndpoint(app) {
  app.get("/individuals/state-benefits/:nino/:taxYear", (req, res) => {
    const { nino, taxYear } = req.params;
    console.log(`[http-simulator:itsa-state-benefits] GET /individuals/state-benefits/${nino}/${taxYear}`);
    if (!validatePathParams(req, res)) return;
    const benefits = getStateBenefits(nino, taxYear, makeHmrcBenefits(taxYear));
    if (req.headers["gov-test-scenario"] === "NOT_FOUND") return res.status(404).json(notFound);
    const body = {};
    const hmrcHeld = groupByType(benefits.filter((benefit) => benefit.source === "hmrc"));
    const customerAdded = groupByType(benefits.filter((benefit) => benefit.source === "customer"));
    if (Object.keys(hmrcHeld).length > 0) body.stateBenefits = hmrcHeld;
    if (Object.keys(customerAdded).length > 0) body.customerAddedStateBenefits = customerAdded;
    res.setHeader("x-correlationid", randomUUID());
    res.json(body);
  });

  app.post("/individuals/state-benefits/:nino/:taxYear", (req, res) => {
    const { nino, taxYear } = req.params;
    console.log(`[http-simulator:itsa-state-benefits] POST /individuals/state-benefits/${nino}/${taxYear}`);
    if (!validatePathParams(req, res)) return;
    const yearEnded = parseInt(taxYear.slice(0, 4), 10) < currentTaxYearStart();
    if (!yearEnded && req.headers["suspend-temporal-validations"] !== "true") {
      return res.status(400).json({ code: "RULE_TAX_YEAR_NOT_ENDED", message: "The tax year provided must have ended" });
    }
    const problem = checkCreateBody(req.body, taxYear);
    if (problem) return res.status(400).json(problem);
    const benefits = getStateBenefits(nino, taxYear, makeHmrcBenefits(taxYear));
    const { benefitType, startDate, endDate } = req.body;
    if (SINGLE_ENTRY_TYPES.includes(benefitType) && benefits.some((benefit) => benefit.benefitType === benefitType)) {
      return res.status(400).json({ code: "RULE_BENEFIT_TYPE_EXISTS", message: "A benefit of this type already exists for the tax year" });
    }
    const benefitId = randomUUID();
    benefits.push({
      source: "customer",
      benefitType,
      benefitId,
      startDate,
      ...(endDate !== undefined ? { endDate } : {}),
      submittedOn: new Date().toISOString(),
    });
    res.setHeader("x-correlationid", randomUUID());
    res.status(200).json({ benefitId });
  });

  app.delete("/individuals/state-benefits/:nino/:taxYear/:benefitId", (req, res) => {
    const { nino, taxYear, benefitId } = req.params;
    console.log(`[http-simulator:itsa-state-benefits] DELETE /individuals/state-benefits/${nino}/${taxYear}/${benefitId}`);
    if (!validatePathParams(req, res, { withBenefitId: true })) return;
    const benefits = getStateBenefits(nino, taxYear, makeHmrcBenefits(taxYear));
    const index = benefits.findIndex((benefit) => benefit.benefitId === benefitId);
    if (index < 0) return res.status(404).json(notFound);
    if (benefits[index].source !== "customer") {
      return res.status(400).json({ code: "RULE_DELETE_FORBIDDEN", message: "A state benefit provided by HMRC cannot be deleted" });
    }
    benefits.splice(index, 1);
    res.setHeader("x-correlationid", randomUUID());
    res.status(204).send();
  });

  app.put("/individuals/state-benefits/:nino/:taxYear/:benefitId/amounts", (req, res) => {
    const { nino, taxYear, benefitId } = req.params;
    console.log(`[http-simulator:itsa-state-benefits] PUT /individuals/state-benefits/${nino}/${taxYear}/${benefitId}/amounts`);
    if (!validatePathParams(req, res, { withBenefitId: true })) return;
    const problem = checkAmountsBody(req.body);
    if (problem) return res.status(400).json(problem);
    const benefits = getStateBenefits(nino, taxYear, makeHmrcBenefits(taxYear));
    const benefit = benefits.find((candidate) => candidate.benefitId === benefitId);
    if (!benefit) return res.status(404).json(notFound);
    benefit.amount = req.body.amount;
    if (req.body.taxPaid !== undefined) benefit.taxPaid = req.body.taxPaid;
    else delete benefit.taxPaid;
    res.setHeader("x-correlationid", randomUUID());
    res.status(204).send();
  });
}
