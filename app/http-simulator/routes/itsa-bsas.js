// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/http-simulator/routes/itsa-bsas.js
// HMRC Business Source Adjustable Summary endpoint
// Handles: POST /individuals/self-assessment/adjustable-summary/{nino}/trigger
//          GET  /individuals/self-assessment/adjustable-summary/{nino}/self-employment/{calculationId}/{taxYear}
//          POST /individuals/self-assessment/adjustable-summary/{nino}/self-employment/{calculationId}/adjust/{taxYear}
//          GET  /individuals/self-assessment/adjustable-summary/{nino}/uk-property/{calculationId}/{taxYear}
//          POST /individuals/self-assessment/adjustable-summary/{nino}/uk-property/{calculationId}/adjust/{taxYear}
//          GET  /individuals/self-assessment/adjustable-summary/{nino}/foreign-property/{calculationId}/{taxYear}
//          POST /individuals/self-assessment/adjustable-summary/{nino}/foreign-property/{calculationId}/adjust/{taxYear}

import { randomUUID } from "crypto";
import { findEntryListError, taxYearStartYear, usesPropertyId } from "./itsa-foreign-property-period.js";
import { getForeignAnnualCountries, getForeignPropertiesForNino } from "../state/store.js";
import {
  getBsasTriggerErrorForScenario,
  getBsasSelfEmploymentForScenario,
  getBsasAdjustErrorForScenario,
  getBsasUkPropertyForScenario,
  getBsasUkPropertyAdjustErrorForScenario,
  getBsasForeignPropertyForScenario,
  getBsasForeignPropertyAdjustErrorForScenario,
} from "../scenarios/itsa-bsas.js";

/**
 * Validate National Insurance number format (two letters, six digits, one suffix letter).
 * Matches app/lib/hmrcValidation.js#isValidNino without importing across the app/simulator
 * boundary - the simulator is deliberately standalone from the app it's simulating for.
 */
function isValidNino(nino) {
  const normalized = String(nino).replace(/\s+/g, "").toUpperCase();
  return /^(?!BG|GB|NK|KN|TN|NT|ZZ)[ABCEGHJ-PRSTW-Z][ABCEGHJ-NPRSTW-Z]\d{6}[A-D]$/.test(normalized);
}

function isValidBusinessId(businessId) {
  return /^X[A-Za-z0-9]IS\d{11}$/.test(businessId);
}

function isValidCalculationId(calculationId) {
  return /^([0-9]{8}|[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.test(calculationId);
}

function isValidTaxYear(taxYear) {
  return /^\d{4}-\d{2}$/.test(taxYear);
}

const UK_PROPERTY_ADJUST_INCOME_FIELDS = ["totalRentsReceived", "premiumsOfLeaseGrant", "reversePremiums", "otherPropertyIncome"];

const UK_PROPERTY_ADJUST_EXPENSES_FIELDS = [
  "consolidatedExpenses",
  "premisesRunningCosts",
  "repairsAndMaintenance",
  "financialCosts",
  "professionalFees",
  "costOfServices",
  "residentialFinancialCost",
  "other",
  "travelCosts",
];

/**
 * The Business Source Adjustable Summary v7.0 "Submit UK Property Accounting Adjustments" schema
 * allows only the listed fields under ukProperty.income and ukProperty.expenses
 * ("additionalProperties": false); HMRC answers any other field with
 * RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED.
 * @param {Object|undefined} ukProperty - the parsed ukProperty object of the request body
 * @returns {string[]} the JSON paths of every field the schema does not define
 */
export function findUnknownUkPropertyAdjustFields(ukProperty) {
  const sections = [
    ["income", UK_PROPERTY_ADJUST_INCOME_FIELDS],
    ["expenses", UK_PROPERTY_ADJUST_EXPENSES_FIELDS],
  ];
  return sections.flatMap(([section, allowedFields]) => {
    const values = ukProperty?.[section];
    if (!values || typeof values !== "object") return [];
    return Object.keys(values)
      .filter((field) => !allowedFields.includes(field))
      .map((field) => `/ukProperty/${section}/${field}`);
  });
}

/** True when the caller sent zeroAdjustments together with any of income/expenses/additions. */
function hasBothAdjustmentForms(body) {
  const hasZeroAdjustments = body?.zeroAdjustments === true;
  const hasFigures = ["income", "expenses", "additions"].some((key) => {
    const section = body?.[key];
    return section && typeof section === "object" && Object.keys(section).length > 0;
  });
  return hasZeroAdjustments && hasFigures;
}

/** True when the caller sent neither zeroAdjustments nor any of income/expenses/additions. */
function isEntirelyEmptyAdjustBody(body) {
  const hasZeroAdjustments = body?.zeroAdjustments === true;
  const hasFigures = ["income", "expenses", "additions"].some((key) => {
    const section = body?.[key];
    return section && typeof section === "object" && Object.keys(section).length > 0;
  });
  return !hasZeroAdjustments && !hasFigures;
}

/** The tax year before which furnished holiday lettings in the EEA could be adjusted separately. */
const FOREIGN_FHL_END_YEAR = 2025;

/** The first tax year whose foreign property adjustments are one object, not a list of countries. */
const FOREIGN_LEVEL_DETAIL_START_YEAR = 2024;

/** The first tax year whose summaries take no adjustment of the residential finance costs. */
const NO_RESIDENTIAL_COST_START_YEAR = 2026;

/**
 * Check that no section adjusts the residential finance costs in a tax year that does not take it.
 * @param {string} taxYear - the tax year of the summary
 * @param {Array<object|undefined>} sections - the UK property section, or the foreign property entries
 * @returns {null|{status: number, body: object}} the error, or null when the year takes the field or no section has it
 */
function findResidentialCostError(taxYear, sections) {
  if (taxYearStartYear(taxYear) < NO_RESIDENTIAL_COST_START_YEAR) return null;
  if (!sections.some((section) => section?.expenses?.residentialFinancialCost !== undefined)) return null;
  return {
    status: 400,
    body: {
      code: "RULE_RESIDENTIAL_FINANCIAL_COST_NOT_ALLOWED",
      message: "The residentialFinancialCost field is not applicable for this tax year",
    },
  };
}

const emptyBodyError = (paths) => ({
  status: 400,
  body: {
    code: "RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED",
    message: "An empty or non-matching body was submitted",
    ...(paths ? { paths } : {}),
  },
});

/**
 * Check the body of a foreign property adjustment. The shape depends on the tax year:
 * foreignProperty[] up to 2023-24, foreignProperty.countryLevelDetail[] for 2024-25 and 2025-26,
 * foreignProperty.propertyLevelDetail[] from 2026-27. From 2024-25 foreignProperty.zeroAdjustments
 * is the alternative to the list. foreignFhlEea is accepted up to 2024-25 only.
 * @returns {null|{status: number, body: object}} the first error, or null when the body is valid
 */
function findForeignPropertyAdjustBodyError(nino, taxYear, body) {
  const startYear = taxYearStartYear(taxYear);
  const foreignProperty = body?.foreignProperty;
  const fhl = body?.foreignFhlEea;

  if (fhl !== undefined && startYear >= FOREIGN_FHL_END_YEAR) return emptyBodyError(["/foreignFhlEea"]);

  const listKey = usesPropertyId(taxYear) ? "propertyLevelDetail" : "countryLevelDetail";
  const hasLevelDetail = startYear >= FOREIGN_LEVEL_DETAIL_START_YEAR;
  const list = hasLevelDetail ? foreignProperty?.[listKey] : foreignProperty;
  const listPath = hasLevelDetail ? `/foreignProperty/${listKey}` : "/foreignProperty";
  const zeroAdjustments = hasLevelDetail && foreignProperty?.zeroAdjustments === true;
  const hasFhl = fhl && typeof fhl === "object" && Object.keys(fhl).length > 0;

  if (list === undefined && !zeroAdjustments && !hasFhl) return emptyBodyError();
  if (zeroAdjustments && Array.isArray(list) && list.length > 0) {
    return {
      status: 400,
      body: { code: "RULE_BOTH_ADJUSTMENTS_SUPPLIED", message: "Both adjustments and zero adjustments must not be present" },
    };
  }
  if (list !== undefined && !(zeroAdjustments && Array.isArray(list) && list.length === 0)) {
    return findEntryListError(nino, taxYear, list, listPath) ?? findResidentialCostError(taxYear, list);
  }
  return null;
}

export function apiEndpoint(app) {
  // POST /individuals/self-assessment/adjustable-summary/{nino}/trigger
  app.post("/individuals/self-assessment/adjustable-summary/:nino/trigger", (req, res) => {
    const { nino } = req.params;
    const govTestScenario = req.headers["gov-test-scenario"];

    console.log(`[http-simulator:itsa-bsas] POST /individuals/self-assessment/adjustable-summary/${nino}/trigger`);

    if (!isValidNino(nino)) {
      return res.status(400).json({ code: "FORMAT_NINO", message: "The provided NINO is invalid" });
    }

    const { accountingPeriod, typeOfBusiness, businessId } = req.body || {};
    if (!accountingPeriod?.startDate || !accountingPeriod?.endDate || !typeOfBusiness || !businessId) {
      return res.status(400).json({
        code: "RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED",
        message: "An empty or non-matching body was submitted",
      });
    }
    if (!isValidBusinessId(businessId)) {
      return res.status(400).json({ code: "FORMAT_BUSINESS_ID", message: "The supplied business ID is invalid" });
    }

    const scenarioError = getBsasTriggerErrorForScenario(govTestScenario);
    if (scenarioError) {
      return res.status(scenarioError.status).json(scenarioError.body);
    }

    // Default and STATEFUL: perform a real trigger. The simulator has no per-user mutable
    // state to track obligations, so STATEFUL behaves the same as the default.
    res.setHeader("Content-Type", "application/json");
    res.setHeader("x-correlationid", randomUUID());
    res.status(200).json({ calculationId: randomUUID() });
  });

  // GET /individuals/self-assessment/adjustable-summary/{nino}/self-employment/{calculationId}/{taxYear}
  app.get("/individuals/self-assessment/adjustable-summary/:nino/self-employment/:calculationId/:taxYear", (req, res) => {
    const { nino, calculationId, taxYear } = req.params;
    const govTestScenario = req.headers["gov-test-scenario"];

    console.log(
      `[http-simulator:itsa-bsas] GET /individuals/self-assessment/adjustable-summary/${nino}/self-employment/${calculationId}/${taxYear}`,
    );

    if (!isValidNino(nino)) {
      return res.status(400).json({ code: "FORMAT_NINO", message: "The provided NINO is invalid" });
    }
    if (!isValidCalculationId(calculationId)) {
      return res.status(400).json({ code: "FORMAT_CALCULATION_ID", message: "The provided calculation ID is invalid" });
    }
    if (!isValidTaxYear(taxYear)) {
      return res.status(400).json({ code: "FORMAT_TAX_YEAR", message: "The provided tax year is invalid" });
    }

    const result = getBsasSelfEmploymentForScenario(govTestScenario, nino, calculationId, taxYear);
    if (result.status) {
      return res.status(result.status).json(result.body);
    }

    res.setHeader("Content-Type", "application/json");
    res.setHeader("x-correlationid", randomUUID());
    res.json(result.bsas);
  });

  // POST /individuals/self-assessment/adjustable-summary/{nino}/self-employment/{calculationId}/adjust/{taxYear}
  app.post("/individuals/self-assessment/adjustable-summary/:nino/self-employment/:calculationId/adjust/:taxYear", (req, res) => {
    const { nino, calculationId, taxYear } = req.params;
    const govTestScenario = req.headers["gov-test-scenario"];

    console.log(
      `[http-simulator:itsa-bsas] POST /individuals/self-assessment/adjustable-summary/${nino}/self-employment/${calculationId}/adjust/${taxYear}`,
    );

    if (!isValidNino(nino)) {
      return res.status(400).json({ code: "FORMAT_NINO", message: "The provided NINO is invalid" });
    }
    if (!isValidCalculationId(calculationId)) {
      return res.status(400).json({ code: "FORMAT_CALCULATION_ID", message: "The provided calculation ID is invalid" });
    }
    if (!isValidTaxYear(taxYear)) {
      return res.status(400).json({ code: "FORMAT_TAX_YEAR", message: "The provided tax year is invalid" });
    }

    if (hasBothAdjustmentForms(req.body)) {
      return res.status(400).json({
        code: "RULE_BOTH_ADJUSTMENTS_SUPPLIED",
        message: "Both adjustments and zero adjustments must not be present",
      });
    }
    if (isEntirelyEmptyAdjustBody(req.body)) {
      return res.status(400).json({
        code: "RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED",
        message: "An empty or non-matching body was submitted",
      });
    }

    const scenarioError = getBsasAdjustErrorForScenario(govTestScenario);
    if (scenarioError) {
      return res.status(scenarioError.status).json(scenarioError.body);
    }

    // Default and STATEFUL: HMRC's submit-adjustments endpoint returns 200 with no body.
    res.setHeader("x-correlationid", randomUUID());
    res.status(200).send();
  });

  // GET /individuals/self-assessment/adjustable-summary/{nino}/uk-property/{calculationId}/{taxYear}
  app.get("/individuals/self-assessment/adjustable-summary/:nino/uk-property/:calculationId/:taxYear", (req, res) => {
    const { nino, calculationId, taxYear } = req.params;
    const govTestScenario = req.headers["gov-test-scenario"];

    console.log(
      `[http-simulator:itsa-bsas] GET /individuals/self-assessment/adjustable-summary/${nino}/uk-property/${calculationId}/${taxYear}`,
    );

    if (!isValidNino(nino)) {
      return res.status(400).json({ code: "FORMAT_NINO", message: "The provided NINO is invalid" });
    }
    if (!isValidCalculationId(calculationId)) {
      return res.status(400).json({ code: "FORMAT_CALCULATION_ID", message: "The provided calculation ID is invalid" });
    }
    if (!isValidTaxYear(taxYear)) {
      return res.status(400).json({ code: "FORMAT_TAX_YEAR", message: "The provided tax year is invalid" });
    }

    const result = getBsasUkPropertyForScenario(govTestScenario, nino, calculationId, taxYear);
    if (result.status) {
      return res.status(result.status).json(result.body);
    }

    res.setHeader("Content-Type", "application/json");
    res.setHeader("x-correlationid", randomUUID());
    res.json(result.bsas);
  });

  // POST /individuals/self-assessment/adjustable-summary/{nino}/uk-property/{calculationId}/adjust/{taxYear}
  app.post("/individuals/self-assessment/adjustable-summary/:nino/uk-property/:calculationId/adjust/:taxYear", (req, res) => {
    const { nino, calculationId, taxYear } = req.params;
    const govTestScenario = req.headers["gov-test-scenario"];

    console.log(
      `[http-simulator:itsa-bsas] POST /individuals/self-assessment/adjustable-summary/${nino}/uk-property/${calculationId}/adjust/${taxYear}`,
    );

    if (!isValidNino(nino)) {
      return res.status(400).json({ code: "FORMAT_NINO", message: "The provided NINO is invalid" });
    }
    if (!isValidCalculationId(calculationId)) {
      return res.status(400).json({ code: "FORMAT_CALCULATION_ID", message: "The provided calculation ID is invalid" });
    }
    if (!isValidTaxYear(taxYear)) {
      return res.status(400).json({ code: "FORMAT_TAX_YEAR", message: "The provided tax year is invalid" });
    }

    const ukProperty = req.body?.ukProperty;
    const unknownFieldPaths = findUnknownUkPropertyAdjustFields(ukProperty);
    if (unknownFieldPaths.length > 0) {
      return res.status(400).json({
        code: "RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED",
        message: "An empty or non-matching body was submitted",
        paths: unknownFieldPaths,
      });
    }
    if (hasBothAdjustmentForms(ukProperty)) {
      return res.status(400).json({
        code: "RULE_BOTH_ADJUSTMENTS_SUPPLIED",
        message: "Both adjustments and zero adjustments must not be present",
      });
    }
    if (isEntirelyEmptyAdjustBody(ukProperty)) {
      return res.status(400).json({
        code: "RULE_INCORRECT_OR_EMPTY_BODY_SUBMITTED",
        message: "An empty or non-matching body was submitted",
      });
    }

    const residentialCostError = findResidentialCostError(taxYear, [ukProperty]);
    if (residentialCostError) return res.status(residentialCostError.status).json(residentialCostError.body);

    const scenarioError = getBsasUkPropertyAdjustErrorForScenario(govTestScenario);
    if (scenarioError) {
      return res.status(scenarioError.status).json(scenarioError.body);
    }

    // Default and STATEFUL: HMRC's submit-adjustments endpoint returns 200 with no body.
    res.setHeader("x-correlationid", randomUUID());
    res.status(200).send();
  });

  // GET /individuals/self-assessment/adjustable-summary/{nino}/foreign-property/{calculationId}/{taxYear}
  app.get("/individuals/self-assessment/adjustable-summary/:nino/foreign-property/:calculationId/:taxYear", (req, res) => {
    const { nino, calculationId, taxYear } = req.params;
    const govTestScenario = req.headers["gov-test-scenario"];

    console.log(
      `[http-simulator:itsa-bsas] GET /individuals/self-assessment/adjustable-summary/${nino}/foreign-property/${calculationId}/${taxYear}`,
    );

    if (!isValidNino(nino)) {
      return res.status(400).json({ code: "FORMAT_NINO", message: "The provided NINO is invalid" });
    }
    if (!isValidCalculationId(calculationId)) {
      return res.status(400).json({ code: "FORMAT_CALCULATION_ID", message: "The provided calculation ID is invalid" });
    }
    if (!isValidTaxYear(taxYear)) {
      return res.status(400).json({ code: "FORMAT_TAX_YEAR", message: "The provided tax year is invalid" });
    }

    const heldPropertyId = getForeignPropertiesForNino(nino)[0]?.propertyId;
    const submittedCountries = getForeignAnnualCountries(nino, taxYear);
    const result = getBsasForeignPropertyForScenario(govTestScenario, nino, calculationId, taxYear, heldPropertyId, submittedCountries);
    if (result.status) {
      return res.status(result.status).json(result.body);
    }

    res.setHeader("Content-Type", "application/json");
    res.setHeader("x-correlationid", randomUUID());
    res.json(result.bsas);
  });

  // POST /individuals/self-assessment/adjustable-summary/{nino}/foreign-property/{calculationId}/adjust/{taxYear}
  app.post("/individuals/self-assessment/adjustable-summary/:nino/foreign-property/:calculationId/adjust/:taxYear", (req, res) => {
    const { nino, calculationId, taxYear } = req.params;
    const govTestScenario = req.headers["gov-test-scenario"];

    console.log(
      `[http-simulator:itsa-bsas] POST /individuals/self-assessment/adjustable-summary/${nino}/foreign-property/${calculationId}/adjust/${taxYear}`,
    );

    if (!isValidNino(nino)) {
      return res.status(400).json({ code: "FORMAT_NINO", message: "The provided NINO is invalid" });
    }
    if (!isValidCalculationId(calculationId)) {
      return res.status(400).json({ code: "FORMAT_CALCULATION_ID", message: "The provided calculation ID is invalid" });
    }
    if (!isValidTaxYear(taxYear)) {
      return res.status(400).json({ code: "FORMAT_TAX_YEAR", message: "The provided tax year is invalid" });
    }

    const bodyError = findForeignPropertyAdjustBodyError(nino, taxYear, req.body);
    if (bodyError) return res.status(bodyError.status).json(bodyError.body);

    const scenarioError = getBsasForeignPropertyAdjustErrorForScenario(govTestScenario);
    if (scenarioError) {
      return res.status(scenarioError.status).json(scenarioError.body);
    }

    // Default and STATEFUL: HMRC's submit-adjustments endpoint returns 200 with no body.
    res.setHeader("x-correlationid", randomUUID());
    res.status(200).send();
  });
}
